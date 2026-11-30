import { useEffect, useState } from 'react';
import { request } from '../api';

const labels = {
  registrations:'Регистрации',visits:'Визиты',visitors:'Уникальные гости',
  first_visits:'Первые визиты',repeat_visits:'Повторные визиты',returning_guests:'Вернувшиеся гости',
  bookings:'Записи на турнир',queued:'Записи в очередь',cancellations:'Отмены записи',
  zones:'Заявки на зоны',orders:'Заказы к столу',calls:'Вызовы официанта',
  feedback:'Оставленные отзывы',incoming:'Входящие сообщения',referrals:'Новые рефералы',
};
type Report = {
  from:string; to:string; metrics:Record<keyof typeof labels,number>;
  sources:{source:string;first_visits:number;repeat_visits:number}[];
};
export function MarketingOverview() {
  const [period,setPeriod]=useState('today');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [report,setReport]=useState<Report | null>(null);
  const [error,setError]=useState('');
  const custom=period==='custom';
  const invalid=custom && (!from || !to || from>to);
  useEffect(()=>{
    const controller=new AbortController();
    setReport(null);
    setError('');
    if (!invalid) {
      const query=new URLSearchParams({period});
      if (period==='custom') { query.set('from',from); query.set('to',to); }
      request<Report>('/api/biggame/marketing/overview?'+query,{signal:controller.signal})
        .then(data=>{if (!controller.signal.aborted) setReport(data);})
        .catch(reason=>{if (!controller.signal.aborted) setError(String(reason));});
    }
    return ()=>controller.abort();
  },[period,from,to,invalid]);
  return <section className="panel crm-panel">
    <div className="panel-head"><h3>Показатели за период</h3>
      <select aria-label="Период отчёта" value={period} onChange={e=>setPeriod(e.target.value)}>
        <option value="today">Сегодня</option><option value="yesterday">Вчера</option>
        <option value="week">Последние 7 дней</option><option value="month">Последние 30 дней</option>
        <option value="custom">Свой период</option>
      </select></div>
    {custom && <div><label>С <input type="date" value={from} max={to || undefined} onChange={e=>setFrom(e.target.value)}/></label>
      <label> По <input type="date" value={to} min={from || undefined} onChange={e=>setTo(e.target.value)}/></label></div>}
    {error && <p role="alert">{error}</p>}
    {invalid && <p>Выберите начало и конец периода.</p>}
    {!invalid && !report && !error && <p role="status">Загрузка показателей…</p>}
    {report && <><p className="muted">{report.from} — {report.to} · МСК</p>
      <div className="crm-metrics-grid">{(Object.keys(labels) as (keyof typeof labels)[]).map(key=>
        <div className="crm-metric-cell" key={key}><span>{labels[key]}</span><strong>{report.metrics[key].toLocaleString('ru-RU')}</strong></div>)}</div>
      <h3>Источники визитов</h3>
      {report.sources.length ? <table><thead><tr><th>Источник</th><th>Первые визиты</th><th>Повторные визиты</th></tr></thead>
        <tbody>{report.sources.map(row=><tr key={row.source}><th scope="row">{row.source}</th><td>{row.first_visits}</td><td>{row.repeat_visits}</td></tr>)}</tbody></table>
        : <p className="muted">За период нет визитов.</p>}
    </>}
  </section>;
}
