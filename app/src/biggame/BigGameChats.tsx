import { useEffect, useState } from 'react';
import { request } from '../api';

type Chat = { player_id: string; nickname: string; channel: string; dialog_status: string; assignee: string; body: string };
type Thread = { messages: { id: string; author: string; body: string; delivery_state: string | null }[]; notes: { id: string; body: string }[]; guest: { nickname: string; season_pts: number; membership_id: string } };
const deliveryLabels: Record<string,string> = {
  pending:'Ожидает подтверждения', sent:'Принято Telegram', failed:'Ошибка отправки', unknown:'Доставка не подтверждена'
};
const channels: Record<string,string> = { app_concierge: 'Приложение', telegram: 'Telegram', instagram: 'Instagram' };

export function BigGameChats() {
  const [rows, setRows] = useState<Chat[]>([]);
  const [chat, select] = useState<Chat | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [filter, setFilter] = useState('');
  const [revision, refresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const list = await request<{items: Chat[]}>('/api/biggame/chats', {signal: controller.signal});
        setRows(list.items);
        if (chat) setThread(await request<Thread>('/api/biggame/chats/thread?' + new URLSearchParams({playerId: chat.player_id, channel: chat.channel}), {signal: controller.signal}));
      } catch (e) { if (!controller.signal.aborted) setError(String(e)); }
    }
    void load();
    const timer = setInterval(load, 8000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [chat, revision]);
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
        {rows.filter(r=>!filter || filter===r.channel).map(r=><p key={r.player_id+r.channel}><button className="bg-dialog" aria-pressed={r.channel===chat?.channel && r.player_id===chat.player_id} disabled={busy} onClick={()=>{setThread(null);select(r);}}><strong>{r.nickname}</strong><small>{channels[r.channel]} · {r.dialog_status}</small></button></p>)}
        {!rows.some(r=>!filter || filter===r.channel) && <p className="empty">Диалогов пока нет</p>}</div></section>
      {chat && !thread && !error && <p role="status">Загружаем переписку…</p>}
      {chat && thread && <><section className="panel crm-panel"><div className="panel-head"><h3>Переписка</h3></div><div className="crm-panel-body">{thread.messages.map(m=><p key={m.id}><strong>{m.author}</strong><br/>{m.body}{m.delivery_state && <small> · {deliveryLabels[m.delivery_state]}</small>}</p>)}
      {(chat.channel==='app_concierge' || chat.channel==='telegram') && <form className="admin-form" onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await save('reply',String(new FormData(f).get('value')))) f.reset();}}>
      <textarea placeholder="Ответ гостю" name="value" aria-label="Ответ гостю" required maxLength={2000}/><button className="button primary" disabled={busy}>Ответить</button></form>}</div></section>
      <aside className="panel crm-panel"><div className="panel-head"><h3>{thread.guest.nickname}</h3></div><div className="crm-panel-body"><p>{thread.guest.membership_id} · {thread.guest.season_pts} баллов</p>
      <p>Ответственный · {rows.find(r=>r.player_id===chat.player_id && r.channel===chat.channel)?.assignee}</p>
      {(['assignee','status','note'] as const).map(action=><form className="admin-form" key={action} onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;if(await save(action,String(new FormData(f).get('value')))) f.reset();}}>
      {action==='status'?<select aria-label="Статус" name="value">{['Новый','В работе','Закрыт'].map(s=><option key={s}>{s}</option>)}</select>:<input placeholder={action==='note'?'Внутренняя заметка':'Ответственный'} required name="value" aria-label={action==='note'?'Внутренняя заметка':'Ответственный'}/>}
      <button className="button" disabled={busy}>{action==='note'?'Добавить заметку':action==='status'?'Изменить статус':'Назначить'}</button></form>)}
      {thread.notes.map(n=><p key={n.id}>{n.body}</p>)}</div></aside></>}</div></section>;
}
