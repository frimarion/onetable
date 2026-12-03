import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../api';

type Chat = {
  player_id: string;
  nickname: string;
  channel: string;
  dialog_status: string;
  assignee: string;
  body: string;
  created_at: string | number;
  unread_count: number;
  fullName: string;
};

type Thread = {
  messages: {
    id: string;
    author: string;
    body: string;
    has_image?: boolean;
    delivery_state: string | null;
    direction: string;
    created_at: string | number;
    unread: boolean;
  }[];
  notes: { id: string; body: string }[];
  guest: {
    nickname: string;
    season_pts: number;
    membership_id: string;
    id: string;
    fullName: string;
    phone: string;
    telegram: string;
    instagram: string;
    games: number;
    visits: number;
  };
};

const deliveryLabels: Record<string, string> = {
  pending: 'Ожидает подтверждения',
  sent: 'Принято Telegram',
  failed: 'Ошибка отправки',
  unknown: 'Доставка не подтверждена',
};

const channels: Record<string, string> = {
  app_concierge: 'Приложение',
  telegram: 'Telegram',
  instagram: 'Instagram Direct (скоро)',
};

const clock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function MessageTime({ value }: { value: string | number }) {
  const date = new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{clock.format(date)} МСК</time>;
}

function ChatImage({ playerId, id }: { playerId: string; id: string }) {
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function load() {
    controller.current = new AbortController();
    const { signal } = controller.current;
    setLoading(true);
    setError('');
    try {
      const file = await request<{ type: string; data: string }>(
        '/api/biggame/chats/image?' + new URLSearchParams({ playerId, id }),
        { signal },
      );
      if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('Формат изображения не поддерживается');
      if (!signal.aborted) setImage('data:' + file.type + ';base64,' + file.data);
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : 'Ошибка загрузки');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }
  return (
    <div>
      {image ? (
        <img src={image} alt="Изображение от гостя" style={{ maxWidth: '100%', height: 'auto' }} />
      ) : (
        <button type="button" className="button compact" disabled={loading} onClick={() => void load()}>
          {loading ? 'Загружаем…' : 'Открыть изображение'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function useChatList(enabled: boolean) {
  const [rows, setRows] = useState<Chat[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (!enabled) {
      setRows(null);
      setError('');
      return;
    }
    const controller = new AbortController();
    let pending = false;
    async function load() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const list = await request<{ items: Chat[] }>('/api/biggame/chats', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setRows(list.items);
          setError('');
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = setInterval(() => void load(), 8000);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, revision]);
  return { rows, error, refresh, unread: rows?.reduce((sum, row) => sum + row.unread_count, 0) ?? 0 };
}

export function BigGameChats({
  list,
  focusPlayerId,
  onFocusedPlayerHandled,
}: {
  list: ReturnType<typeof useChatList>;
  focusPlayerId?: string | null;
  onFocusedPlayerHandled?: () => void;
}) {
  const rows = list.rows ?? [];
  const refreshList = list.refresh;
  const [chat, select] = useState<Chat | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [filter, setFilter] = useState('');
  const [revision, refresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [assigneeInput, setAssigneeInput] = useState('');
  const profile = useRef<HTMLDetailsElement>(null);

  const activeRow = chat
    ? rows.find(r => r.player_id === chat.player_id && r.channel === chat.channel) ?? chat
    : null;

  useEffect(() => {
    setAssigneeInput(activeRow?.assignee || '');
  }, [activeRow?.player_id, activeRow?.channel, activeRow?.assignee]);

  useEffect(() => {
    if (!focusPlayerId || !rows.length) return;
    const match = rows.find(r => r.player_id === focusPlayerId);
    if (match) {
      setFilter('');
      setThread(null);
      select(match);
    }
    onFocusedPlayerHandled?.();
  }, [focusPlayerId, rows, onFocusedPlayerHandled]);

  useEffect(() => {
    const controller = new AbortController();
    if (!chat) return;
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        if (chat) {
          const next = await request<Thread>(
            '/api/biggame/chats/thread?' + new URLSearchParams({ playerId: chat.player_id, channel: chat.channel }),
            { signal: controller.signal },
          );
          if (!controller.signal.aborted) setThread(next);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = setInterval(() => void load(), 8000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [chat, revision]);

  useEffect(() => {
    if (!chat || !thread) return;
    const ids = thread.messages.filter(m => m.unread).map(m => m.id);
    if (!ids.length) return;
    const controller = new AbortController();
    let pending = false;
    async function markRead() {
      if (document.visibilityState !== 'visible' || pending) return;
      pending = true;
      try {
        for (let i = 0; i < ids.length; i += 200) {
          await request('/api/biggame/chats/thread', {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              playerId: chat!.player_id,
              channel: chat!.channel,
              action: 'read',
              messageIds: ids.slice(i, i + 200),
            }),
          });
        }
        if (!controller.signal.aborted) {
          refreshList();
          refresh(n => n + 1);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      }
    }
    void markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', markRead);
    };
  }, [chat, thread, refreshList]);

  function openProfile() {
    if (!profile.current) return;
    profile.current.open = true;
    profile.current.querySelector('summary')?.focus();
    profile.current.scrollIntoView({ block: 'nearest' });
  }

  async function save(action: string, value: string) {
    if (!chat || !value.trim()) return false;
    setBusy(true);
    try {
      await request('/api/biggame/chats/thread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: chat.player_id,
          channel: chat.channel,
          action,
          value,
          requestId: crypto.randomUUID(),
        }),
      });
      setError('');
      refreshList();
      refresh(n => n + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const currentStatus = activeRow?.dialog_status || 'Новый';

  return (
    <section className="crm-stack">
      {(error || list.error) && <p className="alert" role="alert">{error || list.error}</p>}
      {chat && (
        <button
          type="button"
          className="button compact bg-chat-back"
          onClick={() => {
            select(null);
            setThread(null);
            setError('');
          }}
        >
          К списку диалогов
        </button>
      )}
      <div className={chat ? 'bg-chats has-thread' : 'bg-chats'}>
        <section className="panel crm-panel">
          <div className="panel-head crm-filters">
            <h2>Диалоги</h2>
            <select
              aria-label="Канал"
              value={filter}
              onChange={e => {
                setFilter(e.target.value);
                select(null);
                setThread(null);
              }}
            >
              <option value="">Все каналы</option>
              {Object.entries(channels).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </div>
          <div className="crm-panel-body">
            {rows
              .filter(r => !filter || filter === r.channel)
              .map(r => (
                <button
                  key={r.player_id + r.channel}
                  className="bg-dialog"
                  data-unread={r.unread_count > 0}
                  aria-pressed={r.channel === chat?.channel && r.player_id === chat.player_id}
                  disabled={busy}
                  onClick={() => {
                    if (chat?.player_id !== r.player_id || chat.channel !== r.channel) {
                      setThread(null);
                      select(r);
                    }
                  }}
                >
                  <strong>{r.nickname}</strong>
                  {r.fullName && r.fullName !== r.nickname && <span>{r.fullName}</span>}
                  <small>{channels[r.channel] || r.channel} · {r.dialog_status}</small>
                  <MessageTime value={r.created_at} />
                  {r.unread_count > 0 && <b className="bg-unread-count">Непрочитано: {r.unread_count}</b>}
                </button>
              ))}
            {!list.rows && !list.error && <p role="status">Загружаем диалоги…</p>}
            {list.rows && !rows.some(r => !filter || filter === r.channel) && (
              <p className="empty">
                {filter === 'instagram'
                  ? 'Канал Instagram Direct готовится к подключению через официальный API'
                  : 'Диалогов пока нет'}
              </p>
            )}
          </div>
        </section>

        {!chat && (
          <section className="panel bg-chat-placeholder">
            <h3>Выберите диалог слева, чтобы ответить резиденту</h3>
          </section>
        )}
        {chat && !thread && !error && <p role="status">Загружаем переписку…</p>}

        {chat && thread && (
          <>
            <section className="panel crm-panel">
              <div className="panel-head">
                <h3>{thread.guest.nickname}</h3>
                <button type="button" className="button compact" onClick={openProfile}>
                  Карточка резидента
                </button>
              </div>
              <div className="crm-panel-body">
                {thread.messages.map(m => (
                  <article key={m.id} className="bg-chat-message">
                    <header>
                      <strong>{m.direction === 'in' ? thread.guest.nickname : m.author}</strong>
                      <MessageTime value={m.created_at} />
                    </header>
                    <p>{m.body}</p>
                    {m.has_image && <ChatImage playerId={thread.guest.id} id={String(m.id)} />}
                    {m.delivery_state && <small className="muted">{deliveryLabels[m.delivery_state]}</small>}
                  </article>
                ))}
                {(chat.channel === 'app_concierge' || chat.channel === 'telegram') && (
                  <form
                    className="admin-form"
                    onSubmit={async e => {
                      e.preventDefault();
                      const f = e.currentTarget;
                      if (await save('reply', String(new FormData(f).get('value')))) f.reset();
                    }}
                  >
                    <textarea
                      placeholder={`Ответ для ${thread.guest.nickname}`}
                      name="value"
                      aria-label={`Ответ для ${thread.guest.nickname}`}
                      required
                      maxLength={2000}
                    />
                    <button className="button primary" disabled={busy}>Ответить</button>
                  </form>
                )}
              </div>
            </section>

            <aside className="panel crm-panel">
              <div className="panel-head">
                <h3>{thread.guest.fullName || thread.guest.nickname}</h3>
              </div>
              <div className="crm-panel-body">
                <details ref={profile} key={thread.guest.id} className="bg-chat-profile" open>
                  <summary>Профиль резидента</summary>
                  <dl>
                    {Object.entries({
                      'ID резидента': thread.guest.id,
                      'Членство': thread.guest.membership_id.toUpperCase(),
                      'Баллы сезона': thread.guest.season_pts,
                      'Турниры': thread.guest.games,
                      'Визиты': thread.guest.visits,
                      'Телефон': thread.guest.phone,
                      'Telegram': thread.guest.telegram,
                      'Instagram': thread.guest.instagram,
                    })
                      .filter(([, v]) => v !== '' && v != null)
                      .map(([label, v]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                  </dl>
                </details>

                <label className="admin-form">
                  <span className="muted">Статус диалога</span>
                  <select
                    aria-label="Статус диалога"
                    value={currentStatus}
                    disabled={busy}
                    onChange={e => void save('status', e.target.value)}
                  >
                    {['Новый', 'В работе', 'Закрыт'].map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>

                <form
                  className="admin-form"
                  onSubmit={async e => {
                    e.preventDefault();
                    await save('assignee', assigneeInput);
                  }}
                >
                  <label>
                    <span className="muted">Ответственный сотрудник</span>
                    <div className="bg-inline-input">
                      <input
                        placeholder="Имя сотрудника"
                        required
                        value={assigneeInput}
                        disabled={busy}
                        onChange={e => setAssigneeInput(e.target.value)}
                      />
                      <button className="button compact" disabled={busy || !assigneeInput.trim()}>
                        Сохранить
                      </button>
                    </div>
                  </label>
                </form>

                <form
                  className="admin-form"
                  onSubmit={async e => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    if (await save('note', String(new FormData(f).get('value')))) f.reset();
                  }}
                >
                  <label>
                    <span className="muted">Внутренняя заметка</span>
                    <input
                      placeholder="Видна только сотрудникам"
                      required
                      name="value"
                      disabled={busy}
                    />
                  </label>
                  <button className="button compact" disabled={busy}>Добавить заметку</button>
                </form>

                {thread.notes.length > 0 && (
                  <div className="crm-feed">
                    {thread.notes.map(n => (
                      <div key={n.id} className="crm-note">
                        <p>{n.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </>
        )}
      </div>
    </section>
  );
}
