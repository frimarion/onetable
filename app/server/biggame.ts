import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { PGlite } from '@electric-sql/pglite';
import type { PipelineStage } from '../shared/crm.ts';
import { BIGGAME_CLUB_ID } from '../shared/workspace.ts';
import type { AuthContext } from './auth.ts';
import {
  buildBigGameGuestsWorkbookBuffer,
  buildBigGameRetentionWorkbookBuffer,
  type GuestsExcelDataset,
  type RetentionExcelDataset,
} from './biggameWorkbook.ts';
import type { PgAdapter } from './pgAdapter.ts';
import { DomainError, field } from './validation.ts';

const VALID_STAGES = new Set<PipelineStage>([
  'lead',
  'registered',
  'first_visit',
  'regular',
  'reactivation',
  'lost',
]);

const ALLOWED_CRM_EXACT_SUBPATHS = new Set([
  'overview',
  'reception/lookup',
  'reception/verify-qr',
  'reception/checkin',
  'partners',
  'partners/campaign-cost',
  'marketing/overview',
  'marketing/community',
  'marketing/campaigns',
  'marketing/campaign-qr',
  'analytics/retention',
  'analytics/finance',
  'sync/guests',
  'chats',
  'chats/thread',
  'chats/image',
  'content',
  'referrals',
  'broadcasts',
  'hall/queue',
  'purchases',
  'feedback',
  'reports/guests',
  'reports/retention',
  'awards/overview',
  'awards/season',
  'awards/rating-adjust',
  'awards/medal',
  'awards/achievement',
]);

function isAllowedCrmSubpath(subPath: string): boolean {
  if (ALLOWED_CRM_EXACT_SUBPATHS.has(subPath)) return true;
  if (/^hall\/zones\/[1-9]\d{0,11}\/status$/.test(subPath)) return true;
  if (/^hall\/orders\/[1-9]\d{0,11}\/status$/.test(subPath)) return true;
  return false;
}

export type BigGameSyncGuestInput = {
  biggamePlayerId?: unknown;
  key?: unknown;
  name?: unknown;
  nickname?: unknown;
  phone?: unknown;
  telegram?: unknown;
  instagram?: unknown;
  telegramConsent?: unknown;
  source?: unknown;
  tags?: unknown;
  note?: unknown;
  stage?: unknown;
  owner?: unknown;
  registeredAt?: unknown;
  anonymized?: unknown;
};

function bigGameInternalOrigin(): string {
  return String(process.env.BIGGAME_INTERNAL_URL || 'http://127.0.0.1:3000')
    .trim()
    .replace(/\/+$/, '');
}

function bigGameSharedSecret(): string {
  return String(process.env.BIGGAME_STAFF_SECRET || process.env.STAFF_API_SECRET || '').trim();
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function isBigGameClub(ctx: Pick<AuthContext, 'club'>): boolean {
  return ctx.club.id === BIGGAME_CLUB_ID;
}

export function requireBigGameClub(ctx: AuthContext): void {
  if (!isBigGameClub(ctx)) {
    throw new DomainError('Этот раздел доступен только для клуба BIG GAME', 403);
  }
}

export function verifyBigGameInternalSyncSecret(req: IncomingMessage, clientIp: string): void {
  const secret = bigGameSharedSecret();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new DomainError('Секрет синхронизации BIG GAME не настроен на сервере', 503);
    }
    const isLoopback = clientIp === '127.0.0.1' || clientIp === '::1' || clientIp === '::ffff:127.0.0.1';
    if (!isLoopback) {
      throw new DomainError('Локальная синхронизация разрешена только с 127.0.0.1', 403);
    }
    return;
  }

  const headerSecret = String(req.headers['x-staff-secret'] || '').trim();
  const bearer = String(req.headers.authorization || '').startsWith('Bearer ')
    ? String(req.headers.authorization).slice(7).trim()
    : '';
  const provided = headerSecret || bearer;

  if (!provided || !safeEqual(provided, secret)) {
    throw new DomainError('Недействительный ключ синхронизации BIG GAME', 401);
  }
}

function mergeCsvTags(existingRaw: string, incomingRaw: string): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [existingRaw, incomingRaw]) {
    for (const part of raw.split(',')) {
      const clean = part.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(clean);
      }
    }
  }
  return out.join(', ').slice(0, 120);
}

/**
 * Идемпотентно синхронизирует карточки гостей из приложения BIG GAME в БД OneTable (клуб biggame).
 * Использует тот же SHA-256(key) для online_key, что и onlineRegistration(), исключая дубли записей.
 */
export async function syncBigGameGuestsToOneTableDb(
  clubDb: PGlite,
  clubId: string,
  payload: unknown,
): Promise<{ ok: true; total: number; inserted: number; updated: number; anonymized: number }> {
  const body = (payload && typeof payload === 'object' ? payload : {}) as { guests?: unknown };
  if (!Array.isArray(body.guests)) {
    throw new DomainError('Ожидался массив гостей для синхронизации', 400);
  }
  if (body.guests.length > 2000) {
    throw new DomainError('Превышен размер пакета синхронизации гостей', 413);
  }

  let inserted = 0;
  let updated = 0;
  let anonymizedCount = 0;

  await clubDb.transaction(async tx => {
    await tx.query('SELECT id FROM clubs WHERE id = $1 FOR UPDATE', [clubId]);

    for (const rawItem of body.guests as BigGameSyncGuestInput[]) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const key = typeof rawItem.key === 'string' ? rawItem.key.trim() : '';
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) {
        continue;
      }

      const onlineKeyHash = createHash('sha256').update(key).digest('hex');
      const isAnonymized = rawItem.anonymized === true;
      const nickname = typeof rawItem.nickname === 'string' ? field(rawItem.nickname, 40) : '';
      const rawName = typeof rawItem.name === 'string' ? field(rawItem.name, 80) : '';
      const safeName = rawName || nickname || 'Гость BIG GAME';

      let existing = (
        await tx.query<{
          id: string;
          source: string;
          tags: string;
          note: string;
          owner: string;
          stage: string;
        }>(
          'SELECT id, source, tags, note, owner, stage FROM players WHERE club_id = $1 AND online_key = $2 LIMIT 1',
          [clubId, onlineKeyHash],
        )
      ).rows[0];

      if (!existing && !isAnonymized && nickname) {
        existing = (
          await tx.query<{
            id: string;
            source: string;
            tags: string;
            note: string;
            owner: string;
            stage: string;
          }>(
            'SELECT id, source, tags, note, owner, stage FROM players WHERE club_id = $1 AND lower(nickname) = lower($2) AND online_key IS NULL LIMIT 1',
            [clubId, nickname],
          )
        ).rows[0];
      }

      if (isAnonymized) {
        if (existing) {
          await tx.query(
            `UPDATE players
                SET name = $3,
                    nickname = $4,
                    phone = '',
                    telegram = '',
                    instagram = '',
                    telegram_consent = false,
                    tags = '',
                    note = '',
                    stage = 'lost',
                    online_key = $5
              WHERE club_id = $1 AND id = $2`,
            [clubId, existing.id, safeName, nickname, onlineKeyHash],
          );
          anonymizedCount += 1;
        }
        continue;
      }

      const phone = typeof rawItem.phone === 'string' ? field(rawItem.phone, 40) : '';
      const telegram = typeof rawItem.telegram === 'string' ? field(rawItem.telegram, 60) : '';
      const instagram = typeof rawItem.instagram === 'string' ? field(rawItem.instagram, 60) : '';
      const telegramConsent = Boolean(rawItem.telegramConsent);
      const incomingSource = typeof rawItem.source === 'string' ? field(rawItem.source, 100) : '';
      const incomingTags = typeof rawItem.tags === 'string' ? field(rawItem.tags, 120) : '';
      const incomingNote = typeof rawItem.note === 'string' ? field(rawItem.note, 500) : '';
      const incomingOwner = typeof rawItem.owner === 'string' ? field(rawItem.owner, 80) : 'Администратор';
      const rawStage = typeof rawItem.stage === 'string' ? (rawItem.stage as PipelineStage) : 'registered';
      const stage: PipelineStage = VALID_STAGES.has(rawStage) ? rawStage : 'registered';
      const registeredAt = Number.isFinite(Number(rawItem.registeredAt)) && Number(rawItem.registeredAt) > 0
        ? Math.trunc(Number(rawItem.registeredAt))
        : Date.now();

      if (!existing) {
        const bgId = typeof rawItem.biggamePlayerId === 'string' ? rawItem.biggamePlayerId.trim() : '';
        const newId = bgId && /^[A-Za-z0-9_-]{3,40}$/.test(bgId) ? bgId : randomUUID();
        const idCollision = (
          await tx.query<{ id: string }>('SELECT id FROM players WHERE club_id = $1 AND id = $2', [clubId, newId])
        ).rows.length > 0;
        const playerId = idCollision ? randomUUID() : newId;

        await tx.query(
          `INSERT INTO players (
             club_id, id, name, nickname, phone, telegram, instagram,
             telegram_consent, source, tags, note, stage, owner, registered_at, online_key
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [
            clubId,
            playerId,
            safeName,
            nickname,
            phone,
            telegram,
            instagram,
            telegramConsent,
            incomingSource || 'Приложение BIG GAME',
            incomingTags,
            incomingNote,
            stage,
            incomingOwner || 'Администратор',
            registeredAt,
            onlineKeyHash,
          ],
        );
        inserted += 1;
      } else {
        const keepExistingSource = Boolean(
          existing.source &&
          existing.source !== 'Онлайн-запись' &&
          existing.source !== 'Источник неизвестен',
        );
        const nextSource = keepExistingSource ? existing.source : (incomingSource || existing.source);
        const nextTags = mergeCsvTags(existing.tags, incomingTags);
        const nextNote = existing.note || incomingNote;
        const nextOwner = existing.owner || incomingOwner || 'Администратор';
        const nextStage = existing.stage === 'regular' || existing.stage === 'reactivation'
          ? existing.stage
          : stage;

        await tx.query(
          `UPDATE players
              SET name = $3,
                  nickname = CASE WHEN $4 <> '' THEN $4 ELSE nickname END,
                  phone = CASE WHEN $5 <> '' THEN $5 ELSE phone END,
                  telegram = CASE WHEN $6 <> '' THEN $6 ELSE telegram END,
                  instagram = CASE WHEN $7 <> '' THEN $7 ELSE instagram END,
                  telegram_consent = $8,
                  source = $9,
                  tags = $10,
                  note = $11,
                  stage = $12,
                  owner = $13,
                  online_key = $14
            WHERE club_id = $1 AND id = $2`,
          [
            clubId,
            existing.id,
            safeName,
            nickname,
            phone,
            telegram,
            instagram,
            telegramConsent,
            nextSource,
            nextTags,
            nextNote,
            nextStage,
            nextOwner,
            onlineKeyHash,
          ],
        );
        updated += 1;
      }
    }

    if (inserted > 0 || updated > 0 || anonymizedCount > 0) {
      await tx.query(
        "UPDATE tournaments SET revision = revision + 1 WHERE club_id = $1 AND state IN ('live', 'scheduled')",
        [clubId],
      );
    }
  });

  return { ok: true, total: body.guests.length, inserted, updated, anonymized: anonymizedCount };
}

function buildStaffHeaders(ctx: AuthContext): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-staff-id': ctx.user.id,
    'x-staff-email': ctx.user.email,
    'x-staff-name': encodeURIComponent(ctx.user.name || ctx.user.email),
    'x-staff-role': ctx.memberRole,
  };
  const secret = bigGameSharedSecret();
  if (secret) headers['x-staff-secret'] = secret;
  return headers;
}

async function callBigGameBackend(
  ctx: AuthContext,
  method: string,
  crmPath: string,
  search: string,
  body?: Record<string, unknown>,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const targetUrl = `${bigGameInternalOrigin()}/api/crm/${crmPath}${search}`;
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method,
      headers: buildStaffHeaders(ctx),
      ...(body !== undefined && method !== 'GET' && method !== 'HEAD' ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(crmPath === 'chats/image' ? 20_000 : 8_000),
    });
  } catch {
    throw new DomainError(
      'Сервер приложения BIG GAME сейчас недоступен. Проверьте, что сервис запущен.',
      502,
    );
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { error: 'Некорректный ответ сервиса BIG GAME' };
  }
  return { status: response.status, data: parsed };
}

export type BigGameOfficeResponse = {
  status: number;
  data?: unknown;
  notifyOffice?: boolean;
  binary?: {
    buffer: Buffer;
    filename: string;
    contentType: string;
  };
};

/**
 * Обрабатывает защищённые запросы кабинета OneTable (/api/biggame/*) строго для сотрудников клуба biggame.
 */
export async function handleBigGameOfficeRequest(
  pg: PgAdapter,
  ctx: AuthContext,
  method: string,
  url: URL,
  body?: Record<string, unknown>,
): Promise<BigGameOfficeResponse> {
  requireBigGameClub(ctx);

  const subPath = url.pathname.replace(/^\/api\/biggame\/?/, '').replace(/\/+$/, '');

  // Специальная команда: забрать свежий срез гостей из BigGame и сразу применить к локальной БД OneTable
  if (method === 'POST' && subPath === 'sync-guests') {
    if (ctx.memberRole !== 'owner' && ctx.memberRole !== 'admin') {
      throw new DomainError('Синхронизацию базы гостей могут запускать только владелец или управляющий', 403);
    }
    const exported = await callBigGameBackend(ctx, 'GET', 'guests/export-onetable', '');
    if (exported.status !== 200) {
      return { status: exported.status, data: exported.data };
    }
    const synced = await syncBigGameGuestsToOneTableDb(pg.forClub(BIGGAME_CLUB_ID), BIGGAME_CLUB_ID, exported.data);
    return {
      status: 200,
      data: {
        ...synced,
        generatedAt: exported.data.generatedAt ?? Date.now(),
      },
      notifyOffice: synced.inserted > 0 || synced.updated > 0 || synced.anonymized > 0,
    };
  }

  // Генерация Excel (.xlsx) базы гостей (п. 44 ТЗ)
  if (method === 'GET' && subPath === 'reports/guests.xlsx') {
    const res = await callBigGameBackend(ctx, 'GET', 'reports/guests', url.search);
    if (res.status !== 200) return { status: res.status, data: res.data };
    const buffer = await buildBigGameGuestsWorkbookBuffer(res.data as unknown as GuestsExcelDataset);
    const dateTag = new Date().toISOString().slice(0, 10);
    return {
      status: 200,
      binary: {
        buffer,
        filename: `BIGGAME_Гости_${dateTag}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    };
  }

  // Генерация Excel (.xlsx) аналитики удержания 7/14/30 дней и выручки (пп. 55, 56 ТЗ)
  if (method === 'GET' && subPath === 'reports/retention.xlsx') {
    const res = await callBigGameBackend(ctx, 'GET', 'reports/retention', url.search);
    if (res.status !== 200) return { status: res.status, data: res.data };
    const ds = res.data as unknown as RetentionExcelDataset;
    const buffer = await buildBigGameRetentionWorkbookBuffer(ds);
    return {
      status: 200,
      binary: {
        buffer,
        filename: `BIGGAME_Удержание_${ds.fromMsk || 'период'}_${ds.toMsk || ''}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    };
  }

  if (!isAllowedCrmSubpath(subPath)) {
    throw new DomainError('Маршрут модуля BIG GAME не найден', 404);
  }

  const proxied = await callBigGameBackend(ctx, method, subPath, url.search, body);
  return {
    status: proxied.status,
    data: proxied.data,
    notifyOffice: method !== 'GET' && proxied.status < 400,
  };
}
