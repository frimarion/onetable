import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../api';
import { MarketingCampaigns } from './MarketingCampaigns';

type Partner = {
  id:string; name:string; category:string; active:boolean; contact:string; terms:string;
  cost_rub:number; total_cost:number; revenue:number; guests:number; campaigns:number;
  cac:number|null; roi:number|null;
};
type Report = {categories:string[];items:Partner[]};
const money=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:2});
const percent=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});

export function PartnershipTab(){
  const [report,setReport]=useState<Report|null>(null);
  const [selected,setSelected]=useState('');
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    request<Report>('/api/biggame/partners',{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setReport(data);
    }).catch(e=>{if(!controller.signal.aborted)setError(String(e));});
    return ()=>controller.abort();
  },[revision]);
  const partner=report?.items.find(row=>row.id===selected);
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try {
      const saved=await request<{id:string}>('/api/biggame/partners',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:partner?.id,name:form.get('name'),category:form.get('category'),contact:form.get('contact'),
          terms:form.get('terms'),cost:Number(form.get('cost')),active:form.has('active')})});
      setSelected(saved.id);setEditing(false);refresh(v=>v+1);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const categories=report?.categories || [];
  return <div className="crm-stack"><section className="panel crm-panel">
    <div className="panel-head"><h3>Партнёры клуба</h3><button className="button primary" disabled={busy} onClick={()=>{setError('');setSelected('');setEditing(true);}}>Добавить партнёра</button></div>
    <div className="crm-panel-body">
    {error && <p className="alert" role="alert">{error}</p>}
    {!report && !error && <p>Загрузка партнёров…</p>}
    {report && <>{report.items.length > 0 && <div className="admin-form bg-partner-select"><label>Карточка партнёра <select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setEditing(false);setError('');}}>
      <option value="">Выберите партнёра</option>{report.items.map(p=><option key={p.id} value={p.id}>{p.name}{p.active?'':' · архив'}</option>)}</select></label></div>}
    {!report.items.length && !editing && <p className="empty">Партнёров пока нет</p>}
    {editing ? <form key={selected} onSubmit={save} className="admin-form bg-partner-form">
      <label>Название <input name="name" required maxLength={120} defaultValue={partner?.name}/></label>
      <label>Категория <select name="category" defaultValue={partner?.category}>{Array.from(new Set([...categories,...(partner?[partner.category]:[])])).map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Контакт <input name="contact" maxLength={200} defaultValue={partner?.contact}/></label>
      <label>Условия сотрудничества <textarea name="terms" maxLength={2000} defaultValue={partner?.terms}/></label>
      <label>Общие затраты вне кампаний, ₽ <input name="cost" type="number" step="1" min="0" max="2147483647" required defaultValue={partner?.cost_rub ?? 0}/></label>
      <label className="bg-checkbox"><input name="active" type="checkbox" defaultChecked={partner?.active ?? true}/> Активный партнёр</label>
      <div className="actions"><button className="button primary" disabled={busy}>Сохранить карточку</button> <button className="button" type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button></div>
    </form> : partner && <><div className="bg-detail-heading"><h4>{partner.name}</h4><button className="button compact" onClick={()=>setEditing(true)}>Редактировать</button></div>
      <p>{[partner.category,partner.contact].filter(Boolean).join(' · ')}</p>{partner.terms && <p>{partner.terms}</p>}
      <div className="crm-metrics-grid">{Object.entries({
        'Кампании':partner.campaigns,'Привлечённые гости':partner.guests,'Выручка после возвратов':money.format(partner.revenue),
        'Затраты всего':money.format(partner.total_cost),'CAC':partner.cac===null?'—':money.format(partner.cac),
        'ROI по выручке':partner.roi===null?'—':percent.format(partner.roi)+' %'
      }).map(([label,value])=><div className="crm-metric-cell" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <p className="muted">За всё время. CAC — затраты на одного гостя, зарегистрированного по ссылке партнёра. ROI — выручка этих гостей за вычетом затрат на партнёрство, делённая на затраты.</p></>}
    </>}</div></section>
    {partner && !editing && <MarketingCampaigns key={partner.id} partnerId={partner.id} active={partner.active} onChange={()=>refresh(v=>v+1)}/>}
  </div>;
}
