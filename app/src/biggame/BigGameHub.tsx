import { useCallback, useEffect, useState, type FormEvent } from 'react';
import './biggame.css';
import { Check, QrCode, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import type { Club } from '../../shared/model';
import { request } from '../api';
import { Heading, Person, format, money } from '../widgets';
import { BigGameFeedbackTab } from './BigGameFeedbackTab';
import { BigGameFinanceReportsTab } from './BigGameFinanceReportsTab';
import { MarketingCampaigns } from './MarketingCampaigns';
import { BroadcastDesk } from './BroadcastDesk';
import { ReferralDesk, ContentDesk } from './ProgramDesks';
import { PartnershipTab } from './PartnershipTab';
import { CommunitySettings } from './CommunitySettings';
import { MarketingOverview } from './MarketingOverview';
import { BigGameChats } from './BigGameChats';
import { BigGameHallTab } from './BigGameHallTab';
import { BigGameAwardsTab } from './BigGameAwardsTab';

type StaffActor = {
  id: string;
  email: string;
  name: string;
  role: string;
  roleLabel: string;
  permissions: string[];
};

type RoleCatalogEntry = {
  id: string;
  label: string;
  permissions: string[];
};

type AuditEntry = {
  id: number;
  actorType: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: Record<string, unknown>;
  createdAt: number;
};

type BigGameOverview = {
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

type ReceptionBooking = {
  tournamentId: string;
  tournamentName: string;
  tournamentState: string;
  dateHuman: string;
  timeHuman: string;
  bookingCode: string;
  status: string;
  tableNo: number | null;
  seatNo: number | null;
};

type ReceptionZoneBooking = {
  id: number;
  serviceId: string;
  serviceTitle: string;
  dateTime: string;
  guestsCount: number;
  status: string;
};

type ReceptionGuestCard = {
  id: string;
  matchedBy: string;
  name: string;
  lastName: string;
  fullName: string;
  nickname: string;
  avatarUrl: string;
  statusId: string;
  membershipId: string;
  barDeposit: number;
  seasonPts: number;
  globalGames: number;
  source: string;
  tags: string;
  telegramConsent: boolean;
  phone: string;
  telegram: string;
  instagram: string;
  totalVisits: number;
  visitedTodayMsk: boolean;
  todayMsk: string;
  activeBookings: ReceptionBooking[];
  zoneBookings: ReceptionZoneBooking[];
};

type HubTab = 'broadcasts' | 'referrals' | 'cms' | 'partners' | 'chats' | 'overview' | 'reception' | 'hall' | 'reports' | 'awards' | 'feedback' | 'audit';

const dateTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});

const matchKindLabels: Record<string, string> = {
  qr_token: 'По динамическому QR-коду карты',
  phone_blind_index: 'По номеру телефона (152-ФЗ)',
  telegram: 'По Telegram',
  guest_id: 'По ID резидента',
  nickname_or_name: 'По никнейму / имени',
  checkin: 'Посещение подтверждено',
};

const permissionRuLabels: Record<string, string> = {
  overview: 'Сводка',
  guests: 'База гостей',
  pii_full: 'Полные ПДн (152-ФЗ)',
  reception: 'Ресепшен и QR',
  hall_service: 'Зал и Lounge',
  chats: 'Чаты консьержа',
  marketing: 'Маркетинг и UTM',
  partners: 'Партнёрства',
  referrals: 'Реферальная программа',
  broadcasts: 'Рассылки',
  finance: 'Финансы и чеки',
  analytics: 'Аналитика и удержание',
  seasons_awards: 'Сезоны и медали',
  cms: 'Контент приложения',
  feedback: 'Отзывы гостей',
  audit: 'Журнал аудита',
  sync: 'Синхронизация БД',
  staff_admin: 'Доступы сотрудников',
};

export default function BigGameHub({ club, onSynced }: { club: Club; onSynced?: () => void }) {
  const [tab, setTab] = useState<HubTab>('overview');
  const [overview, setOverview] = useState<BigGameOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Состояние стойки ресепшена
  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [foundGuests, setFoundGuests] = useState<ReceptionGuestCard[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [checkinBusyId, setCheckinBusyId] = useState<string | null>(null);
  const [checkinNote, setCheckinNote] = useState('');

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const data = await request<BigGameOverview>('/api/biggame/overview', { signal });
      setOverview(data);
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить сводку BIG GAME');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview]);

  const canSync = Boolean(overview?.actor.permissions.includes('sync'));
  const canReception = Boolean(
    overview?.actor.permissions.includes('reception') || overview?.actor.permissions.includes('guests'),
  );
  const canCheckin = Boolean(overview?.actor.permissions.includes('reception'));
  const canHall = Boolean(overview?.actor.permissions.includes('hall_service'));
  const canReports = Boolean(
    overview?.actor.permissions.includes('analytics') || overview?.actor.permissions.includes('finance'),
  );
  const canFinance = Boolean(overview?.actor.permissions.includes('finance'));
  const canGuestsExport = Boolean(overview?.actor.permissions.includes('guests'));
  const canAwards = Boolean(overview?.actor.permissions.includes('seasons_awards'));
  const canFeedback = Boolean(overview?.actor.permissions.includes('feedback'));
  const canAudit = Boolean(overview?.actor.permissions.includes('audit'));

  async function handleSyncGuests() {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await request<{ total: number; inserted: number; updated: number; anonymized: number }>(
        '/api/biggame/sync-guests',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      );
      setNotice(
        `База гостей синхронизирована: всего ${res.total} (добавлено ${res.inserted}, обновлено ${res.updated}` +
          (res.anonymized ? `, обезличено ${res.anonymized}` : '') +
          ')',
      );
      onSynced?.();
      await loadOverview();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось синхронизировать гостей');
    } finally {
      setSyncing(false);
    }
  }

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = lookupQuery.trim();
    if (!q) return;
    setSearching(true);
    setError('');
    setNotice('');
    try {
      const res = await request<{ items: ReceptionGuestCard[] }>(
        '/api/biggame/reception/lookup?q=' + encodeURIComponent(q),
      );
      setFoundGuests(res.items || []);
      setSearchedOnce(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Ошибка поиска гостя');
    } finally {
      setSearching(false);
    }
  }

  async function handleConfirmCheckin(guest: ReceptionGuestCard, tournamentId: string | null) {
    setCheckinBusyId(guest.id);
    setError('');
    setNotice('');
    try {
      const res = await request<{ createdNewVisit: boolean; visitDateMsk: string; player: ReceptionGuestCard }>(
        '/api/biggame/reception/checkin',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerId: guest.id,
            tournamentId,
            note: checkinNote.trim(),
          }),
        },
      );
      setFoundGuests(prev => prev.map(item => (item.id === guest.id ? res.player : item)));
      setCheckinNote('');
      setNotice(
        res.createdNewVisit
          ? `Посещение гостя @${guest.nickname} подтверждено (${res.visitDateMsk} МСК)`
          : `Гость @${guest.nickname} уже был отмечен в клубе сегодня (${res.visitDateMsk} МСК)`,
      );
      await loadOverview();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось подтвердить визит');
    } finally {
      setCheckinBusyId(null);
    }
  }

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Экосистема BIG GAME"
        subtitle={`${club.name} · Мобильное приложение резидента, ресепшен и закрытые клубные модули`}
        actions={
          <>
            <button type="button" className="button" disabled={loading || syncing} onClick={() => void loadOverview()}>
              <RefreshCw size={16} /> Обновить
            </button>
            {canSync && (
              <button type="button" className="button primary" disabled={syncing || loading} onClick={() => void handleSyncGuests()}>
                <Check size={16} /> {syncing ? 'Синхронизация…' : 'Синхронизировать гостей в CRM'}
              </button>
            )}
          </>
        }
      />

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert" role="status">{notice}</p>}

      {overview && (
        <div className="tabs bg-section-nav" aria-label="Разделы экосистемы BIG GAME">
          <button type="button" aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>
            Сводка
          </button>
          {canReception && (
            <button type="button" aria-pressed={tab === 'reception'} onClick={() => setTab('reception')}>
              Ресепшен и QR
              {overview.metrics.activeBookings > 0 && <span>{overview.metrics.activeBookings}</span>}
            </button>
          )}
          {canHall && (
            <button type="button" aria-pressed={tab === 'hall'} onClick={() => setTab('hall')}>
              Зал и Lounge
              {overview.metrics.pendingZoneBookings + overview.metrics.pendingTableOrders > 0 && (
                <span>{overview.metrics.pendingZoneBookings + overview.metrics.pendingTableOrders}</span>
              )}
            </button>
          )}
          {canReports && (
            <button type="button" aria-pressed={tab === 'reports'} onClick={() => setTab('reports')}>
              {canFinance ? 'Финансы и удержание' : 'Удержание'}
            </button>
          )}
          {canAwards && (
            <button type="button" aria-pressed={tab === 'awards'} onClick={() => setTab('awards')}>
              Рейтинг и награды
            </button>
          )}
          {overview?.actor.permissions.includes('broadcasts') && <button type="button" aria-pressed={tab==='broadcasts'} onClick={()=>setTab('broadcasts')}>Рассылки</button>}
          {overview?.actor.permissions.includes('referrals') && <button type="button" aria-pressed={tab==='referrals'} onClick={()=>setTab('referrals')}>Рефералы</button>}
          {overview?.actor.permissions.includes('cms') && <button type="button" aria-pressed={tab==='cms'} onClick={()=>setTab('cms')}>Контент</button>}
          {overview?.actor.permissions.includes('partners') && <button type="button" aria-pressed={tab==='partners'} onClick={()=>setTab('partners')}>Партнёрства</button>}
          {overview?.actor.permissions.includes('chats') && <button type="button" aria-pressed={tab === 'chats'} onClick={() => setTab('chats')}>Чаты</button>}
          {canFeedback && (
            <button type="button" aria-pressed={tab === 'feedback'} onClick={() => setTab('feedback')}>
              Отзывы
              {overview.metrics.feedbacksCount > 0 && <span>{overview.metrics.feedbacksCount}</span>}
            </button>
          )}
          <button type="button" aria-pressed={tab === 'audit'} onClick={() => setTab('audit')}>
            Роли и аудит
            {canAudit && overview.recentAudit.length > 0 && <span>{overview.recentAudit.length}</span>}
          </button>
        </div>
      )}

      {loading && !overview && <p className="empty">Подключаемся к сервису приложения BIG GAME…</p>}

      {overview?.actor.permissions.includes('broadcasts') && tab==='broadcasts' && <BroadcastDesk/>}
      {overview?.actor.permissions.includes('referrals') && tab==='referrals' && <ReferralDesk />}
      {overview?.actor.permissions.includes('cms') && tab==='cms' && <ContentDesk />}
      {overview?.actor.permissions.includes('partners') && tab==='partners' && <PartnershipTab />}
      {overview?.actor.permissions.includes('chats') && tab === 'chats' && <BigGameChats />}
      {overview && tab === 'overview' && (
        <div className="crm-stack">
          <div className="panel crm-bot-banner">
            <div className="crm-bot-status">
              <ShieldCheck size={18} />
              <div>
                <strong>
                  Доступ: {overview.actor.roleLabel} ({overview.actor.name})
                </strong>
                <small className="muted">
                  Защита ПДн 152-ФЗ (AES-256-GCM + слепые индексы) · Outbox доставлено: {overview.outbox.delivered}, в очереди: {overview.outbox.pending}
                </small>
              </div>
            </div>
            <span className="bg-status">МСК {overview.todayMsk}</span>
          </div>


          <section className="panel crm-metrics-grid"  aria-label="Показатели приложения BIG GAME">
            <div className="crm-metric-cell">
              <span>Гостей в приложении</span>
              <strong>{format.format(overview.metrics.totalGuests)}</strong>
              <small className="muted">согласие на рассылки: {overview.metrics.marketingConsentedGuests}</small>
            </div>
            <div className="crm-metric-cell">
              <span>Визиты сегодня (МСК)</span>
              <strong className="accent">{format.format(overview.metrics.visitsTodayMsk)}</strong>
              <small className="muted">всего подтверждённых визитов: {overview.metrics.visitsTotal}</small>
            </div>
            <div className="crm-metric-cell">
              <span>Брони турниров</span>
              <strong>
                {overview.metrics.activeBookings}{' '}
                <span className="crm-kpi-sep">/</span> {overview.metrics.activeWaitlist}
              </strong>
              <small className="muted">основной список / лист ожидания</small>
            </div>
            <div className="crm-metric-cell">
              <span>Зал и Lounge</span>
              <strong>
                {overview.metrics.pendingZoneBookings} <span className="crm-kpi-sep">/</span> {overview.metrics.pendingTableOrders}
              </strong>
              <small className="muted">заявки Lounge / заказы к столу</small>
            </div>
            <div className="crm-metric-cell">
              <span>Консьерж и отзывы</span>
              <strong>{overview.metrics.openDialogs}</strong>
              <small className="muted">
                открытых чатов · ср. оценка:{' '}
                {overview.metrics.avgFeedbackScore !== null ? `${overview.metrics.avgFeedbackScore} / 5` : 'нет оценок'}
              </small>
            </div>
            <div className="crm-metric-cell">
              <span>Партнёры и рефералы</span>
              <strong>
                {overview.metrics.activePartners} <span className="crm-kpi-sep">·</span> {overview.metrics.referralsConfirmed}/{overview.metrics.referralsTotal}
              </strong>
              <small className="muted">активных партнёров · подтв. друзей</small>
            </div>
          </section>
          {overview.actor.permissions.includes('marketing') && <><MarketingOverview /><MarketingCampaigns /><CommunitySettings /></>}
        </div>
      )}

      {overview && tab === 'reception' && canReception && (
        <div className="crm-stack">
          <section className="panel crm-panel" aria-label="Идентификация гостя на ресепшене">
            <div className="panel-head">
              <div>
                <h2>Поиск и QR-пропуск резидента</h2>
                <p className="muted crm-panel-sub">
                  Отсканируйте персональный QR-код карты или введите телефон, @telegram, никнейм либо ID (например, BG-0042)
                </p>
              </div>
            </div>
            <form className="crm-panel-body admin-form bg-reception" onSubmit={event => void handleLookup(event)}>
              <div className="crm-toolbar">
                <label className="search">
                  <QrCode size={17} />
                  <input
                    type="search"
                    value={lookupQuery}
                    onChange={event => setLookupQuery(event.target.value)}
                    placeholder="QR-код, телефон, никнейм или ID"
                    aria-label="Поиск гостя на ресепшене"
                    autoFocus
                  />
                </label>
                <button type="submit" className="button primary" disabled={searching || !lookupQuery.trim()}>
                  <Search size={16} /> {searching ? 'Проверяем…' : 'Найти гостя'}
                </button>
              </div>
              {canCheckin && (
                <label>
                  Комментарий к визиту (необязательно)
                  <input
                    type="text"
                    maxLength={160}
                    value={checkinNote}
                    onChange={event => setCheckinNote(event.target.value)}
                    placeholder="Например: гость в Lounge, стол 2 или с приглашённым другом"
                  />
                </label>
              )}
            </form>
          </section>

          {searchedOnce && !foundGuests.length && (
            <p className="empty">По запросу «{lookupQuery}» активных профилей резидентов не найдено</p>
          )}

          {foundGuests.map(guest => (
            <section className="panel crm-panel" key={guest.id} aria-label={`Карточка гостя ${guest.nickname}`}>
              <div className="panel-head">
                <Person
                  name={guest.fullName || guest.name}
                  nickname={guest.nickname}
                  detail={`${guest.id} · Карта ${guest.membershipId.toUpperCase()} · Статус ${guest.statusId.toUpperCase()}`}
                />
                <span className={guest.visitedTodayMsk ? 'bg-status' : 'count'}>
                  {guest.visitedTodayMsk ? `В клубе (${guest.todayMsk})` : `Визитов: ${guest.totalVisits}`}
                </span>
              </div>

              <div className="crm-panel-body crm-stack">
                <p className="muted">
                  Найдено: <strong>{matchKindLabels[guest.matchedBy] || guest.matchedBy}</strong>
                  {guest.phone ? ` · Тел.: ${guest.phone}` : ''}
                  {guest.telegram ? ` · TG: ${guest.telegram}` : ''}
                  {guest.barDeposit > 0 ? ` · Депозит бара: ${money(guest.barDeposit)}` : ''}
                  {` · Источник: ${guest.source}`}
                </p>

                {guest.activeBookings.length > 0 ? (
                  <div className="crm-mini-table">
                    <div className="crm-mini-head">
                      <span>Бронь турнира</span>
                      <span>Код</span>
                      <span>Статус / посадка</span>
                      <span>Действие</span>
                    </div>
                    {guest.activeBookings.map(booking => (
                      <div className="crm-mini-row" key={booking.tournamentId}>
                        <span className="crm-mini-name">
                          <strong>{booking.tournamentName}</strong>
                          <small className="muted">{booking.dateHuman}</small>
                        </span>
                        <span className="num">{booking.bookingCode || '—'}</span>
                        <span>
                          {booking.tableNo
                            ? `Стол ${booking.tableNo} · Бокс ${booking.seatNo}`
                            : booking.status === 'waitlist'
                              ? 'Лист ожидания'
                              : booking.status === 'active'
                                ? 'Пришёл'
                                : 'Записан'}
                        </span>
                        <span>
                          {canCheckin && (
                            <button
                              type="button"
                              className="button compact primary"
                              disabled={checkinBusyId === guest.id}
                              onClick={() => void handleConfirmCheckin(guest, booking.tournamentId)}
                            >
                              Подтвердить явку
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Активных записей на предстоящие турниры сейчас нет.</p>
                )}

                {canCheckin && (
                  <div className="actions">
                    <button
                      type="button"
                      className={guest.visitedTodayMsk ? 'button' : 'button primary'}
                      disabled={checkinBusyId === guest.id}
                      onClick={() => void handleConfirmCheckin(guest, null)}
                    >
                      <Check size={16} />{' '}
                      {checkinBusyId === guest.id
                        ? 'Сохраняем…'
                        : guest.visitedTodayMsk
                          ? 'Повторно зафиксировать вход'
                          : 'Подтвердить посещение клуба (без турнира)'}
                    </button>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {overview && tab === 'hall' && canHall && (
        <BigGameHallTab onChanged={() => void loadOverview()} />
      )}

      {overview && tab === 'reports' && canReports && (
        <BigGameFinanceReportsTab
          canFinance={canFinance}
          canGuestsExport={canGuestsExport}
          onChanged={() => void loadOverview()}
        />
      )}

      {overview && tab === 'awards' && canAwards && (
        <BigGameAwardsTab onChanged={() => void loadOverview()} />
      )}

      {overview && tab === 'feedback' && canFeedback && <BigGameFeedbackTab />}

      {overview && tab === 'audit' && (
        <div className="crm-two-col">
          <section className="panel crm-panel" aria-label="Матрица ролей сотрудников BIG GAME">
            <div className="panel-head">
              <h2>Роли сотрудников BIG GAME</h2>
              <span className="count">{overview.roleCatalog.length}</span>
            </div>
            <div className="crm-panel-body crm-stack">
              {overview.roleCatalog.map(roleItem => (
                <div key={roleItem.id} className="crm-bar-row">
                  <div className="crm-bar-head">
                    <strong>
                      {roleItem.label}
                      {overview.actor.role === roleItem.id ? ' (ваша роль)' : ''}
                    </strong>
                    <span className="muted">{roleItem.permissions.length} разд.</span>
                  </div>
                  <small className="muted">
                    {roleItem.permissions.map(p => permissionRuLabels[p] || p).join(' · ')}
                  </small>
                </div>
              ))}
            </div>
          </section>

          <section className="panel crm-panel" aria-label="Журнал действий">
            <div className="panel-head">
              <h2>Журнал действий (audit_log)</h2>
              <span className="count">{overview.recentAudit.length}</span>
            </div>
            <div className="crm-panel-body">
              {!canAudit ? (
                <p className="empty">Просмотр полного журнала аудита доступен владельцу и управляющему клуба</p>
              ) : overview.recentAudit.length ? (
                <ul className="journal">
                  {overview.recentAudit.map(entry => (
                    <li key={entry.id}>
                      <i />
                      <div>
                        <strong>
                          {entry.action}
                          {entry.targetId ? ` · ${entry.targetId}` : ''}
                        </strong>
                        <small>
                          {entry.actorId || entry.actorType} · {dateTimeFmt.format(entry.createdAt)} МСК
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Записей в журнале пока нет</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
