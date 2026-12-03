import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, RefreshCw } from 'lucide-react';
import { request } from '../api';
import { Person } from '../widgets';

type FeedbackSummary = {
  totalCount: number;
  overall: number | null;
  atmosphere: number | null;
  staff: number | null;
  org: number | null;
  comfort: number | null;
};

type FeedbackItem = {
  visitId: string;
  playerId: string;
  guestName: string;
  nickname: string;
  membershipId: string;
  visitDateMsk: string;
  eventTitle: string;
  overall: number;
  atmosphere: number;
  staff: number;
  org: number;
  comfort: number;
  comment: string;
};

function scoreText(val: number | null): string {
  return val !== null ? `${val.toLocaleString('ru-RU')} из 5` : '—';
}

export function BigGameFeedbackTab({ onOpenChat }: { onOpenChat?: (playerId: string) => void } = {}) {
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [onlyLow, setOnlyLow] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadFeedback = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const res = await request<{ summary: FeedbackSummary; items: FeedbackItem[] }>('/api/biggame/feedback', {
        signal,
      });
      setSummary(res.summary);
      setItems(res.items || []);
    } catch (reason) {
      if (!signal?.aborted) {
        setError(reason instanceof Error ? reason.message : 'Не удалось загрузить отзывы гостей');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadFeedback(controller.signal);
    return () => controller.abort();
  }, [loadFeedback]);

  const lowCount = items.filter(fb => fb.overall <= 3).length;
  const visibleItems = onlyLow ? items.filter(fb => fb.overall <= 3) : items;

  return (
    <div className="crm-stack">
      {error && <p className="alert" role="alert">{error}</p>}

      {summary && (
        <section className="panel crm-metrics-grid" aria-label="Средние оценки обратной связи">
          <div className="crm-metric-cell">
            <span>Всего оценок</span>
            <strong>{summary.totalCount}</strong>
            <small className="muted">анкет после подтверждённых визитов</small>
          </div>
          <div className="crm-metric-cell">
            <span>Общее впечатление</span>
            <strong className="accent">{scoreText(summary.overall)}</strong>
            <small className="muted">итоговый балл визита</small>
          </div>
          <div className="crm-metric-cell">
            <span>Атмосфера</span>
            <strong>{scoreText(summary.atmosphere)}</strong>
            <small className="muted">интерьер и обстановка зала</small>
          </div>
          <div className="crm-metric-cell">
            <span>Работа персонала</span>
            <strong>{scoreText(summary.staff)}</strong>
            <small className="muted">консьерж, дилеры и официанты</small>
          </div>
          <div className="crm-metric-cell">
            <span>Организация игры</span>
            <strong>{scoreText(summary.org)}</strong>
            <small className="muted">тайминг и регламент турнира</small>
          </div>
          <div className="crm-metric-cell">
            <span>Комфорт</span>
            <strong>{scoreText(summary.comfort)}</strong>
            <small className="muted">столы, посадка, бар и Lounge</small>
          </div>
        </section>
      )}

      <section className="panel crm-panel" aria-label="Список отзывов гостей">
        <div className="panel-head">
          <h2>Отзывы после посещений</h2>
          <div className="actions">
            <div className="crm-segmented" role="group" aria-label="Фильтр оценок">
              <button
                type="button"
                className={!onlyLow ? 'crm-seg-btn active' : 'crm-seg-btn'}
                aria-pressed={!onlyLow}
                onClick={() => setOnlyLow(false)}
              >
                Все ({items.length})
              </button>
              <button
                type="button"
                className={onlyLow ? 'crm-seg-btn active' : 'crm-seg-btn'}
                aria-pressed={onlyLow}
                onClick={() => setOnlyLow(true)}
              >
                Требуют внимания ≤ 3 ({lowCount})
              </button>
            </div>
            <button type="button" className="button compact" disabled={loading} onClick={() => void loadFeedback()}>
              <RefreshCw size={14} /> Обновить
            </button>
          </div>
        </div>

        <div className="crm-panel-body crm-stack">
          {loading && !items.length ? (
            <p className="empty">Загружаем оценки гостей…</p>
          ) : visibleItems.length ? (
            visibleItems.map(fb => (
              <div key={fb.visitId} className="crm-bar-row">
                <div className="crm-bar-head">
                  <Person
                    name={fb.guestName}
                    nickname={fb.nickname}
                    detail={`${fb.eventTitle} · ${fb.visitDateMsk} МСК · Карта ${fb.membershipId.toUpperCase()}`}
                  />
                  <span
                    className={'bg-review-score' + (fb.overall <= 3 ? ' owing' : '')}
                    aria-label={`Оценка: ${fb.overall} из 5`}
                  >
                    {fb.overall}
                    <small> из 5</small>
                  </span>
                </div>
                <small className="muted">
                  Атмосфера: {fb.atmosphere}/5 · Персонал: {fb.staff}/5 · Организация: {fb.org}/5 · Комфорт: {fb.comfort}/5
                </small>
                {fb.comment && <p>{fb.comment}</p>}
                {onOpenChat && (
                  <div className="actions">
                    <button type="button" className="button compact" onClick={() => onOpenChat(fb.playerId)}>
                      <MessageSquare size={14} /> Открыть диалог с гостем
                    </button>
                  </div>
                )}
              </div>
            ))
          ) : (
            <p className="empty">
              {onlyLow ? 'Отзывов с оценкой 3 и ниже нет' : 'Гости ещё не оставляли оценок после посещений'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
