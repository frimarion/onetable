import { useCallback, useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import { request } from '../api';
import { Person, money, pad } from '../widgets';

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

const timeFmt = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});

const zoneStatusLabels: Record<string, string> = {
  pending: 'Ожидает подтверждения',
  confirmed: 'Подтверждена',
  cancelled: 'Отменена',
};

const orderStatusLabels: Record<string, string> = {
  new: 'Новый',
  accepted: 'Принят',
  in_progress: 'Готовится / в работе',
  done: 'Выполнен',
  cancelled: 'Отменён',
};

export function BigGameHallTab({ onChanged }: { onChanged?: () => void }) {
  const [zones, setZones] = useState<ZoneBookingItem[]>([]);
  const [orders, setOrders] = useState<TableOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadQueue = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const res = await request<{ zoneBookings: ZoneBookingItem[]; tableOrders: TableOrderItem[] }>(
        '/api/biggame/hall/queue',
        { signal },
      );
      setZones(res.zoneBookings || []);
      setOrders(res.tableOrders || []);
    } catch (reason) {
      if (!signal?.aborted) {
        setError(reason instanceof Error ? reason.message : 'Не удалось загрузить очередь зала');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadQueue(controller.signal);
    return () => controller.abort();
  }, [loadQueue]);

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
      onChanged?.();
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
      onChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось обновить статус заказа');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="crm-stack">
      {error && <p className="alert" role="alert">{error}</p>}

      <div className="crm-two-col">
        <section className="panel crm-panel" aria-label="Заявки на Lounge и дополнительные зоны">
          <div className="panel-head">
            <div>
              <h2>Бронирование Lounge / PS5 / Зон</h2>
              <p className="muted crm-panel-sub">При подтверждении или отмене гость сразу получает уведомление в приложении</p>
            </div>
            <button type="button" className="button compact" disabled={loading} onClick={() => void loadQueue()}>
              <RefreshCw size={14} /> Обновить
            </button>
          </div>

          <div className="crm-panel-body crm-stack">
            {loading && !zones.length ? (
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
                    <span className={item.status === 'confirmed' ? 'crm-consent-pill ok' : 'count'}>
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

        <section className="panel crm-panel" aria-label="Заказы к столу и вызовы официанта">
          <div className="panel-head">
            <div>
              <h2>Сервис в зале (к игровому боксу)</h2>
              <p className="muted crm-panel-sub">Вызовы официанта и заказы из меню бара и кухни из приложения гостя</p>
            </div>
            <span className="count">{orders.filter(o => o.status !== 'done' && o.status !== 'cancelled').length} акт.</span>
          </div>

          <div className="crm-panel-body crm-stack">
            {loading && !orders.length ? (
              <p className="empty">Загружаем заказы зала…</p>
            ) : orders.length ? (
              orders.map(order => {
                const isClosed = order.status === 'done' || order.status === 'cancelled';
                const seatTag =
                  order.tableNo !== null
                    ? `Стол ${pad(order.tableNo)}${order.seatNo !== null ? ` · Бокс ${pad(order.seatNo)}` : ''}`
                    : 'В зале';
                return (
                  <div key={order.id} className="crm-bar-row">
                    <div className="crm-bar-head">
                      <Person
                        name={order.guestName}
                        nickname={order.nickname}
                        detail={`${seatTag} · ${order.kind === 'call_waiter' ? 'Вызов официанта' : 'Заказ бара/кухни'}`}
                      />
                      <span className={order.status === 'done' ? 'crm-consent-pill ok' : 'count'}>
                        {orderStatusLabels[order.status] || order.status}
                      </span>
                    </div>
                    <small className="muted">
                      {order.summary}
                      {order.barDeposit > 0 ? ` · Депозит: ${money(order.barDeposit)}` : ''}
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
                    {!isClosed && (
                      <div className="actions">
                        {order.status !== 'in_progress' && (
                          <button
                            type="button"
                            className="button compact"
                            disabled={busyKey === `order:${order.id}`}
                            onClick={() => void updateOrder(order.id, 'in_progress')}
                          >
                            В работу
                          </button>
                        )}
                        <button
                          type="button"
                          className="button compact primary"
                          disabled={busyKey === `order:${order.id}`}
                          onClick={() => void updateOrder(order.id, 'done')}
                        >
                          <Check size={14} /> Выполнено
                        </button>
                        <button
                          type="button"
                          className="button compact"
                          disabled={busyKey === `order:${order.id}`}
                          onClick={() => void updateOrder(order.id, 'cancelled')}
                        >
                          Отменить
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="empty">Активных вызовов официанта и заказов к столу нет</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
