import { useEffect, useState } from 'react';
import './biggame.css';
import type { Club } from '../../shared/model';
import { Heading } from '../widgets';
import { BroadcastDesk } from './BroadcastDesk';
import { MarketingCampaigns } from './MarketingCampaigns';
import { MarketingOverview } from './MarketingOverview';
import { PartnershipTab } from './PartnershipTab';
import { ReferralDesk } from './ProgramDesks';
import type { useBigGameOverview } from './useBigGameOverview';

export type MarketingSubTab = 'overview' | 'campaigns' | 'partners' | 'broadcasts' | 'referrals';

export default function BigGameMarketingScreen({
  club,
  state,
  initialTab,
  initialBroadcastSegment,
  onInitialConsumed,
}: {
  club: Club;
  state: ReturnType<typeof useBigGameOverview>;
  initialTab?: MarketingSubTab;
  initialBroadcastSegment?: string;
  onInitialConsumed?: () => void;
}) {
  const perms = state.overview?.actor.permissions ?? [];
  const availableTabs: { id: MarketingSubTab; label: string; badge?: number }[] = [
    ...(perms.includes('marketing')
      ? [
          { id: 'overview' as const, label: 'Источники и воронка' },
          { id: 'campaigns' as const, label: 'Кампании и QR' },
        ]
      : []),
    ...(perms.includes('partners')
      ? [{ id: 'partners' as const, label: 'Партнёрства', badge: state.overview?.metrics.activePartners || undefined }]
      : []),
    ...(perms.includes('broadcasts') ? [{ id: 'broadcasts' as const, label: 'Рассылки' }] : []),
    ...(perms.includes('referrals')
      ? [{ id: 'referrals' as const, label: 'Рефералы', badge: state.overview?.metrics.referralsTotal || undefined }]
      : []),
  ];

  const fallbackTab: MarketingSubTab = availableTabs[0]?.id ?? 'overview';
  const [tab, setTab] = useState<MarketingSubTab>(initialTab ?? fallbackTab);
  const [segment, setSegment] = useState<string | undefined>(initialBroadcastSegment);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      setSegment(initialBroadcastSegment);
      onInitialConsumed?.();
    }
  }, [initialTab, initialBroadcastSegment, onInitialConsumed]);

  const activeTab = availableTabs.some(t => t.id === tab) ? tab : fallbackTab;

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Маркетинг"
        subtitle={`${club.name} · Источники визитов, UTM-кампании, партнёры, Telegram-рассылки и реферальная программа`}
      />

      {availableTabs.length > 1 && (
        <div className="tabs" aria-label="Разделы маркетинга">
          {availableTabs.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeTab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {item.badge !== undefined && <span>{item.badge}</span>}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'overview' && perms.includes('marketing') && <MarketingOverview />}
      {activeTab === 'campaigns' && perms.includes('marketing') && <MarketingCampaigns />}
      {activeTab === 'partners' && perms.includes('partners') && <PartnershipTab />}
      {activeTab === 'broadcasts' && perms.includes('broadcasts') && (
        <BroadcastDesk key={segment || 'default'} initialSegment={segment} />
      )}
      {activeTab === 'referrals' && perms.includes('referrals') && <ReferralDesk />}
    </div>
  );
}
