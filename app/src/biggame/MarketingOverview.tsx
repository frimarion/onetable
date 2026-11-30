import { useEffect, useState } from 'react';
import { request } from '../api';

const labels = {
  registrations:'Регистрации',visits:'Визиты',visitors:'Уникальные гости',
  first_visits:'Первые визиты',repeat_visits:'Повторные визиты',returning_guests:'Вернувшиеся гости',
  bookings:'Записи на турнир',queued:'Записи в очередь',cancellations:'Отмены записи',
  zones:'Заявки на зоны',orders:'Заказы к столу',calls:'Вызовы официанта',
  feedback:'Оставленные отзывы',incoming:'Входящие сообщения',referrals:'Новые рефералы',
};
const groups = [
  { title: 'Гости и визиты', keys: ['registrations', 'visitors', 'visits', 'first_visits', 'repeat_visits', 'returning_guests'] },
  { title: 'Турниры', keys: ['bookings', 'queued', 'cancellations'] },
  { title: 'Сервис в зале', keys: ['zones', 'orders', 'calls'] },
  { title: 'Обратная связь и приглашения', keys: ['feedback', 'incoming', 'referrals'] },
] as const;
const dateLabel = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const funnelLabels:Record<string,string>={opens:'Открытие ссылки',registered:'Регистрация',booked:'Запись на турнир',first:'Первый визит',second:'Второй визит',third:'Третий визит'};
type Report = {
  funnel?:{key:string;count:number;loss:number|null;conversion:number|null}[];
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
    <div className="panel-head crm-filters"><h3>Показатели за период</h3>
      <select aria-label="Период отчёта" value={period} onChange={e=>setPeriod(e.target.value)}>
        <option value="today">Сегодня</option><option value="yesterday">Вчера</option>
        <option value="week">Последние 7 дней</option><option value="month">Последние 30 дней</option>
        <option value="custom">Свой период</option>
      </select></div>
    <div className="crm-panel-body">
    {custom && <div className="bg-date-fields admin-form"><label>С <input type="date" value={from} max={to || undefined} onChange={e=>setFrom(e.target.value)}/></label>
      <label> По <input type="date" value={to} min={from || undefined} onChange={e=>setTo(e.target.value)}/></label></div>}
    {error && <p className="alert" role="alert">{error}</p>}
    {invalid && <p>Выберите начало и конец периода.</p>}
    {!invalid && !report && !error && <p role="status">Загрузка показателей…</p>}
    {report && <><p className="muted">{dateLabel(report.from)}{report.to !== report.from && ' — ' + dateLabel(report.to)} · МСК</p>
      <div className="bg-report-groups">{groups.map(group =>
        <section key={group.title}><h4>{group.title}</h4><dl>
          {group.keys.map(key => <div key={key}><dt>{labels[key]}</dt>
            <dd>{report.metrics[key].toLocaleString('ru-RU')}</dd></div>)}
        </dl></section>
      )}</div>
      {report.funnel && <section className="bg-visit-sources"><h3>Воронка кампаний</h3>
        <p className="muted">Открытия за выбранный период. Последующие шаги учитывают уникальных гостей по сегодняшний день.</p>
        <div className="bg-table"><table><thead><tr><th>Шаг</th><th>Количество</th><th>От предыдущего</th><th>Потери</th></tr></thead>
          <tbody>{report.funnel.map(s=><tr key={s.key}><th scope="row">{funnelLabels[s.key]}</th><td>{s.count}</td>
          <td>{s.conversion===null?'—':s.conversion.toLocaleString('ru-RU')+'%'}</td><td>{s.loss??'—'}</td></tr>)}</tbody></table></div></section>}
      <section className="bg-visit-sources"><h3>Источники визитов</h3>
      {report.sources.length ? <div className="bg-table"><table><thead><tr><th>Источник</th><th>Первые визиты</th><th>Повторные визиты</th></tr></thead>
        <tbody>{report.sources.map(row=><tr key={row.source}><th scope="row">{row.source}</th><td>{row.first_visits}</td><td>{row.repeat_visits}</td></tr>)}</tbody></table></div>
        : <p className="muted">За период нет визитов.</p>}</section>
    </>}
    </div>
  </section>;
}
