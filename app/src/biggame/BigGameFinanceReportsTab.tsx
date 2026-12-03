import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, ChevronRight, Download, Plus, RotateCcw, Search } from 'lucide-react';
import { request } from '../api';
import { matchesQuery } from '../../shared/search';
import { Person, SearchBox, format, money } from '../widgets';
import { downloadBigGameWorkbook } from './useBigGameOverview';

export type RetentionGuestRow = {
  playerId: string;
  nickname: string;
  name: string;
  source: string;
  membershipId: string;
  telegramConsent: boolean;
  firstVisitMsk: string;
  lastVisitMsk: string;
  visitsInPeriod: number;
  totalVisitsUpToEnd: number;
  daysSinceLastVisit: number;
  isFirstInPeriod: boolean;
  returned7d: boolean;
  returned14d: boolean;
  returned30d: boolean;
  isInactive30d: boolean;
};

export type RetentionReport = {
  startDateMsk: string;
  endDateMsk: string;
  totalVisitsInPeriod: number;
  uniqueGuestsInPeriod: number;
  firstTimeGuestsInPeriod: number;
  oneVisitCount: number;
  twoPlusVisitsCount: number;
  returnedIn7Days: number;
  returnedIn14Days: number;
  returnedIn30Days: number;
  returnedIn7DaysPct: number;
  returnedIn14DaysPct: number;
  returnedIn30DaysPct: number;
  inactiveCount: number;
  avgVisitsPerGuest: number;
  guestRows?: RetentionGuestRow[];
};

type FinanceSummary = {
  grossPurchases: number;
  confirmedRefunds: number;
  revenue: number;
  eligibleChecksCount: number;
  avgCheck: number;
  byCategory?: Record<string, number>;
  byMethod?: Record<string, number>;
};

type PurchaseRow = {
  id: string;
  parentPurchaseId: string | null;
  playerId: string;
  guestName: string;
  nickname: string;
  kind: 'purchase' | 'refund';
  category: string;
  title: string;
  amount: number;
  refundedAmount: number;
  status: string;
  method: string;
  receiptNo: string;
  confirmedDateMsk: string;
  createdAt: number;
};

type GuestOption = {
  id: string;
  name: string;
  nickname: string;
  barDeposit: number;
};

const CATEGORIES = ['Бар', 'Кухня', 'Кальян', 'Дополнительные услуги', 'Услуги участия'] as const;
const METHODS: { id: string; label: string }[] = [
  { id: 'card', label: 'Карта' },
  { id: 'cash', label: 'Наличные' },
  { id: 'transfer', label: 'Перевод / СБП' },
  { id: 'deposit', label: 'С депозита бара' },
];

function todayMskIso(): string {
  const shifted = new Date(Date.now() + 3 * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}

function monthStartMskIso(): string {
  const t = todayMskIso();
  return `${t.slice(0, 8)}01`;
}

type RetentionGuestFilter = 'all' | 'one' | 'two_plus' | 'ret7' | 'ret14' | 'ret30' | 'inactive30';

export function BigGameRetentionPanel({
  knownPlayerIds,
  onSelectGuest,
}: {
  knownPlayerIds?: Set<string>;
  onSelectGuest?: (playerId: string) => void;
} = {}) {
  const [draftFromMsk, setDraftFromMsk] = useState(monthStartMskIso);
  const [draftToMsk, setDraftToMsk] = useState(todayMskIso);
  const [fromMsk, setFromMsk] = useState(monthStartMskIso);
  const [toMsk, setToMsk] = useState(todayMskIso);
  const [searchTick, setSearchTick] = useState(0);
  const [retention, setRetention] = useState<RetentionReport | null>(null);
  const [guestRows, setGuestRows] = useState<RetentionGuestRow[]>([]);
  const [guestFilter, setGuestFilter] = useState<RetentionGuestFilter>('all');
  const [guestQuery, setGuestQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const loadRetention = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const qs = `?from=${encodeURIComponent(fromMsk)}&to=${encodeURIComponent(toMsk)}`;
        try {
          const res = await request<{
            fromMsk?: string;
            toMsk?: string;
            retention?: RetentionReport & { guestRows?: RetentionGuestRow[] };
          }>(`/api/biggame/reports/retention${qs}`, { signal });
          if (!signal?.aborted && res.retention) {
            setRetention({
              ...res.retention,
              startDateMsk: res.retention.startDateMsk || res.fromMsk || fromMsk,
              endDateMsk: res.retention.endDateMsk || res.toMsk || toMsk,
            });
            setGuestRows(Array.isArray(res.retention.guestRows) ? res.retention.guestRows : []);
            return;
          }
        } catch {
          if (signal?.aborted) return;
        }
        const fallback = await request<{ report: RetentionReport }>(`/api/biggame/analytics/retention${qs}`, { signal });
        if (!signal?.aborted) {
          setRetention(fallback.report);
          setGuestRows(Array.isArray(fallback.report.guestRows) ? fallback.report.guestRows : []);
        }
      } catch (reason) {
        if (!signal?.aborted) {
          setError(reason instanceof Error ? reason.message : 'Не удалось загрузить когорты удержания');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [fromMsk, toMsk, searchTick],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadRetention(controller.signal);
    return () => controller.abort();
  }, [loadRetention]);

  function handleApplyPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextFrom = draftFromMsk || monthStartMskIso();
    const nextTo = draftToMsk || todayMskIso();
    setFromMsk(nextFrom);
    setToMsk(nextTo);
    setSearchTick(t => t + 1);
  }

  const filteredGuestRows = useMemo(() => {
    const q = guestQuery.trim();
    return guestRows.filter(row => {
      if (guestFilter === 'all' && row.visitsInPeriod <= 0) return false;
      if (guestFilter === 'one' && row.visitsInPeriod !== 1) return false;
      if (guestFilter === 'two_plus' && row.visitsInPeriod < 2) return false;
      if (guestFilter === 'ret7' && !row.returned7d) return false;
      if (guestFilter === 'ret14' && !row.returned14d) return false;
      if (guestFilter === 'ret30' && !row.returned30d) return false;
      if (guestFilter === 'inactive30' && !row.isInactive30d) return false;
      if (q && !matchesQuery(q, [row.nickname, row.name, row.source, row.membershipId])) return false;
      return true;
    });
  }, [guestRows, guestFilter, guestQuery]);

  async function handleExport() {
    setDownloading(true);
    setError('');
    try {
      await downloadBigGameWorkbook(
        `/api/biggame/reports/retention.xlsx?from=${encodeURIComponent(fromMsk)}&to=${encodeURIComponent(toMsk)}`,
        `BIGGAME_Удержание_${fromMsk}_${toMsk}.xlsx`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Ошибка выгрузки Excel');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="crm-stack">
      {error && <p className="alert" role="alert">{error}</p>}

      <form className="crm-filter-bar" onSubmit={handleApplyPeriod}>
        <div className="crm-date-range">
          <Calendar size={15} className="muted" />
          <input
            type="date"
            aria-label="Начало периода МСК"
            value={draftFromMsk}
            onChange={event => setDraftFromMsk(event.target.value)}
          />
          <span className="muted">—</span>
          <input
            type="date"
            aria-label="Конец периода МСК"
            value={draftToMsk}
            onChange={event => setDraftToMsk(event.target.value)}
          />
          <button type="submit" className="button primary compact" disabled={loading}>
            <Search size={15} /> {loading ? 'Ищем…' : 'Показать'}
          </button>
        </div>

        <button type="button" className="button" disabled={downloading || loading} onClick={() => void handleExport()}>
          <Download size={15} /> {downloading ? 'Готовим…' : 'Удержание 7/14/30 (.xlsx)'}
        </button>
      </form>

      {loading && !retention && <p className="empty">Рассчитываем когорты возвращаемости…</p>}

      {retention && (
        <>
          <section className="panel crm-metrics-grid" aria-label="Метрики удержания 7, 14 и 30 дней">
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'all' ? ' active' : ''}`}
              onClick={() => setGuestFilter('all')}
            >
              <span>Уникальных гостей</span>
              <strong>{format.format(retention.uniqueGuestsInPeriod)}</strong>
              <small className="muted">визитов: {retention.totalVisitsInPeriod} · ср. {retention.avgVisitsPerGuest}</small>
            </button>
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'one' || guestFilter === 'two_plus' ? ' active' : ''}`}
              onClick={() => setGuestFilter(guestFilter === 'one' ? 'two_plus' : 'one')}
            >
              <span>1 визит / 2+ визита</span>
              <strong>
                {retention.oneVisitCount} <span className="crm-kpi-sep">/</span> {retention.twoPlusVisitsCount}
              </strong>
              <small className="muted">новых гостей в периоде: {retention.firstTimeGuestsInPeriod}</small>
            </button>
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'ret7' ? ' active' : ''}`}
              onClick={() => setGuestFilter(guestFilter === 'ret7' ? 'all' : 'ret7')}
            >
              <span>Возврат за 7 дней</span>
              <strong>{retention.returnedIn7Days}</strong>
              <small className="muted">{retention.returnedIn7DaysPct}% от новичков периода</small>
            </button>
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'ret14' ? ' active' : ''}`}
              onClick={() => setGuestFilter(guestFilter === 'ret14' ? 'all' : 'ret14')}
            >
              <span>Возврат за 14 дней</span>
              <strong className="accent">{retention.returnedIn14Days}</strong>
              <small className="muted">{retention.returnedIn14DaysPct}% от новичков периода</small>
            </button>
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'ret30' ? ' active' : ''}`}
              onClick={() => setGuestFilter(guestFilter === 'ret30' ? 'all' : 'ret30')}
            >
              <span>Возврат за 30 дней</span>
              <strong>{retention.returnedIn30Days}</strong>
              <small className="muted">{retention.returnedIn30DaysPct}% от новичков периода</small>
            </button>
            <button
              type="button"
              className={`crm-metric-cell bg-metric-card${guestFilter === 'inactive30' ? ' active' : ''}`}
              onClick={() => setGuestFilter(guestFilter === 'inactive30' ? 'all' : 'inactive30')}
            >
              <span>Неактивные 30+ дней</span>
              <strong className="owing">{retention.inactiveCount}</strong>
              <small className="muted">спящий сегмент на {retention.endDateMsk}</small>
            </button>
          </section>

          <section className="panel crm-panel" aria-label="Гости за выбранный период">
            <div className="panel-head">
              <div>
                <h2>
                  Гости за период {retention.startDateMsk} — {retention.endDateMsk}
                </h2>
                <p className="muted crm-panel-sub">
                  Показано: {filteredGuestRows.length} · нажмите на любую карточку выше для фильтрации
                </p>
              </div>
              <div className="crm-segmented" role="group" aria-label="Фильтр визитов в периоде">
                <button
                  type="button"
                  className={`crm-seg-btn${guestFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setGuestFilter('all')}
                >
                  Все ({retention.uniqueGuestsInPeriod})
                </button>
                <button
                  type="button"
                  className={`crm-seg-btn${guestFilter === 'one' ? ' active' : ''}`}
                  onClick={() => setGuestFilter('one')}
                >
                  1 визит ({retention.oneVisitCount})
                </button>
                <button
                  type="button"
                  className={`crm-seg-btn${guestFilter === 'two_plus' ? ' active' : ''}`}
                  onClick={() => setGuestFilter('two_plus')}
                >
                  2+ ({retention.twoPlusVisitsCount})
                </button>
                <button
                  type="button"
                  className={`crm-seg-btn${guestFilter === 'inactive30' ? ' active' : ''}`}
                  onClick={() => setGuestFilter('inactive30')}
                >
                  Спящие 30+ ({retention.inactiveCount})
                </button>
              </div>
            </div>

            <div className="crm-panel-body">
              <SearchBox
                value={guestQuery}
                onChange={setGuestQuery}
                placeholder="Найти гостя в периоде: имя, ник, источник"
              />

              {filteredGuestRows.length > 0 ? (
                <div className="bg-ret-table">
                  <div className="bg-ret-row bg-ret-head">
                    <span>Гость</span>
                    <span>Источник</span>
                    <span className="num">В периоде / всего</span>
                    <span>Первый / последний визит</span>
                    <span>Статус</span>
                    <span />
                  </div>
                  {filteredGuestRows.map(row => {
                    const canOpen = Boolean(onSelectGuest && (!knownPlayerIds || knownPlayerIds.has(row.playerId)));
                    const badges: string[] = [];
                    if (row.isFirstInPeriod) badges.push('Новый');
                    if (row.returned7d) badges.push('7д');
                    else if (row.returned14d) badges.push('14д');
                    else if (row.returned30d) badges.push('30д');
                    if (row.isInactive30d) badges.push('30+ дн. не был');

                    const content = (
                      <>
                        <Person name={row.name || row.nickname || 'Гость'} nickname={row.nickname} />
                        <span className="muted">{row.source || '—'}</span>
                        <span className="num">
                          <strong>{row.visitsInPeriod}</strong>
                          <span className="muted"> / {row.totalVisitsUpToEnd}</span>
                        </span>
                        <span className="muted">
                          {row.firstVisitMsk || '—'} → {row.lastVisitMsk || '—'}
                        </span>
                        <span className="bg-ret-badges">
                          {badges.length > 0 ? (
                            badges.map(b => (
                              <span key={b} className="crm-deal-tag">
                                {b}
                              </span>
                            ))
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </span>
                        {canOpen ? <ChevronRight size={16} /> : <span />}
                      </>
                    );

                    return canOpen ? (
                      <button
                        key={row.playerId}
                        type="button"
                        className="bg-ret-row full-row"
                        onClick={() => onSelectGuest?.(row.playerId)}
                      >
                        {content}
                      </button>
                    ) : (
                      <div key={row.playerId} className="bg-ret-row">
                        {content}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="empty">
                  {guestRows.length === 0
                    ? 'За выбранный период гостей с визитами не найдено.'
                    : 'По выбранному фильтру гостей нет.'}
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function BigGameCashDesk({ onChanged }: { onChanged?: () => void }) {
  const [fromMsk, setFromMsk] = useState(monthStartMskIso);
  const [toMsk, setToMsk] = useState(todayMskIso);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [guests, setGuests] = useState<GuestOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Форма кассы / депозита с быстрым поиском гостя
  const [formMode, setFormMode] = useState<'purchase' | 'topup_deposit'>('purchase');
  const [guestSearch, setGuestSearch] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [category, setCategory] = useState<string>('Бар');
  const [method, setMethod] = useState<string>('card');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const qs = `?from=${encodeURIComponent(fromMsk)}&to=${encodeURIComponent(toMsk)}`;
        const finRes = await request<{ finance: FinanceSummary; items: PurchaseRow[]; guests: GuestOption[] }>(
          `/api/biggame/purchases${qs}`,
          { signal },
        );
        if (!signal?.aborted) {
          setFinance(finRes.finance);
          setPurchases(finRes.items || []);
          setGuests(finRes.guests || []);
          setPlayerId(prev => prev || finRes.guests?.[0]?.id || '');
        }
      } catch (reason) {
        if (!signal?.aborted) {
          setError(reason instanceof Error ? reason.message : 'Не удалось загрузить данные кассы');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [fromMsk, toMsk],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const filteredGuests = useMemo(() => {
    const q = guestSearch.trim();
    if (!q) return guests.slice(0, 40);
    return guests.filter(g => matchesQuery(q, [g.nickname, g.name, g.id])).slice(0, 40);
  }, [guests, guestSearch]);

  const selectedGuest = useMemo(
    () => guests.find(g => g.id === playerId) ?? filteredGuests[0] ?? null,
    [guests, playerId, filteredGuests],
  );

  async function handleSubmitOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetPlayerId = selectedGuest?.id || playerId;
    const numAmount = Number(amount);
    if (!targetPlayerId || !Number.isFinite(numAmount) || numAmount <= 0) return;

    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (formMode === 'topup_deposit') {
        const res = await request<{ barDeposit: number }>('/api/biggame/purchases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'topup_deposit', playerId: targetPlayerId, amount: numAmount }),
        });
        setNotice(`Депозит бара пополнен. Текущий остаток гостя: ${money(res.barDeposit)}`);
      } else {
        const res = await request<{ purchase: { receiptNo: string; amount: number } }>('/api/biggame/purchases', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'purchase',
            playerId: targetPlayerId,
            category,
            method,
            title: title.trim() || category,
            amount: numAmount,
          }),
        });
        setNotice(`Проведён чек ${res.purchase.receiptNo} на сумму ${money(res.purchase.amount)}`);
      }
      setTitle('');
      setAmount('');
      await loadData();
      onChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось провести операцию');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFullRefund(item: PurchaseRow) {
    const refundable = item.amount - item.refundedAmount;
    if (refundable <= 0) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await request('/api/biggame/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'refund',
          parentPurchaseId: item.id,
          amount: refundable,
          title: `Возврат: ${item.title}`,
        }),
      });
      setNotice(`Оформлен возврат ${money(refundable)} по чеку ${item.receiptNo || item.id}`);
      await loadData();
      onChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось оформить возврат');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="crm-stack">
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert" role="status">{notice}</p>}

      <div className="crm-filter-bar">
        <div className="crm-date-range">
          <Calendar size={15} className="muted" />
          <input
            type="date"
            aria-label="Начало периода МСК"
            value={fromMsk}
            onChange={event => setFromMsk(event.target.value)}
          />
          <span className="muted">—</span>
          <input
            type="date"
            aria-label="Конец периода МСК"
            value={toMsk}
            onChange={event => setToMsk(event.target.value)}
          />
        </div>
        <span className="muted">Учёт операций бара, кухни, кальяна, Lounge и депозитов</span>
      </div>

      {loading && !finance && <p className="empty">Загружаем операции кассы…</p>}

      {finance && (
        <>
          <section className="panel crm-metrics-grid" aria-label="Клубная выручка и средний чек по категориям">
            <div className="crm-metric-cell">
              <span>Чистая выручка</span>
              <strong className="accent">{money(finance.revenue)}</strong>
              <small className="muted">возвраты: {money(finance.confirmedRefunds)}</small>
            </div>
            <div className="crm-metric-cell">
              <span>Средний чек</span>
              <strong>{money(finance.avgCheck)}</strong>
              <small className="muted">подтв. чеков: {finance.eligibleChecksCount}</small>
            </div>
            <div className="crm-metric-cell">
              <span>Бар и Кухня</span>
              <strong>{money((finance.byCategory?.['Бар'] || 0) + (finance.byCategory?.['Кухня'] || 0))}</strong>
              <small className="muted">
                бар {money(finance.byCategory?.['Бар'] || 0)} · кухня {money(finance.byCategory?.['Кухня'] || 0)}
              </small>
            </div>
            <div className="crm-metric-cell">
              <span>Кальян и Lounge</span>
              <strong>
                {money((finance.byCategory?.['Кальян'] || 0) + (finance.byCategory?.['Дополнительные услуги'] || 0))}
              </strong>
              <small className="muted">кальян и доп. услуги клуба</small>
            </div>
            <div className="crm-metric-cell">
              <span>Услуги участия</span>
              <strong>{money(finance.byCategory?.['Услуги участия'] || 0)}</strong>
              <small className="muted">взносы в истории резидентов</small>
            </div>
            <div className="crm-metric-cell">
              <span>Списано с депозитов</span>
              <strong>{money(finance.byMethod?.deposit || 0)}</strong>
              <small className="muted">оплата с клубного депозита бара</small>
            </div>
          </section>

          <div className="crm-two-col">
            <section className="panel crm-panel" aria-label="Проведение чека или депозита гостя">
              <div className="panel-head">
                <h2>Новая операция</h2>
                <div className="crm-segmented">
                  <button
                    type="button"
                    className={formMode === 'purchase' ? 'crm-seg-btn active' : 'crm-seg-btn'}
                    onClick={() => setFormMode('purchase')}
                  >
                    Чек услуг
                  </button>
                  <button
                    type="button"
                    className={formMode === 'topup_deposit' ? 'crm-seg-btn active' : 'crm-seg-btn'}
                    onClick={() => setFormMode('topup_deposit')}
                  >
                    Депозит бара
                  </button>
                </div>
              </div>

              <form className="crm-panel-body admin-form" onSubmit={event => void handleSubmitOperation(event)}>
                <div className="bg-guest-picker">
                  <label>
                    Поиск гостя (никнейм, имя или ID)
                    <span className="search">
                      <Search size={15} />
                      <input
                        type="search"
                        value={guestSearch}
                        onChange={event => {
                          const val = event.target.value;
                          setGuestSearch(val);
                          const first = guests.find(g => matchesQuery(val, [g.nickname, g.name, g.id]));
                          if (first) setPlayerId(first.id);
                        }}
                        placeholder="Начните вводить @ник или имя…"
                      />
                    </span>
                  </label>

                  <label>
                    Выбранный резидент
                    <select
                      value={selectedGuest?.id || ''}
                      onChange={event => setPlayerId(event.target.value)}
                      required
                    >
                      {filteredGuests.length === 0 && <option value="">Гость не найден</option>}
                      {filteredGuests.map(g => (
                        <option key={g.id} value={g.id}>
                          @{g.nickname} ({g.name}){g.barDeposit > 0 ? ` · депозит ${money(g.barDeposit)}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {formMode === 'purchase' && (
                  <>
                    <div className="fields-grid">
                      <label>
                        Категория
                        <select value={category} onChange={event => setCategory(event.target.value)}>
                          {CATEGORIES.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Способ оплаты
                        <select value={method} onChange={event => setMethod(event.target.value)}>
                          {METHODS.map(m => (
                            <option key={m.id} value={m.id}>{m.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      Наименование в чеке
                      <input
                        type="text"
                        maxLength={140}
                        value={title}
                        onChange={event => setTitle(event.target.value)}
                        placeholder="Например: Авторский коктейль и сет закусок"
                      />
                    </label>
                  </>
                )}

                <label>
                  Сумма, ₽
                  <input
                    type="number"
                    min={1}
                    max={5000000}
                    required
                    value={amount}
                    onChange={event => setAmount(event.target.value)}
                    placeholder="2500"
                  />
                </label>

                <button
                  type="submit"
                  className="button primary wide"
                  disabled={submitting || loading || !selectedGuest}
                >
                  <Plus size={16} />{' '}
                  {submitting
                    ? 'Проводим…'
                    : formMode === 'topup_deposit'
                      ? 'Пополнить депозит бара'
                      : 'Провести чек (отобразится у гостя)'}
                </button>
              </form>
            </section>

            <section className="panel crm-panel" aria-label="Журнал чеков и возвратов">
              <div className="panel-head">
                <h2>Последние чеки и возвраты</h2>
                <span className="count">{purchases.length}</span>
              </div>

              <div className="crm-panel-body crm-stack">
                {purchases.length ? (
                  purchases.slice(0, 15).map(item => {
                    const canRefund =
                      item.kind === 'purchase' && item.status === 'confirmed' && item.amount > item.refundedAmount;
                    return (
                      <div key={item.id} className="crm-bar-row">
                        <div className="crm-bar-head">
                          <strong>
                            {item.kind === 'refund' ? 'Возврат: ' : ''}
                            {item.title} · @{item.nickname}
                          </strong>
                          <strong className={item.kind === 'refund' ? 'owing' : undefined}>
                            {item.kind === 'refund' ? '−' : ''}
                            {money(item.amount)}
                          </strong>
                        </div>
                        <small className="muted">
                          {item.category} · {item.receiptNo || item.id} · {item.confirmedDateMsk || 'pending'}
                          {item.refundedAmount > 0 ? ` · возвращено ${money(item.refundedAmount)}` : ''}
                        </small>
                        {canRefund && (
                          <div className="actions">
                            <button
                              type="button"
                              className="button compact"
                              disabled={submitting}
                              onClick={() => void handleFullRefund(item)}
                            >
                              <RotateCcw size={13} /> Оформить возврат
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <p className="empty">Операций покупок в базе пока нет</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
