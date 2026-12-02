import { useEffect, useRef, useState } from 'react';
import { request } from '../api';

type Person={id:string;nickname:string};
type Batch={id:string;title:string;segment_label:string;total:number;pending:number;sent:number};
type Desk={segments:Record<string,string>;recipients:Person[];history:Batch[];tournaments:{id:string;name:string}[]};
type Delivery={player_id:string;nickname:string;state:string};
const endpoint='/api/biggame/broadcasts';
const labels:Record<string,string>={pending:'В очереди',sent:'Принято Telegram',failed:'Ошибка Telegram',skipped:'Пропущено',unknown:'Отправка не подтверждена'};

export function BroadcastDesk({initialSegment='all'}:{initialSegment?:string}) {
  const [segment,choose]=useState(initialSegment);
  const [filter,setFilter]=useState('');
  const [data,setData]=useState<Desk|null>(null);
  const [excluded,setExcluded]=useState<Set<string>>(new Set());
  const [title,setTitle]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,refresh]=useState(0);
  const [batch,open]=useState('');
  const [details,setDetails]=useState<Delivery[]>([]);
  const lastRequest=useRef({key:'',id:''});
  useEffect(()=>{
    const ctrl=new AbortController();
    request<Desk>(endpoint+'?'+new URLSearchParams({segment,filter}),{signal:ctrl.signal})
      .then(x=>{if(!ctrl.signal.aborted)setData(x);}).catch(e=>{if(!ctrl.signal.aborted)setError(String(e));});
    return ()=>ctrl.abort();
  },[segment,filter,revision]);
  useEffect(()=>{
    if (!batch) return;
    const ctrl=new AbortController();
    request<{items:Delivery[]}>(endpoint+'?id='+encodeURIComponent(batch),{signal:ctrl.signal})
      .then(x=>{if(!ctrl.signal.aborted)setDetails(x.items);}).catch(e=>{if(!ctrl.signal.aborted)setError(String(e));});
    return ()=>ctrl.abort();
  },[batch,revision]);
  const hasPending=data?.history.some(b=>b.pending>0) ?? false;
  useEffect(()=>{
    if(!hasPending)return;
    const timer=setInterval(()=>refresh(n=>n+1),5000);
    return ()=>clearInterval(timer);
  },[hasPending]);
  const ids=(data?.recipients || []).filter(p=>!excluded.has(p.id)).map(p=>p.id);
  function changeAudience(next:string,value:string){setData(null);setExcluded(new Set());choose(next);setFilter(value);setNotice('');setError('');}
  async function send(){
    if(!ids.length || busy)return;
    setBusy(true);setError('');setNotice('');
    const payload={segment,filter,title,message,ids};
    const key=JSON.stringify(payload);
    if(lastRequest.current.key!==key)lastRequest.current={key,id:crypto.randomUUID()};
    try {
      const result=await request<{id:string;count:number}>(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...payload,requestId:lastRequest.current.id})});
      setTitle('');setMessage('');lastRequest.current={key:'',id:''};setDetails([]);open(result.id);
      setNotice('В очереди: '+result.count);refresh(n=>n+1);
    } catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const segments=data?.segments;
  const cached=useRef<Desk|null>(null);
  if(data)cached.current=data;
  const options=segments || cached.current?.segments || {};
  return (
    <div className="crm-two-col">
      <section className="panel crm-panel">
        <div className="panel-head">
          <h2>Новая рассылка в Telegram</h2>
          <span className="count">Получателей: {ids.length}</span>
        </div>
        <div className="crm-panel-body crm-stack">
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="inline-ok" role="status">{notice}</p>}
          <form className="admin-form" onSubmit={e => { e.preventDefault(); void send(); }}>
            <label>
              Аудитория
              <select disabled={busy} value={segment} onChange={e => changeAudience(e.target.value, '')}>
                {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {segment === 'tag' && (
              <label>
                Тег
                <input disabled={busy} value={filter} onChange={e => changeAudience(segment, e.target.value)} placeholder="Например: VIP" />
              </label>
            )}
            {segment === 'tournament' && (
              <label>
                Турнир
                <select disabled={busy} value={filter} onChange={e => changeAudience(segment, e.target.value)}>
                  <option value="">Выберите турнир</option>
                  {(data || cached.current)?.tournaments.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
            )}
            {data ? (
              <details className="bg-chat-profile bg-card-row">
                <summary>Получатели с согласием и Telegram · {ids.length} из {data.recipients.length}</summary>
                {data.recipients.length === 0 ? (
                  <p className="muted">Нет гостей с согласием на рассылки и привязанным Telegram.</p>
                ) : (
                  <div className="bg-recipients-list">
                    {data.recipients.map(p => (
                      <label key={p.id} className="bg-recipient-chip">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={!excluded.has(p.id)}
                          onChange={e => {
                            const next = new Set(excluded);
                            if (e.target.checked) next.delete(p.id);
                            else next.add(p.id);
                            setExcluded(next);
                          }}
                        />
                        <span>{p.nickname}</span>
                      </label>
                    ))}
                  </div>
                )}
              </details>
            ) : (
              <p className="muted" role="status">Загрузка аудитории…</p>
            )}
            <label>
              Название в CRM
              <input disabled={busy} value={title} required maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="Анонс пятничного турнира" />
            </label>
            <label>
              Сообщение гостю
              <textarea disabled={busy} value={message} required rows={4} maxLength={4096} onChange={e => setMessage(e.target.value)} placeholder="Текст сообщения в Telegram…" />
            </label>
            <div className="actions">
              <button className="button primary" disabled={busy || !ids.length || !message.trim() || !title.trim()}>
                Отправить в Telegram · {ids.length}
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="panel crm-panel">
        <div className="panel-head">
          <h2>История рассылок</h2>
          <button type="button" className="button compact" onClick={() => refresh(n => n + 1)}>Обновить</button>
        </div>
        <div className="crm-panel-body crm-stack">
          {!data?.history.length && <p className="empty">Рассылок пока нет.</p>}
          {data?.history.map(b => (
            <div key={b.id} className="bg-card-row">
              <div className="bg-detail-heading">
                <strong>{b.title}</strong>
                <button
                  className="button compact"
                  type="button"
                  aria-expanded={batch === b.id}
                  onClick={() => { setDetails([]); open(batch === b.id ? '' : b.id); }}
                >
                  {batch === b.id ? 'Скрыть статусы' : 'Статусы доставки'}
                </button>
              </div>
              <p className="muted">
                {b.segment_label} · Принято Telegram: <strong>{b.sent}</strong> из {b.total}
                {b.pending > 0 ? ` · В очереди: ${b.pending}` : ''}
              </p>
              {batch === b.id && (
                <ul className="bg-delivery-list">
                  {details.map(d => (
                    <li key={d.player_id}>
                      <span>{d.nickname}</span>
                      <span className="muted">{labels[d.state] || d.state}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

