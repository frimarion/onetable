import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { request } from '../api';

interface Referral {
  id: string;
  inviter: string;
  guest: string;
  referrer_id: string;
  invited_player_id: string | null;
  status: string;
  bonus_granted: boolean;
  review_state: string;
  review_note: string;
  review_version: number;
}

type Values = Record<string, string | number>;
export type ContentKind = 'faq' | 'menu' | 'services' | 'club';

interface Entry {
  id: string;
  kind: ContentKind;
  version: number;
  draft: Values | null;
  live: Values | null;
}

interface Catalog {
  items: Entry[];
  fields: Record<ContentKind, Record<string, string>>;
  categories: { id: string; label: string }[];
}

const sections: Record<ContentKind, string> = {
  menu: 'Меню бара и кухни',
  services: 'Услуги и Lounge',
  faq: 'Частые вопросы (FAQ)',
  club: 'Контакты и адрес клуба',
};

const stages: Record<string, string> = {
  invited: 'Приглашён',
  registered: 'Зарегистрирован',
  visited: 'Посетил клуб',
};

const MULTILINE_FIELDS = new Set(['a', 'desc', 'conditions', 'entrance', 'parking', 'note']);

function useDesk<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, reload] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    request<T>(path, { signal: c.signal })
      .then(result => {
        if (!c.signal.aborted) setData(result);
      })
      .catch(e => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => c.abort();
  }, [path, revision]);

  async function save(payload: object, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setData(await request<T>(path));
      setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const feedback = (
    <>
      {error && (
        <div className="alert bg-detail-heading" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="button compact"
            onClick={() => {
              setError('');
              reload(n => n + 1);
            }}
          >
            Обновить список
          </button>
        </div>
      )}
      {notice && <p className="inline-ok" role="status">{notice}</p>}
      {!data && !error && <p className="empty" role="status">Загружаем данные…</p>}
    </>
  );
  return { data, busy, feedback, save };
}

export function ReferralDesk() {
  const { data, busy, feedback, save } = useDesk<{ items: Referral[] }>('/api/biggame/referrals');
  const [query, setQuery] = useState('');
  const [onlyHeld, setOnlyHeld] = useState(false);

  const rows = (data?.items || []).filter(
    r =>
      (!onlyHeld || r.review_state === 'held') &&
      [r.inviter, r.guest, r.referrer_id, r.invited_player_id].some(v =>
        v?.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );

  return (
    <section className="panel crm-panel">
      <div className="panel-head">
        <h2>Реферальная программа</h2>
        <span className="count">{rows.length}</span>
      </div>
      <div className="crm-panel-body crm-stack">
        {feedback}
        <div className="admin-form bg-partner-form">
          <label>
            Найти игрока
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Никнейм или ID гостя" />
          </label>
          <label className="bg-checkbox">
            <input type="checkbox" checked={onlyHeld} onChange={e => setOnlyHeld(e.target.checked)} />
            Только на проверке
          </label>
        </div>

        {data && !rows.length && <p className="empty">Приглашений по выбранному фильтру не найдено</p>}

        {rows.map(r => (
          <details key={r.id} className="bg-chat-profile bg-card-row">
            <summary>
              {r.inviter} → {r.guest} ·{' '}
              {r.review_state === 'held'
                ? 'На проверке'
                : r.review_state === 'rejected'
                  ? 'Отклонено'
                  : stages[r.status] || r.status}
            </summary>
            <div className="crm-stack" style={{ marginTop: 12 }}>
              <p className="muted">
                Этап: <strong>{stages[r.status] || r.status}</strong> ·{' '}
                {r.bonus_granted ? 'Начислено 1 500 ₽ на бар' : 'Бонус не начислен'}
              </p>
              {r.review_note && <p className="muted">Последнее решение: {r.review_note}</p>}
              <form
                key={r.review_version}
                className="admin-form"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value;
                  if (action) {
                    void save(
                      { id: r.id, version: r.review_version, action, note: new FormData(form).get('note') },
                      'Решение сохранено',
                    );
                  }
                }}
              >
                <label>
                  Причина решения
                  <input name="note" required maxLength={500} placeholder="Комментарий проверки для журнала" />
                </label>
                <div className="actions">
                  {r.review_state === 'held' ? (
                    <>
                      <button disabled={busy} value="release" className="button primary compact">
                        Подтвердить приглашение
                      </button>
                      {!r.bonus_granted && (
                        <button disabled={busy} value="reject" className="button compact">
                          Отклонить бонус
                        </button>
                      )}
                    </>
                  ) : (
                    <button disabled={busy} value="hold" className="button compact">
                      Взять на проверку
                    </button>
                  )}
                </div>
              </form>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function cardTitle(entry: Entry): string {
  const v = entry.draft || entry.live;
  return String(v?.title || v?.q || v?.address || 'Новая карточка');
}

function cardStateLabel(entry: Entry): { label: string; isLive: boolean } {
  if (entry.version === 0 && !entry.live && !entry.draft) return { label: 'Новая', isLive: false };
  if (entry.live && entry.draft) return { label: 'Опубликовано · черновик', isLive: true };
  if (entry.live) return { label: 'Опубликовано', isLive: true };
  if (entry.draft) return { label: 'Черновик', isLive: false };
  return { label: 'Снято', isLive: false };
}

function Editor({
  entry,
  fields,
  categories,
  busy,
  save,
}: {
  entry: Entry;
  fields: Record<string, string>;
  categories: Catalog['categories'];
  busy: boolean;
  save: (p: object, s: string) => Promise<void>;
}) {
  const initial =
    entry.draft ||
    entry.live ||
    Object.fromEntries(
      Object.keys(fields).map(k => [
        k,
        k === 'category' && entry.kind === 'menu' ? 'main' : k === 'price' && entry.kind === 'menu' ? 0 : '',
      ]),
    );
  const [values, set] = useState<Values>(initial);
  const [preview, show] = useState(false);
  const dirty = JSON.stringify(initial) !== JSON.stringify(values);

  function act(action: string, notice: string) {
    void save({ id: entry.id, kind: entry.kind, version: entry.version, action, value: values }, notice);
  }

  const status = cardStateLabel(entry);

  return (
    <form
      className="admin-form"
      onSubmit={e => {
        e.preventDefault();
        act('save', 'Черновик сохранён');
      }}
    >
      <div className="crm-bar-head">
        <strong>{cardTitle(entry)}</strong>
        <span className={status.isLive ? 'bg-status' : 'count'}>{status.label}</span>
      </div>

      {Object.entries(fields).map(([key, label]) => {
        const isOptional = ['photo', 'badge', 'note'].includes(key);
        const isPrice = key === 'price' && entry.kind === 'menu';
        const isPhoto = key === 'photo';
        const isMultiline = MULTILINE_FIELDS.has(key);

        return (
          <label key={key}>
            {label}
            {key === 'category' && entry.kind === 'menu' ? (
              <select value={values[key]} onChange={e => set({ ...values, [key]: e.target.value })}>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            ) : isPrice ? (
              <input
                type="number"
                min={0}
                max={1000000}
                required
                value={values[key] ?? 0}
                onChange={e => set({ ...values, [key]: e.target.value !== '' ? Number(e.target.value) : '' })}
              />
            ) : isMultiline ? (
              <textarea
                rows={3}
                value={String(values[key] ?? '')}
                maxLength={2000}
                required={!isOptional}
                onChange={e => set({ ...values, [key]: e.target.value })}
              />
            ) : (
              <input
                type={isPhoto ? 'url' : 'text'}
                value={String(values[key] ?? '')}
                maxLength={isPhoto ? 500 : 240}
                placeholder={isPhoto ? 'https://…' : undefined}
                required={!isOptional}
                onChange={e => set({ ...values, [key]: e.target.value })}
              />
            )}
          </label>
        );
      })}

      {preview && (
        <article className="bg-card-row crm-stack">
          <h3>{String(values.title || values.q || values.address || '')}</h3>
          {typeof values.photo === 'string' && /^https:\/\//.test(values.photo) && (
            <img alt="" src={values.photo} style={{ maxWidth: '100%', borderRadius: 8 }} />
          )}
          {Object.entries(values)
            .filter(([k, v]) => v !== '' && !['title', 'q', 'photo', 'address'].includes(k))
            .map(([k, v]) => (
              <p key={k} className="muted">
                {entry.kind === 'club' ? fields[k] + ' · ' : ''}
                {k === 'category' && entry.kind === 'menu'
                  ? categories.find(c => c.id === v)?.label
                  : v}
                {k === 'price' && entry.kind === 'menu' ? ' ₽' : ''}
              </p>
            ))}
        </article>
      )}

      <div className="actions">
        <button disabled={busy} className="button">
          Сохранить черновик
        </button>
        <button
          type="button"
          disabled={busy || !entry.draft || dirty}
          className="button primary"
          onClick={() => act('publish', 'Опубликовано в приложении')}
          title={dirty ? 'Сначала сохраните черновик' : undefined}
        >
          Опубликовать в приложении
        </button>
        <button type="button" className="button" aria-expanded={preview} onClick={() => show(!preview)}>
          {preview ? 'Скрыть предпросмотр' : 'Предпросмотр'}
        </button>
        {entry.live && (
          <button
            type="button"
            disabled={busy || dirty}
            className="button"
            onClick={() => act('withdraw', 'Публикация снята')}
          >
            {entry.kind === 'club' ? 'Вернуть базовые контакты' : 'Снять с публикации'}
          </button>
        )}
      </div>
    </form>
  );
}

export function ContentDesk({ allowedKinds }: { allowedKinds?: ContentKind[] } = {}) {
  const { data, busy, feedback, save } = useDesk<Catalog>('/api/biggame/content');
  const kinds = allowedKinds && allowedKinds.length ? allowedKinds : (['menu', 'services', 'faq', 'club'] as ContentKind[]);
  const [kind, selectKind] = useState<ContentKind>(kinds[0]);
  const activeKind: ContentKind = kinds.includes(kind) ? kind : kinds[0];
  const [id, select] = useState('');

  const list = data?.items.filter(x => x.kind === activeKind) || [];
  const selected =
    list.find(x => x.id === id) ||
    (id ? { id, kind: activeKind, version: 0, draft: null, live: null } : list[0]);

  return (
    <div className="crm-stack">
      {feedback}
      {data && (
        <div className="rating-studio bg-cms-studio">
          <section className="panel admin-pane rating-presets-pane">
            {kinds.length > 1 && (
              <div className="crm-segmented" role="group" aria-label="Подраздел контента">
                {kinds.map(k => (
                  <button
                    key={k}
                    type="button"
                    className={activeKind === k ? 'crm-seg-btn active' : 'crm-seg-btn'}
                    aria-pressed={activeKind === k}
                    onClick={() => {
                      selectKind(k);
                      select('');
                    }}
                  >
                    {sections[k]}
                  </button>
                ))}
              </div>
            )}

            <div className="crm-bar-head">
              <h2>{sections[activeKind]}</h2>
              {activeKind !== 'club' && (
                <button
                  type="button"
                  disabled={busy}
                  className="button compact"
                  onClick={() => select(crypto.randomUUID())}
                >
                  <Plus size={14} /> Новая
                </button>
              )}
            </div>

            <div className="rating-preset-list">
              {list.map(item => {
                const st = cardStateLabel(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={'rating-preset-item' + (selected?.id === item.id ? ' selected' : '')}
                    disabled={busy}
                    onClick={() => select(item.id)}
                  >
                    <strong>{cardTitle(item)}</strong>
                    <small>{st.label}</small>
                  </button>
                );
              })}
              {id && !list.some(x => x.id === id) && (
                <button type="button" className="rating-preset-item selected" disabled={busy}>
                  <strong>Новая карточка</strong>
                  <small>Не сохранена</small>
                </button>
              )}
              {!list.length && !id && <p className="muted">Карточек в этом разделе пока нет.</p>}
            </div>
          </section>

          <section className="panel admin-pane editor-section">
            {selected ? (
              <Editor
                key={activeKind + selected.id + ':' + selected.version}
                entry={selected}
                fields={data.fields[activeKind]}
                categories={data.categories}
                busy={busy}
                save={save}
              />
            ) : (
              <p className="empty">Выберите карточку слева или создайте новую</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
