import { useCallback, useEffect, useState } from 'react';
import { BIGGAME_CLUB_ID, CLUB_HEADER } from '../../shared/workspace';
import { request } from '../api';

export type StaffActor = {
  id: string;
  email: string;
  name: string;
  role: string;
  roleLabel: string;
  permissions: string[];
};

export type RoleCatalogEntry = {
  id: string;
  label: string;
  permissions: string[];
};

export type AuditEntry = {
  id: number;
  actorType: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: Record<string, unknown>;
  createdAt: number;
};

export type BigGameOverview = {
  ok: boolean;
  clubId: string;
  todayMsk: string;
  serverTime: number;
  actor: StaffActor;
  roleCatalog: RoleCatalogEntry[];
  metrics: {
    totalGuests: number;
    marketingConsentedGuests: number;
    visitsTodayMsk: number;
    visitsTotal: number;
    activeBookings: number;
    activeWaitlist: number;
    pendingZoneBookings: number;
    pendingTableOrders: number;
    openDialogs: number;
    feedbacksCount: number;
    avgFeedbackScore: number | null;
    activePartners: number;
    referralsTotal: number;
    referralsConfirmed: number;
  };
  outbox: {
    pending: number;
    delivered: number;
    retryable: number;
    dead: number;
    lastDeliveredAt: number | null;
  };
  recentAudit: AuditEntry[];
};

export const permissionRuLabels: Record<string, string> = {
  overview: 'Сводка дня',
  guests: 'База гостей',
  pii_full: 'Полные ПДн (152-ФЗ)',
  reception: 'Ресепшен и QR',
  hall_service: 'Зал и Lounge',
  chats: 'Чаты консьержа',
  marketing: 'Маркетинг и UTM',
  partners: 'Партнёрства',
  referrals: 'Реферальная программа',
  broadcasts: 'Рассылки',
  finance: 'Касса бара и чеки',
  analytics: 'Аналитика и удержание',
  seasons_awards: 'Сезоны и медали',
  cms: 'Контент приложения',
  feedback: 'Отзывы гостей',
  audit: 'Журнал аудита',
  sync: 'Синхронизация БД',
  staff_admin: 'Доступы сотрудников',
};

const AUDIT_ACTION_RU: Record<string, string> = {
  'reception.checkin': 'Подтверждено посещение на ресепшене',
  'hall.zone_booking_confirmed': 'Подтверждена бронь зоны Lounge',
  'hall.zone_booking_cancelled': 'Отклонена заявка на зону Lounge',
  'hall.table_order_accepted': 'Принят заказ к игровому столу',
  'hall.table_order_in_progress': 'Заказ к столу передан в работу',
  'hall.table_order_done': 'Выполнен заказ / вызов официанта',
  'hall.table_order_cancelled': 'Отменён заказ к столу',
  'finance.purchase_confirmed': 'Проведён чек услуг клуба',
  'finance.purchase_refunded': 'Оформлен возврат по чеку',
  'finance.deposit_topup': 'Пополнен депозит бара гостя',
  'crm.guests_exported_to_onetable': 'Выполнена синхронизация базы гостей с CRM',
  'crm.excel_guests_exported': 'Выгружена база гостей в Excel (.xlsx)',
  'crm.excel_retention_exported': 'Выгружен отчёт удержания 7/14/30 (.xlsx)',
};

export function formatAuditAction(action: string): string {
  if (AUDIT_ACTION_RU[action]) return AUDIT_ACTION_RU[action];
  if (action.startsWith('awards.')) return 'Управление сезоном, рейтингом или наградами (' + action.slice(7) + ')';
  if (action.startsWith('cms.')) return 'Обновлён контент приложения (' + action.slice(4) + ')';
  if (action.startsWith('referral.')) return 'Модерация реферального бонуса (' + action.slice(9) + ')';
  if (action.startsWith('broadcast.')) return 'Отправлена рассылка в Telegram';
  if (action.startsWith('partner.')) return 'Обновлена карточка партнёра';
  if (action.startsWith('campaign.')) return 'Создана или обновлена UTM-кампания';
  if (action.startsWith('chat.')) return 'Действие в чате консьержа';
  return action;
}

export async function downloadBigGameWorkbook(path: string, fallbackName: string): Promise<void> {
  const resp = await fetch(path, {
    credentials: 'same-origin',
    headers: { [CLUB_HEADER]: BIGGAME_CLUB_ID },
  });
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Не удалось сформировать Excel (${resp.status})`);
  }
  const blob = await resp.blob();
  const disp = resp.headers.get('content-disposition') || '';
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(disp);
  const fileName = utfMatch ? decodeURIComponent(utfMatch[1]) : fallbackName;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useBigGameOverview(enabled: boolean) {
  const [overview, setOverview] = useState<BigGameOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => setRevision(n => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setOverview(null);
      setError('');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let inFlight = false;

    async function load(initial = false) {
      if (inFlight || (!initial && document.hidden)) return;
      inFlight = true;
      if (initial) setLoading(true);
      try {
        const data = await request<BigGameOverview>('/api/biggame/overview', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setOverview(data);
          setError('');
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Не удалось подключиться к сервису BIG GAME');
        }
      } finally {
        inFlight = false;
        if (initial && !controller.signal.aborted) setLoading(false);
      }
    }

    void load(true);
    const timer = window.setInterval(() => void load(false), 15_000);
    const onVisible = () => {
      if (!document.hidden) void load(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, revision]);

  const syncGuests = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await request<{ total: number; inserted: number; updated: number; anonymized: number }>(
        '/api/biggame/sync-guests',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      );
      refresh();
      return (
        `База гостей синхронизирована: всего ${res.total} (добавлено ${res.inserted}, обновлено ${res.updated}` +
        (res.anonymized ? `, обезличено ${res.anonymized}` : '') +
        ')'
      );
    } finally {
      setSyncing(false);
    }
  }, [refresh]);

  const hallPendingCount = (overview?.metrics.pendingZoneBookings ?? 0) + (overview?.metrics.pendingTableOrders ?? 0);

  return {
    overview,
    loading,
    error,
    syncing,
    hallPendingCount,
    refresh,
    syncGuests,
  };
}
