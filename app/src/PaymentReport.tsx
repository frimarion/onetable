import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { Tournament } from '../shared/model';
import { matchesQuery } from '../shared/search';
import { SearchBox, startLabel, State } from './widgets';

export type ExportPayments = (tournaments: readonly Tournament[]) => Promise<void>;

function ReportDialog({ tournaments, initialId, exportPayments, close }: {
  tournaments: readonly Tournament[]; initialId?: string; exportPayments: ExportPayments; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(() => new Set(initialId ? [initialId] : []));
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const chosen = tournaments.filter(item => selected.has(item.id));
  const visible = tournaments.filter(item => matchesQuery(query, [item.name, startLabel(item.startsAt)]))
    .sort((a, b) => Number(b.id === initialId) - Number(a.id === initialId) ||
      (b.startsAt ?? '').localeCompare(a.startsAt ?? ''));

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function download() {
    setExporting(true);
    setError('');
    try {
      await exportPayments(chosen);
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось скачать отчёт');
      setExporting(false);
    }
  }

  return <dialog className="payment-report-dialog" ref={dialog} aria-labelledby="payment-report-title"
    onCancel={event => { event.preventDefault(); if (!exporting) close(); }}>
    <div className="dialog-head">
      <h2 id="payment-report-title">Отчёт Excel по оплатам</h2>
      <button type="button" className="button icon" aria-label="Закрыть" disabled={exporting} onClick={close}><X size={18} /></button>
    </div>
    <SearchBox value={query} onChange={setQuery} placeholder="Название или дата турнира" />
    <div className="payment-report-options" role="group" aria-label="Турниры для отчёта">
      {visible.map(item => <label key={item.id} className="payment-report-option">
        <input type="checkbox" checked={selected.has(item.id)} disabled={exporting} onChange={event => {
          const next = new Set(selected);
          if (event.target.checked) next.add(item.id);
          else next.delete(item.id);
          setSelected(next);
        }} />
        <span><strong>{item.name}</strong><small>{startLabel(item.startsAt)}</small></span>
        <State tournament={item} />
      </label>)}
      {!visible.length && <p className="empty">Турниры не найдены</p>}
    </div>
    {error && <p className="alert" role="alert">{error}</p>}
    <div className="payment-report-footer">
      <span className="muted" role="status">Выбрано: {chosen.length}</span>
      <button type="button" className="button primary" disabled={!chosen.length || exporting} onClick={() => void download()}>
        <Download size={16} /> {exporting ? 'Готовим отчёт…' : 'Скачать Excel'}
      </button>
    </div>
  </dialog>;
}

export function PaymentReportButton({ tournaments, initialId, exportPayments, disabled }: {
  tournaments: readonly Tournament[]; initialId?: string; exportPayments: ExportPayments; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="button" aria-haspopup="dialog" disabled={disabled || !tournaments.length} onClick={() => setOpen(true)}>
      <Download size={16} /> Отчёт Excel
    </button>
    {open && <ReportDialog tournaments={tournaments} initialId={initialId} exportPayments={exportPayments} close={() => setOpen(false)} />}
  </>;
}
