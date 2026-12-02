import { useEffect, useState } from 'react';
import { request } from '../api';

interface Referral {
  id:string; inviter:string; guest:string; referrer_id:string; invited_player_id:string|null;
  status:string; bonus_granted:boolean; review_state:string; review_note:string; review_version:number;
}
type Values = Record<string,string|number>;
type Kind = 'faq'|'menu'|'services'|'club';
interface Entry { id:string; kind:Kind; version:number; draft:Values|null; live:Values|null }
interface Catalog {items:Entry[]; fields:Record<Kind,Record<string,string>>; categories:{id:string;label:string}[]}
const sections:Record<Kind,string> = {faq:'FAQ',menu:'Меню',services:'Услуги',club:'Контакты клуба'};
const stages:Record<string,string> = {invited:'Приглашён',registered:'Зарегистрирован',visited:'Посетил клуб'};

function useDesk<T>(path:string) {
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [revision,reload]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    request<T>(path,{signal:c.signal}).then(result=>{if (!c.signal.aborted) setData(result);})
      .catch(e=>{if (!c.signal.aborted) setError(String(e));});
    return ()=>c.abort();
  },[path,revision]);
  async function save(payload:object,success:string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      setData(await request<T>(path)); setNotice(success);
    } catch(e){setError(String(e));} finally{setBusy(false);}
  }
  const feedback = (
    <>
      {error && (
        <div className="alert bg-detail-heading" role="alert">
          <span>{error}</span>
          <button type="button" className="button compact" onClick={() => { setError(''); reload(n => n + 1); }}>
            Обновить список
          </button>
        </div>
      )}
      {notice && <p className="inline-ok" role="status">{notice}</p>}
      {!data && !error && <p className="muted" role="status">Загрузка…</p>}
    </>
  );
  return {data,busy,feedback,save};
}

export function ReferralDesk() {
  const {data,busy,feedback,save}=useDesk<{items:Referral[]}>('/api/biggame/referrals');
  const [query,setQuery]=useState('');
  const [onlyHeld,setOnlyHeld]=useState(false);
  const rows=(data?.items || []).filter(r=>(!onlyHeld || r.review_state==='held') &&
    [r.inviter,r.guest,r.referrer_id,r.invited_player_id].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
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
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Никнейм или ID" />
          </label>
          <label className="bg-checkbox">
            <input type="checkbox" checked={onlyHeld} onChange={e => setOnlyHeld(e.target.checked)} />
            Только на проверке
          </label>
        </div>
        {data && !rows.length && <p className="empty">Приглашений не найдено</p>}
        {rows.map(r => (
          <details key={r.id} className="bg-chat-profile bg-card-row">
            <summary>
              {r.inviter} → {r.guest} · {r.review_state === 'held' ? 'На проверке' : r.review_state === 'rejected' ? 'Отклонено' : stages[r.status]}
            </summary>
            <div className="crm-stack" style={{ marginTop: 12 }}>
              <p className="muted">
                Этап: <strong>{stages[r.status] || r.status}</strong> · {r.bonus_granted ? 'Начислено 1 500 ₽ на бар' : 'Бонус не начислен'}
              </p>
              {r.review_note && <p className="muted">Последнее решение: {r.review_note}</p>}
              <form
                key={r.review_version}
                className="admin-form"
                onSubmit={e => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value;
                  if (action) void save({ id: r.id, version: r.review_version, action, note: new FormData(form).get('note') }, 'Решение сохранено');
                }}
              >
                <label>
                  Причина решения
                  <input name="note" required maxLength={500} placeholder="Комментарий проверки для журнала" />
                </label>
                <div className="actions">
                  {r.review_state === 'held' ? (
                    <>
                      <button disabled={busy} value="release" className="button primary compact">Подтвердить приглашение</button>
                      {!r.bonus_granted && <button disabled={busy} value="reject" className="button compact">Отклонить бонус</button>}
                    </>
                  ) : (
                    <button disabled={busy} value="hold" className="button compact">Взять на проверку</button>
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

function title(entry:Entry) {const v=entry.draft || entry.live; return String(v?.title || v?.q || v?.address || 'Новая карточка');}

function Editor({entry,fields,categories,busy,save}:{entry:Entry;fields:Record<string,string>;categories:Catalog['categories'];busy:boolean;save:(p:object,s:string)=>Promise<void>}) {
  const initial=entry.draft || entry.live || Object.fromEntries(Object.keys(fields).map(k=>[k,k==='category' && entry.kind==='menu'?'main':k==='price' && entry.kind==='menu'?0:'']));
  const [values,set]=useState<Values>(initial);
  const [preview,show]=useState(false);
  const dirty=JSON.stringify(initial)!==JSON.stringify(values);
  function act(action:string,notice:string){void save({id:entry.id,kind:entry.kind,version:entry.version,action,value:values},notice);}
  return (
    <form className="admin-form" onSubmit={e => { e.preventDefault(); act('save', 'Черновик сохранён'); }}>
      <div className="bg-detail-heading">
        <span className="bg-status">
          {entry.live ? 'Опубликовано' : 'Снято с публикации'}
          {entry.draft ? ' · Есть черновик' : ''}
        </span>
        <button type="button" className="button compact" aria-expanded={preview} onClick={() => show(!preview)}>
          {preview ? 'Скрыть предпросмотр' : 'Предпросмотр'}
        </button>
      </div>
      {Object.entries(fields).map(([key, label]) => (
        <label key={key}>
          {label}
          {key === 'category' && entry.kind === 'menu' ? (
            <select value={values[key]} onChange={e => set({ ...values, [key]: e.target.value })}>
              {categories.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          ) : (
            <textarea
              rows={['a', 'desc', 'conditions', 'entrance'].includes(key) ? 3 : 1}
              value={values[key] ?? ''}
              maxLength={2000}
              required={!['photo', 'badge', 'note'].includes(key)}
              onChange={e => set({ ...values, [key]: key === 'price' && entry.kind === 'menu' && e.target.value !== '' ? Number(e.target.value) : e.target.value })}
            />
          )}
        </label>
      ))}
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
                {entry.kind === 'club' ? `${fields[k]} · ` : ''}
                {k === 'category' && entry.kind === 'menu' ? categories.find(c => c.id === v)?.label : v}
                {k === 'price' && entry.kind === 'menu' ? ' ₽' : ''}
              </p>
            ))}
        </article>
      )}
      <div className="actions">
        <button disabled={busy} className="button">Сохранить черновик</button>
        <button type="button" disabled={busy || !entry.draft || dirty} className="button primary" onClick={() => act('publish', 'Опубликовано в приложении')}>
          Опубликовать черновик
        </button>
        {entry.live && (
          <button type="button" disabled={busy || dirty} className="button" onClick={() => act('withdraw', 'Публикация снята')}>
            {entry.kind === 'club' ? 'Вернуть базовые контакты' : 'Снять с публикации'}
          </button>
        )}
      </div>
    </form>
  );
}

export function ContentDesk() {
  const {data,busy,feedback,save}=useDesk<Catalog>('/api/biggame/content');
  const [kind,selectKind]=useState<Kind>('faq');
  const [id,select]=useState('');
  const list=data?.items.filter(x=>x.kind===kind) || [];
  const selected=list.find(x=>x.id===id) || (id?{id,kind,version:0,draft:null,live:null}:list[0]);
  return (
    <section className="panel crm-panel">
      <div className="panel-head">
        <h2>Контент приложения</h2>
        {data && kind !== 'club' && (
          <button type="button" disabled={busy} className="button compact primary" onClick={() => select(crypto.randomUUID())}>
            Добавить карточку
          </button>
        )}
      </div>
      <div className="crm-panel-body crm-stack">
        {feedback}
        <div className="admin-form bg-partner-form">
          <label>
            Раздел
            <select disabled={busy} value={kind} onChange={e => { selectKind(e.target.value as Kind); select(''); }}>
              {Object.entries(sections).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {data && (
            <label>
              Карточка
              <select disabled={busy} value={selected?.id || ''} onChange={e => select(e.target.value)}>
                {list.map(v => <option key={v.id} value={v.id}>{title(v)}</option>)}
                {id && !list.some(x => x.id === id) && <option value={id}>Новая карточка</option>}
              </select>
            </label>
          )}
        </div>
        {data && selected && (
          <Editor key={kind + selected.id + ':' + selected.version} entry={selected} fields={data.fields[kind]} categories={data.categories} busy={busy} save={save} />
        )}
      </div>
    </section>
  );
}

