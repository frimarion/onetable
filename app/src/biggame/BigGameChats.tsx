import { useEffect, useRef, useState } from 'react';
import { request } from '../api';

type Chat = { player_id: string; nickname: string; channel: string; dialog_status: string; assignee: string; body: string; created_at: string | number; unread_count: number; fullName: string };
type Thread = { messages: { id: string; author: string; body: string; has_image?: boolean; delivery_state: string | null; direction: string; created_at: string | number; unread: boolean }[]; notes: { id: string; body: string }[]; guest: { nickname: string; season_pts: number; membership_id: string; id: string; fullName: string; phone: string; telegram: string; instagram: string; games: number; visits: number } };
const deliveryLabels: Record<string,string> = {
  pending:'Ожидает подтверждения', sent:'Принято Telegram', failed:'Ошибка отправки', unknown:'Доставка не подтверждена'
};
const channels: Record<string,string> = { app_concierge: 'Приложение', telegram: 'Telegram', instagram: 'Instagram' };

const clock = new Intl.DateTimeFormat('ru-RU', {
  timeZone:'Europe/Moscow', day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'
});
function MessageTime({value}:{value:string|number}) {
  const date = new Date(Number(value));
  if (!Number.isFinite(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{clock.format(date)} МСК</time>;
}

function ChatImage({playerId, id}:{playerId:string; id:string}) {
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function load() {
    controller.current = new AbortController();
    const {signal} = controller.current;
    setLoading(true);
    setError('');
    try {
      const file = await request<{type:string;data:string}>('/api/biggame/chats/image?' + new URLSearchParams({playerId,id}), {signal});
      if (!['image/jpeg','image/png'].includes(file.type)) throw new Error('Формат изображения не поддерживается');
      if (!signal.aborted) setImage('data:' + file.type + ';base64,' + file.data);
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : 'Ошибка загрузки');
    } finally { if (!signal.aborted) setLoading(false); }
  }
  return <div>{image ? <img src={image} alt="Изображение от гостя" style={{maxWidth:'100%',height:'auto'}}/> :
    <button type="button" className="button compact" disabled={loading} onClick={load}>{loading ? 'Загружаем…' : 'Открыть изображение'}</button>}
    {error && <p role="alert">{error}</p>}</div>;
}

export function BigGameChats() {
  const [rows, setRows] = useState<Chat[]>([]);
  const [chat, select] = useState<Chat | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [filter, setFilter] = useState('');
  const [revision, refresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const profile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const list = await request<{items: Chat[]}>('/api/biggame/chats', {signal: controller.signal});
        if (controller.signal.aborted) return;
        setRows(list.items);
        if (chat) {
          const next = await request<Thread>('/api/biggame/chats/thread?' + new URLSearchParams({playerId:chat.player_id,channel:chat.channel}), {signal:controller.signal});
          if (!controller.signal.aborted) setThread(next);
        }
      } catch (e) { if (!controller.signal.aborted) setError(String(e)); }
      finally { loading = false; }
    }
    void load();
    const timer = setInterval(load, 8000);
    return () => { clearInterval(timer); controller.abort(); };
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
        for (let i=0; i<ids.length; i+=200) {
          await request('/api/biggame/chats/thread', {method:'POST',signal:controller.signal,
            headers:{'Content-Type':'application/json'},body:JSON.stringify({
              playerId:chat!.player_id,channel:chat!.channel,action:'read',messageIds:ids.slice(i,i+200)
            })});
        }
        if (!controller.signal.aborted) refresh(n=>n+1);
      } catch (e) { if (!controller.signal.aborted) setError(String(e)); }
    }
    void markRead();
    document.addEventListener('visibilitychange',markRead);
    return () => { controller.abort(); document.removeEventListener('visibilitychange',markRead); };
  },[chat,thread]);
  function openProfile() {
    if (!profile.current) return;
    profile.current.open = true;
    profile.current.querySelector('summary')?.focus();
    profile.current.scrollIntoView({block:'nearest'});
  }
  async function save(action: string, value: string) {
    if (!chat || !value.trim()) return false;
    setBusy(true);
    try {
      await request('/api/biggame/chats/thread', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({playerId:chat.player_id,channel:chat.channel,action,value,requestId:crypto.randomUUID()})});
      setError(''); refresh(n => n + 1); return true;
    } catch (e) { setError(String(e)); return false; } finally { setBusy(false); }
  }
  return <section className="crm-stack">{error && <p className="alert" role="alert">{error}</p>}
    <div className={chat ? 'bg-chats has-thread' : 'bg-chats'}>
      <section className="panel crm-panel"><div className="panel-head crm-filters"><h2>Диалоги</h2><select aria-label="Канал" value={filter} onChange={e=>{setFilter(e.target.value);select(null);setThread(null);}}>
        <option value="">Все каналы</option>{Object.entries(channels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div><div className="crm-panel-body">
        {rows.filter(r=>!filter || filter===r.channel).map(r=><button key={r.player_id+r.channel}
          className="bg-dialog" data-unread={r.unread_count>0} aria-pressed={r.channel===chat?.channel && r.player_id===chat.player_id}
          disabled={busy} onClick={()=>{if(chat?.player_id!==r.player_id || chat.channel!==r.channel){setThread(null);select(r);}}}>
          <strong>{r.nickname}</strong>{r.fullName && r.fullName!==r.nickname && <span>{r.fullName}</span>}
          <small>{channels[r.channel]} · {r.dialog_status}</small><MessageTime value={r.created_at}/>
          {r.unread_count>0 && <b className="bg-unread-count">Непрочитано: {r.unread_count}</b>}
        </button>)}
        {!rows.some(r=>!filter || filter===r.channel) && <p className="empty">Диалогов пока нет</p>}</div></section>
      {chat && !thread && !error && <p role="status">Загружаем переписку…</p>}
      {chat && thread && <><section className="panel crm-panel"><div className="panel-head"><h3>{thread.guest.nickname}</h3>
        <button type="button" className="button compact" onClick={openProfile}>Карточка резидента</button></div>
        <div className="crm-panel-body">{thread.messages.map(m=><article key={m.id} className="bg-chat-message">
          <header><strong>{m.direction==='in' ? thread.guest.nickname : m.author}</strong><MessageTime value={m.created_at}/></header>
          <p>{m.body}</p>{m.has_image && <ChatImage playerId={thread.guest.id} id={String(m.id)}/>}{m.delivery_state && <small className="muted">{deliveryLabels[m.delivery_state]}</small>}
        </article>)}
      {(chat.channel==='app_concierge' || chat.channel==='telegram') && <form className="admin-form" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await save('reply',String(new FormData(f).get('value')))) f.reset();}}>
      <textarea placeholder={`Ответ для ${thread.guest.nickname}`} name="value" aria-label={`Ответ для ${thread.guest.nickname}`} required maxLength={2000}/><button className="button primary" disabled={busy}>Ответить</button></form>}</div></section>
      <aside className="panel crm-panel"><div className="panel-head"><h3>{thread.guest.nickname}</h3></div><div className="crm-panel-body"><p>{thread.guest.fullName}</p>
      <details ref={profile} key={thread.guest.id} className="bg-chat-profile"><summary>Профиль резидента</summary><dl>
        {Object.entries({'ID резидента':thread.guest.id,'Членство':thread.guest.membership_id,
          'Баллы сезона':thread.guest.season_pts,'Турниры':thread.guest.games,'Визиты':thread.guest.visits,
          'Телефон':thread.guest.phone,'Telegram':thread.guest.telegram,'Instagram':thread.guest.instagram})
          .filter(([,v])=>v!=='' && v!=null).map(([label,v])=><div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}
      </dl></details>
      <p>Ответственный · {rows.find(r=>r.player_id===chat.player_id && r.channel===chat.channel)?.assignee}</p>
      {(['assignee','status','note'] as const).map(action=><form className="admin-form" key={action} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await save(action,String(new FormData(f).get('value')))) f.reset();}}>
      {action==='status'?<select aria-label="Статус" name="value">{['Новый','В работе','Закрыт'].map(s=><option key={s}>{s}</option>)}</select>:<input placeholder={action==='note'?'Внутренняя заметка':'Ответственный'} required name="value" aria-label={action==='note'?'Внутренняя заметка':'Ответственный'}/>}
      <button className="button" disabled={busy}>{action==='note'?'Добавить заметку':action==='status'?'Изменить статус':'Назначить'}</button></form>)}
      {thread.notes.map(n=><p key={n.id}>{n.body}</p>)}</div></aside></>}</div></section>;
}
