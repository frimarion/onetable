import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';

type Kind = 'web' | 'telegram' | 'bot';
type Campaign = {
  partner_id:string | null; cost_rub:number; code:string; name:string; source:string; opens:number; guests:number;
  links:Record<Kind,string | null>;
};
type CampaignList = {items:Campaign[]; sources:Record<string,string>};

export function MarketingCampaigns({partnerId,active=true,onChange}:{partnerId?:string;active?:boolean;onChange?:()=>void}={}) {
  const [list,setList]=useState<CampaignList | null>(null);
  const [name,setName]=useState('');
  const [source,setSource]=useState('instagram');
  const [code,setCode]=useState('');
  const [kind,setKind]=useState<Kind>('web');
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState('');
  const [qr,setQr]=useState({key:'',src:''});
  const items=list?.items.filter(c=>!partnerId || c.partner_id===partnerId) || [];
  const selected=items.find(c=>c.code===code);
  const url=selected?.links[kind];
  const key=code+':'+kind;
  useEffect(()=>{
    const controller=new AbortController();
    request<CampaignList>('/api/biggame/marketing/campaigns',{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted) setList(data);})
      .catch(e=>{if(!controller.signal.aborted) setError(String(e));});
    return ()=>controller.abort();
  },[revision]);
  useEffect(()=>{
    if(!url) return;
    const controller=new AbortController();
    request<{svg:string}>('/api/biggame/marketing/campaign-qr?'+new URLSearchParams({code,kind}),{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted) setQr({key,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.svg)});})
      .catch(e=>{if(!controller.signal.aborted) setError(String(e));});
    return ()=>controller.abort();
  },[url,code,kind,key]);
  async function create(e:FormEvent) {
    e.preventDefault();
    const form=new FormData(e.currentTarget as HTMLFormElement);
    setBusy(true); setError('');
    try {
      const result=await request<{code:string}>('/api/biggame/marketing/campaigns',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,source:partnerId?'partner':source,partnerId,cost:Number(form.get('cost') || 0)})
      });
      onChange?.();setName('');setKind('web');setCode(result.code);setRevision(v=>v+1);
    } catch(e) {setError(String(e));} finally {setBusy(false);}
  }
  async function copy(link:string) {
    try {await navigator.clipboard.writeText(link);setCopied(link);}
    catch {setError('Скопируйте ссылку из поля вручную.');}
  }
  return <section className="panel crm-panel"><div className="panel-head"><h3>Ссылки кампаний</h3>
    <button className="button compact" type="button" onClick={()=>{setError('');setRevision(v=>v+1);}}>Обновить</button></div>
    <div className="crm-panel-body">
    {error && <p className="alert" role="alert">{error}</p>}
    {!list && !error && <p role="status">Загружаем кампании…</p>}
    {list && <>{active && <form onSubmit={create} className="admin-form bg-campaign-form">
      <label>Название кампании <input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      {partnerId ? <label>Затраты кампании, ₽ <input name="cost" type="number" min="0" max="2147483647" step="1" defaultValue="0" required/></label> : <label>Источник <select value={source} onChange={e=>setSource(e.target.value)}>{Object.entries(list.sources).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
      <button className="button primary" disabled={busy || !name.trim()}>Создать кампанию</button></form>}
      {items.length>0 && <div className="bg-table"><table><thead><tr><th>Кампания</th><th>Источник</th><th>Открытия</th><th>Уникальные гости</th></tr></thead>
      <tbody>{items.map(c=><tr key={c.code}><th scope="row"><button className="bg-link" type="button" aria-pressed={code===c.code} onClick={()=>{setKind('web');setCode(c.code);}}>{c.name}</button></th>
        <td>{list.sources[c.source] || c.source}</td><td>{c.opens}</td><td>{c.guests}</td></tr>)}</tbody></table></div>}
      {selected && <section className="admin-form bg-campaign-details"><h4>{selected.name}</h4>
        {partnerId && <form className="admin-form" key={selected.code+':'+selected.cost_rub} onSubmit={async e=>{
          e.preventDefault();
          const cost=Number(new FormData(e.currentTarget).get('cost'));
          setBusy(true);setError('');
          try {
            await request('/api/biggame/partners/campaign-cost',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:selected.code,cost})});
            setRevision(v=>v+1);onChange?.();
          } catch(e){setError(String(e));} finally {setBusy(false);}
        }}><label>Фактические затраты кампании, ₽ <input name="cost" required type="number" min="0" max="2147483647" step="1" defaultValue={selected.cost_rub}/></label>
        <button className="button" disabled={busy}>Сохранить затраты</button></form>}
        <label>Куда ведёт ссылка <select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
          <option value="web">Веб-приложение</option><option value="telegram" disabled={!selected.links.telegram}>Telegram Mini App</option>
          <option value="bot" disabled={!selected.links.bot}>Чат с ботом (/start)</option>
        </select></label>
        {url && <><input aria-label="Ссылка кампании" value={url} readOnly onFocus={e=>e.target.select()}/>
          <button className="button" type="button" onClick={()=>void copy(url)}>{copied===url?'Скопировано':'Скопировать ссылку'}</button>
          {qr.key===key && <><img width={180} src={qr.src} alt={'QR-код кампании '+selected.name}/>
            <a href={qr.src} download={selected.code+'-'+kind+'.svg'}>Скачать QR-код SVG</a></>}
        </>}
      </section>}
    </>}
    </div>
  </section>;
}
