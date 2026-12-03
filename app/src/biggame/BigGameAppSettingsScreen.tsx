import { useState } from 'react';
import './biggame.css';
import type { Club } from '../../shared/model';
import { Heading } from '../widgets';
import { CommunitySettings } from './CommunitySettings';
import { ContentDesk } from './ProgramDesks';
import type { useBigGameOverview } from './useBigGameOverview';

type AppTab = 'menu' | 'services' | 'faq_club' | 'community';

export default function BigGameAppSettingsScreen({
  club,
  state,
}: {
  club: Club;
  state: ReturnType<typeof useBigGameOverview>;
}) {
  const perms = state.overview?.actor.permissions ?? [];
  const canCms = perms.includes('cms');
  const canCommunity = perms.includes('marketing');

  const tabs: { id: AppTab; label: string }[] = [
    ...(canCms
      ? [
          { id: 'menu' as const, label: 'Меню бара и кухни' },
          { id: 'services' as const, label: 'Услуги и Lounge' },
          { id: 'faq_club' as const, label: 'FAQ и контакты' },
        ]
      : []),
    ...(canCommunity ? [{ id: 'community' as const, label: 'Private Community' }] : []),
  ];

  const fallback: AppTab = tabs[0]?.id ?? 'menu';
  const [tab, setTab] = useState<AppTab>(fallback);
  const activeTab = tabs.some(t => t.id === tab) ? tab : fallback;

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Приложение клуба"
        subtitle={`${club.name} · Управление меню, услугами, вопросами FAQ, контактами и вступлением в закрытое сообщество`}
      />

      {tabs.length > 1 && (
        <div className="tabs" aria-label="Разделы мобильного приложения">
          {tabs.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeTab === item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'menu' && canCms && <ContentDesk key="menu" allowedKinds={['menu']} />}
      {activeTab === 'services' && canCms && <ContentDesk key="services" allowedKinds={['services']} />}
      {activeTab === 'faq_club' && canCms && <ContentDesk key="faq_club" allowedKinds={['faq', 'club']} />}
      {activeTab === 'community' && canCommunity && <CommunitySettings />}
    </div>
  );
}
