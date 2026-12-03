import { useState } from 'react';
import './biggame.css';
import type { Club, Snapshot } from '../../shared/model';
import type { Run } from '../api';
import { RatingStudio } from '../RatingBuilder';
import { Heading } from '../widgets';
import { BigGameAwardsTab } from './BigGameAwardsTab';
import type { useBigGameOverview } from './useBigGameOverview';

export default function BigGameRatingScreen({
  club,
  data,
  busy,
  run,
  state,
}: {
  club: Club;
  data?: Snapshot;
  busy: boolean;
  run: Run;
  state: ReturnType<typeof useBigGameOverview>;
}) {
  const canAwards = Boolean(state.overview?.actor.permissions.includes('seasons_awards'));
  const [tab, setTab] = useState<'awards' | 'presets'>(canAwards ? 'awards' : 'presets');
  const activeTab: 'awards' | 'presets' = !canAwards ? 'presets' : tab;

  return (
    <div className="biggame-hub crm-stack">
      <Heading
        title="Рейтинг и награды"
        subtitle={`${club.name} · Сезонный лидерборд, коллекционные медали, достижения и макеты расчёта очков`}
      />

      {canAwards && (
        <div className="tabs" aria-label="Разделы рейтинга и наград">
          <button type="button" aria-pressed={activeTab === 'awards'} onClick={() => setTab('awards')}>
            Сезоны, медали и достижения
          </button>
          <button type="button" aria-pressed={activeTab === 'presets'} onClick={() => setTab('presets')}>
            Макеты начисления очков
          </button>
        </div>
      )}

      {activeTab === 'awards' && canAwards && <BigGameAwardsTab onChanged={state.refresh} />}

      {activeTab === 'presets' && (
        data ? (
          <RatingStudio data={data} busy={busy} run={run} embedded />
        ) : (
          <p className="empty">Создайте первый турнир, чтобы настроить клубные макеты расчёта очков.</p>
        )
      )}
    </div>
  );
}
