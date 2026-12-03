import { useCallback, useEffect, useState, type FormEvent } from 'react';
import './biggame.css';
import { Check, QrCode, Receipt, RefreshCw, Search, X } from 'lucide-react';
import type { Club } from '../../shared/model';
import { request } from '../api';
import { Heading, Person, money, pad } from '../widgets';
import type { useBigGameOverview } from './useBigGameOverview';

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

type ZoneBookingItem = {
  id: number;
  playerId: string;
  guestName: string;
  nickname: string;
  membershipId: string;
  phone: string;
  telegram: string;
  serviceId: string;
  serviceTitle: string;
  dateTime: string;
  guests: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  createdAt: number;
};

type TableOrderLine = {
  id?: string;
  title?: string;
  name?: string;
  qty?: number;
  price?: number;
};

type TableOrderItem = {
  id: number;
  playerId: string;
  guestName: string;
  nickname: string;
  membershipId: string;
  barDeposit: number;
  kind: 'bar_kitchen' | 'call_waiter';
  tableNo: number | null;
  seatNo: number | null;
  items: TableOrderLine[];
  summary: string;
  status: string;
  createdAt: number;
};

type HallSubTab = 'reception' | 'orders' | 'zones';

const timeFmt = new Intl.DateTimeFormat('ru-RU', {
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

const zoneStatusLabels: Record<string, string> = {
  pending: 'Ожидает подтверждения',
  confirmed: 'Подтверждена',
  cancelled: 'Отменена',
};

const orderStatusLabels: Record<string, string> = {
  new: 'Новый',
  accepted: 'Принят',
  in_progress: 'В работе',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

const QUICK_CATEGORIES = ['Бар', 'Кухня', 'Кальян', 'Дополнительные услуги'] as const;
const QUICK_METHODS: { id: string; label: string }[] = [
  { id: 'deposit', label: 'С депозита бара' },
  { id: 'card', label: 'Карта' },
  { id: 'cash', label: 'Наличные' },
  { id: 'transfer', label: 'Перевод / СБП' },
];

function calcOrderTotal(items: TableOrderLine[]): number {
  let sum = 0;
  for (const item of items) {
    const price = Number(item.price || 0);
    const qty = Number(item.qty || 1);
    if (price > 0 && qty > 0) sum += price * qty;
  }
  return Math.round(sum);
}

export default function BigGameHallScreen({
  club,
  state,
}: {
  club: Club;
  state: ReturnType<typeof useBigGameOverview>;
}) {
  const { overview, refresh } = state;
  const perms = overview?.actor.permissions ?? [];
  const canReception = perms.includes('reception') || perms.includes('guests');
  const canCheckin = perms.includes('reception');
  const canHall = perms.includes('hall_service');
  const canFinance = perms.includes('finance');

  const [subTab, setSubTab] = useState<HallSubTab>('reception');
  const activeTab: HallSubTab = !canHall ? 'reception' : !canReception && subTab === 'reception' ? 'orders' : subTab;

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Состояние стойки ресепшена
  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [foundGuests, setFoundGuests] = useState<ReceptionGuestCard[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [checkinBusyId, setCheckinBusyId] = useState<string | null>(null);
  const [checkinNote, setCheckinNote] = useState('');

  // Состояние очереди зала (заказы к столу + брони Lounge)
  const [zones, setZones] = useState<ZoneBookingItem[]>([]);
  const [orders, setOrders] = useState<TableOrderItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Быстрое проведение чека прямо из заказа зала
  const [billOrderId, setBillOrderId] = useState<number | null>(null);
  const [billCategory, setBillCategory] = useState<string>('Бар');
  const [billMethod, setBillMethod] = useState<string>('card');
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');

  const loadQueue = useCallback(async (signal?: AbortSignal) => {
    if (!canHall) return;
    setQueueLoading(true);
    try {
      const res = await request<{ zoneBookings: ZoneBookingItem[]; tableOrders: TableOrderItem[] }>(
        '/api/biggame/hall/queue',
        { signal },
      );
      if (!signal?.aborted) {
        setZones(res.zoneBookings || []);
        setOrders(res.tableOrders || []);
      }
    } catch (reason) {
      if (!signal?.aborted) {
        setError(reason instanceof Error ? reason.message : 'Не удалось загрузить очередь зала');
      }
    } finally {
      if (!signal?.aborted) setQueueLoading(false);
    }
  }, [canHall]);

  useEffect(() => {
    if (!canHall) return;
    const controller = new AbortController();
    void loadQueue(controller.signal);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadQueue(controller.signal);
    }, 10_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [canHall, loadQueue]);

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
          : `Гость @${guest.nickname} уже отмечен в клубе сегодня (${res.visitDateMsk} МСК)`,
      );
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось подтвердить визит');
    } finally {
      setCheckinBusyId(null);
    }
  }

  async function updateZone(id: number, status: 'confirmed' | 'cancelled') {
    setBusyKey(`zone:${id}`);
    setError('');
    try {
      await request(`/api/biggame/hall/zones/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await loadQueue();
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось обновить статус заявки');
    } finally {
      setBusyKey(null);
    }
  }

  async function updateOrder(id: number, status: 'in_progress' | 'done' | 'cancelled') {
    setBusyKey(`order:${id}`);
    setError('');
    try {
      await request(`/api/biggame/hall/orders/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await loadQueue();
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось обновить статус заказа');
    } finally {
      setBusyKey(null);
    }
  }

  function openQuickBill(order: TableOrderItem) {
    if (billOrderId === order.id) {
      setBillOrderId(null);
      return;
    }
    const est = calcOrderTotal(order.items);
    const itemsLabel = order.items.length
      ? order.items.map(line => `${line.title || line.name || 'Позиция'} ×${line.qty || 1}`).join(', ')
      : order.summary;
    setBillOrderId(order.id);
    setBillCategory('Бар');
    setBillTitle(itemsLabel.slice(0, 140));
    setBillAmount(est > 0 ? String(est) : '');
    setBillMethod(est > 0 && order.barDeposit >= est ? 'deposit' : order.barDeposit > 0 ? 'deposit' : 'card');
  }

  async function submitQuickBill(event: FormEvent<HTMLFormElement>, order: TableOrderItem) {
    event.preventDefault();
    const numAmount = Math.trunc(Number(billAmount));
    if (!Number.isFinite(numAmount) || numAmount <= 0) return;
    setBusyKey(`bill:${order.id}`);
    setError('');
    setNotice('');
    try {
      const res = await request<{ purchase: { receiptNo: string; amount: number } }>('/api/biggame/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'purchase',
          playerId: order.playerId,
          category: billCategory,
          method: billMethod,
          title: billTitle.trim() || billCategory,
          amount: numAmount,
        }),
      });
      if (order.status !== 'done' && order.status !== 'cancelled') {
        await request(`/api/biggame/hall/orders/${order.id}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'done' }),
        }).catch(() => {});
      }
      setBillOrderId(null);
      setNotice(`Чек ${res.purchase.receiptNo} на ${money(res.purchase.amount)} проведён гостю @${order.nickname}`);
      await loadQueue();
      refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось провести чек');
    } finally {
      setBusyKey(null);
    }
  }

  const activeOrdersCount = orders.filter(o => o.status !== 'done' && o.status !== 'cancelled').length;
  const pendingZonesCount = zones.filter(z => z.status === 'pending').length;

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Ресепшен и зал"
        subtitle={
          canHall
            ? `${club.name} · QR-пропуск резидента, заказы к игровым боксам и брони Lounge`
            : `${club.name} · Проверка QR-пропуска и подтверждение явки гостя`
        }
        actions={
          canHall ? (
            <button type="button" className="button" disabled={queueLoading} onClick={() => void loadQueue()}>
              <RefreshCw size={16} /> Обновить очередь
            </button>
          ) : undefined
        }
      />

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert" role="status">{notice}</p>}

      {canHall && canReception && (
        <div className="tabs" aria-label="Рабочие зоны ресепшена и зала">
          <button type="button" aria-pressed={activeTab === 'reception'} onClick={() => setSubTab('reception')}>
            Вход и QR
            {(overview?.metrics.activeBookings ?? 0) > 0 && <span>{overview?.metrics.activeBookings}</span>}
          </button>
          <button type="button" aria-pressed={activeTab === 'orders'} onClick={() => setSubTab('orders')}>
            Заказы к столу
            {activeOrdersCount > 0 && <span>{activeOrdersCount}</span>}
          </button>
          <button type="button" aria-pressed={activeTab === 'zones'} onClick={() => setSubTab('zones')}>
            Брони Lounge и зон
            {pendingZonesCount > 0 && <span>{pendingZonesCount}</span>}
          </button>
        </div>
      )}

      {activeTab === 'reception' && canReception && (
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
                    placeholder="QR-код, телефон, @telegram, никнейм или ID"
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

      {activeTab === 'orders' && canHall && (
        <section className="panel crm-panel" aria-label="Заказы к столу и вызовы официанта">
          <div className="panel-head">
            <div>
              <h2>Сервис в зале (к игровому боксу)</h2>
              <p className="muted crm-panel-sub">Вызовы официанта и заказы из меню бара и кухни из приложения гостя</p>
            </div>
            <span className="count">{activeOrdersCount} акт.</span>
          </div>

          <div className="crm-panel-body crm-stack">
            {queueLoading && !orders.length ? (
              <p className="empty">Загружаем заказы зала…</p>
            ) : orders.length ? (
              orders.map(order => {
                const isClosed = order.status === 'done' || order.status === 'cancelled';
                const seatTag =
                  order.tableNo !== null
                    ? `Стол ${pad(order.tableNo)}${order.seatNo !== null ? ` · Бокс ${pad(order.seatNo)}` : ''}`
                    : 'В зале';
                const isBilling = billOrderId === order.id;

                return (
                  <div key={order.id} className="crm-bar-row">
                    <div className="crm-bar-head">
                      <Person
                        name={order.guestName}
                        nickname={order.nickname}
                        detail={`${seatTag} · ${order.kind === 'call_waiter' ? 'Вызов официанта' : 'Заказ бара/кухни'}`}
                      />
                      <span className={order.status === 'done' ? 'bg-status' : 'count'}>
                        {orderStatusLabels[order.status] || order.status}
                      </span>
                    </div>
                    <small className="muted">
                      {order.summary}
                      {order.barDeposit > 0 ? ` · Депозит бара: ${money(order.barDeposit)}` : ''}
                      {` · ${timeFmt.format(order.createdAt)}`}
                    </small>
                    {order.items.length > 0 && (
                      <small className="muted">
                        Позиции:{' '}
                        {order.items
                          .map(line => `${line.title || line.name || 'Позиция'} ×${line.qty || 1}`)
                          .join(', ')}
                      </small>
                    )}

                    <div className="actions">
                      {!isClosed && order.status !== 'in_progress' && (
                        <button
                          type="button"
                          className="button compact"
                          disabled={busyKey === `order:${order.id}`}
                          onClick={() => void updateOrder(order.id, 'in_progress')}
                        >
                          В работу
                        </button>
                      )}
                      {!isClosed && (
                        <button
                          type="button"
                          className="button compact primary"
                          disabled={busyKey === `order:${order.id}`}
                          onClick={() => void updateOrder(order.id, 'done')}
                        >
                          <Check size={14} /> Выполнено
                        </button>
                      )}
                      {canFinance && order.kind === 'bar_kitchen' && order.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="button compact"
                          aria-expanded={isBilling}
                          onClick={() => openQuickBill(order)}
                        >
                          <Receipt size={14} /> {isBilling ? 'Скрыть чек' : 'Провести чек'}
                        </button>
                      )}
                      {!isClosed && (
                        <button
                          type="button"
                          className="button compact"
                          disabled={busyKey === `order:${order.id}`}
                          onClick={() => void updateOrder(order.id, 'cancelled')}
                        >
                          Отменить
                        </button>
                      )}
                    </div>

                    {isBilling && canFinance && (
                      <form className="admin-form bg-inline-bill" onSubmit={event => void submitQuickBill(event, order)}>
                        <div className="fields-grid">
                          <label>
                            Категория
                            <select value={billCategory} onChange={e => setBillCategory(e.target.value)}>
                              {QUICK_CATEGORIES.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Способ оплаты
                            <select value={billMethod} onChange={e => setBillMethod(e.target.value)}>
                              {QUICK_METHODS.map(m => (
                                <option key={m.id} value={m.id}>{m.label}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="fields-grid">
                          <label>
                            Наименование в чеке
                            <input
                              type="text"
                              maxLength={140}
                              value={billTitle}
                              onChange={e => setBillTitle(e.target.value)}
                              required
                            />
                          </label>
                          <label>
                            Сумма, ₽
                            <input
                              type="number"
                              min={1}
                              max={5000000}
                              required
                              value={billAmount}
                              onChange={e => setBillAmount(e.target.value)}
                              placeholder="1500"
                            />
                          </label>
                        </div>
                        <div className="actions">
                          <button type="submit" className="button compact primary" disabled={busyKey === `bill:${order.id}`}>
                            {busyKey === `bill:${order.id}` ? 'Проводим…' : 'Провести и закрыть заказ'}
                          </button>
                          <button type="button" className="button compact" onClick={() => setBillOrderId(null)}>
                            Отмена
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="empty">Активных вызовов официанта и заказов к столу нет</p>
            )}
          </div>
        </section>
      )}

      {activeTab === 'zones' && canHall && (
        <section className="panel crm-panel" aria-label="Заявки на Lounge и дополнительные зоны">
          <div className="panel-head">
            <div>
              <h2>Бронирование Lounge, PS5 и зон отдыха</h2>
              <p className="muted crm-panel-sub">При подтверждении или отмене гость сразу получает уведомление в приложении</p>
            </div>
            <span className="count">{pendingZonesCount} ожид.</span>
          </div>

          <div className="crm-panel-body crm-stack">
            {queueLoading && !zones.length ? (
              <p className="empty">Загружаем заявки…</p>
            ) : zones.length ? (
              zones.map(item => (
                <div key={item.id} className="crm-bar-row">
                  <div className="crm-bar-head">
                    <Person
                      name={item.guestName}
                      nickname={item.nickname}
                      detail={`${item.serviceTitle} · ${item.dateTime} · гостей: ${item.guests}`}
                    />
                    <span className={item.status === 'confirmed' ? 'bg-status' : 'count'}>
                      {zoneStatusLabels[item.status] || item.status}
                    </span>
                  </div>
                  <small className="muted">
                    {[item.phone, item.telegram, `Карта ${item.membershipId.toUpperCase()}`, timeFmt.format(item.createdAt)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {item.status === 'pending' && (
                    <div className="actions">
                      <button
                        type="button"
                        className="button compact primary"
                        disabled={busyKey === `zone:${item.id}`}
                        onClick={() => void updateZone(item.id, 'confirmed')}
                      >
                        <Check size={14} /> Подтвердить
                      </button>
                      <button
                        type="button"
                        className="button compact"
                        disabled={busyKey === `zone:${item.id}`}
                        onClick={() => void updateZone(item.id, 'cancelled')}
                      >
                        <X size={14} /> Отклонить
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="empty">Заявок на бронирование Lounge и игровых зон пока нет</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
