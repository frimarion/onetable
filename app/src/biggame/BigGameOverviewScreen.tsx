import './biggame.css';
import { ArrowUpRight, RefreshCw, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import type { OfficeSectionId } from '../../shared/access';
import type { Club } from '../../shared/model';
import { Heading, format } from '../widgets';
import { MarketingOverview } from './MarketingOverview';
import type { useBigGameOverview } from './useBigGameOverview';

function PulseCell({
  title,
  canOpen,
  onOpen,
  children,
}: {
  title: string;
  canOpen: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  if (canOpen) {
    return (
      <button type="button" className="crm-metric-cell bg-metric-card" onClick={onOpen}>
        <span className="bg-metric-top">
          <span>{title}</span>
          <ArrowUpRight size={15} className="bg-metric-arrow" aria-hidden="true" />
        </span>
        {children}
      </button>
    );
  }
  return (
    <div className="crm-metric-cell">
      <span>{title}</span>
      {children}
    </div>
  );
}

export default function BigGameOverviewScreen({
  club,
  state,
  unreadChats,
  allowedSections,
  onNavigate,
}: {
  club: Club;
  state: ReturnType<typeof useBigGameOverview>;
  unreadChats: number;
  allowedSections: readonly OfficeSectionId[];
  onNavigate: (section: OfficeSectionId) => void;
}) {
  const { overview, loading, error, refresh } = state;
  const canOpen = (target: OfficeSectionId) => allowedSections.includes(target);
  const canMarketingReport = Boolean(overview?.actor.permissions.includes('marketing'));

  const hallPending = (overview?.metrics.pendingZoneBookings ?? 0) + (overview?.metrics.pendingTableOrders ?? 0);
  const actorHeading =
    overview && overview.actor.name && overview.actor.name !== overview.actor.roleLabel
      ? `${overview.actor.roleLabel} · ${overview.actor.name}`
      : overview?.actor.roleLabel;

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Сводка дня"
        subtitle={`${club.name} · Живой пульс зала, записи на турниры и показатели смены`}
        actions={
          <button type="button" className="button" disabled={loading} onClick={refresh}>
            <RefreshCw size={16} /> Обновить
          </button>
        }
      />

      {error && <p className="alert" role="alert">{error}</p>}
      {loading && !overview && <p className="empty">Подключаемся к сервису клуба BIG GAME…</p>}

      {overview && (
        <>
          <div className="panel crm-bot-banner">
            <div className="crm-bot-status">
              <ShieldCheck size={18} />
              <div>
                <strong>{actorHeading}</strong>
                <small className="muted">
                  Защита ПДн 152-ФЗ (AES-256-GCM) · Автосинхронизация с CRM: доставлено {overview.outbox.delivered}
                  {overview.outbox.pending > 0 ? `, в очереди ${overview.outbox.pending}` : ''}
                </small>
              </div>
            </div>
            <span className="bg-status">МСК {overview.todayMsk}</span>
          </div>

          <section className="panel crm-metrics-grid bg-pulse-grid" aria-label="Пульс зала BIG GAME сегодня">
            <PulseCell
              title="Резидентов в приложении"
              canOpen={canOpen('crm')}
              onOpen={() => onNavigate('crm')}
            >
              <strong>{format.format(overview.metrics.totalGuests)}</strong>
              <small className="muted">согласие на рассылки: {overview.metrics.marketingConsentedGuests}</small>
            </PulseCell>

            <PulseCell
              title="Визиты сегодня (МСК)"
              canOpen={canOpen('bg-hall')}
              onOpen={() => onNavigate('bg-hall')}
            >
              <strong className="accent">{format.format(overview.metrics.visitsTodayMsk)}</strong>
              <small className="muted">всего подтверждённых визитов: {overview.metrics.visitsTotal}</small>
            </PulseCell>

            <PulseCell
              title="Брони турниров"
              canOpen={canOpen('tournaments')}
              onOpen={() => onNavigate('tournaments')}
            >
              <strong>
                {overview.metrics.activeBookings}{' '}
                <span className="crm-kpi-sep">/</span> {overview.metrics.activeWaitlist}
              </strong>
              <small className="muted">основной список / лист ожидания</small>
            </PulseCell>

            <PulseCell
              title="Зал и Lounge"
              canOpen={canOpen('bg-hall')}
              onOpen={() => onNavigate('bg-hall')}
            >
              <strong className={hallPending > 0 ? 'owing' : undefined}>
                {overview.metrics.pendingTableOrders} <span className="crm-kpi-sep">/</span> {overview.metrics.pendingZoneBookings}
              </strong>
              <small className="muted">заказы к столу / заявки Lounge</small>
            </PulseCell>

            <PulseCell
              title="Чаты и отзывы"
              canOpen={canOpen('bg-chats')}
              onOpen={() => onNavigate('bg-chats')}
            >
              <strong className={unreadChats > 0 ? 'accent' : undefined}>
                {overview.metrics.openDialogs}
                {unreadChats > 0 ? ` (${unreadChats} нов.)` : ''}
              </strong>
              <small className="muted">
                ср. оценка визитов:{' '}
                {overview.metrics.avgFeedbackScore !== null ? `${overview.metrics.avgFeedbackScore} из 5` : 'пока нет'}
              </small>
            </PulseCell>

            <PulseCell
              title="Партнёры и рефералы"
              canOpen={canOpen('bg-marketing')}
              onOpen={() => onNavigate('bg-marketing')}
            >
              <strong>
                {overview.metrics.activePartners} <span className="crm-kpi-sep">·</span>{' '}
                {overview.metrics.referralsConfirmed}/{overview.metrics.referralsTotal}
              </strong>
              <small className="muted">активных партнёров · подтв. друзей</small>
            </PulseCell>
          </section>

          {canMarketingReport && <MarketingOverview />}
        </>
      )}
    </div>
  );
}
