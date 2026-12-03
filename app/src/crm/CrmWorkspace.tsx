import { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import type { MemberRole } from '../../shared/access';
import { buildGuestSummaries, type BroadcastSegment } from '../../shared/crm';
import type { Club, Snapshot } from '../../shared/model';
import { BIGGAME_CLUB_ID } from '../../shared/workspace';
import type { Run } from '../api';
import { BigGameRetentionPanel } from '../biggame/BigGameFinanceReportsTab';
import { downloadBigGameWorkbook } from '../biggame/useBigGameOverview';
import type { Modal } from '../crm';
import { Heading } from '../widgets';
import { CrmAnalyticsTab } from './CrmAnalyticsTab';
import { CrmBroadcastsTab } from './CrmBroadcastsTab';
import { CrmGuestDrawer } from './CrmGuestDrawer';
import { CrmGuestsTab } from './CrmGuestsTab';
import { CrmPipelineTab } from './CrmPipelineTab';
import { CrmRetentionTab } from './CrmRetentionTab';
import { CrmTasksTab } from './CrmTasksTab';

type CrmTab = 'analytics' | 'pipeline' | 'guests' | 'tasks' | 'retention' | 'broadcasts';

const standardTabs: { id: CrmTab; label: string }[] = [
  { id: 'analytics', label: 'Аналитика' },
  { id: 'pipeline', label: 'Воронка' },
  { id: 'guests', label: 'База гостей' },
  { id: 'tasks', label: 'Задачи' },
  { id: 'retention', label: 'Удержание' },
  { id: 'broadcasts', label: 'Рассылки' },
];

export function CrmWorkspace({
  data,
  club,
  memberRole,
  run,
  busy,
  open,
  onOpenMarketingBroadcast,
}: {
  data?: Snapshot;
  club?: Club;
  memberRole?: MemberRole;
  run: Run;
  busy: boolean;
  open: (modal: Modal) => void;
  onOpenMarketingBroadcast?: (segment: string) => void;
}) {
  const activeClub = club ?? data?.club;
  const isBigGame = activeClub?.id === BIGGAME_CLUB_ID;
  const isConcierge = isBigGame && memberRole === 'concierge';

  const visibleTabs = useMemo<{ id: CrmTab; label: string }[]>(() => {
    if (!isBigGame) return standardTabs;
    if (isConcierge) {
      return [
        { id: 'guests', label: 'База гостей' },
        { id: 'tasks', label: 'Задачи' },
      ];
    }
    return [
      { id: 'guests', label: 'База гостей' },
      { id: 'pipeline', label: 'Воронка' },
      { id: 'tasks', label: 'Задачи' },
      { id: 'retention', label: 'Удержание 7/14/30' },
    ];
  }, [isBigGame, isConcierge]);

  const defaultTab: CrmTab = isBigGame ? 'guests' : 'analytics';
  const [tab, setTab] = useState<CrmTab>(defaultTab);
  const activeTab: CrmTab = visibleTabs.some(t => t.id === tab) ? tab : (visibleTabs[0]?.id ?? defaultTab);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [broadcastSegment, setBroadcastSegment] = useState<BroadcastSegment | undefined>(undefined);
  const [downloadingGuests, setDownloadingGuests] = useState(false);
  const [exportErr, setExportErr] = useState('');

  const guests = useMemo(
    () =>
      data
        ? buildGuestSummaries(data.roster, data.crm.registrations, data.visits, data.payments, data.serverTime)
        : [],
    [data],
  );

  const selectedGuest = selectedPlayerId
    ? guests.find(item => item.player.id === selectedPlayerId) ?? null
    : null;

  function startBroadcastForSegment(segment: BroadcastSegment) {
    if (isBigGame && onOpenMarketingBroadcast) {
      onOpenMarketingBroadcast(segment);
      return;
    }
    setBroadcastSegment(segment);
    setTab('broadcasts');
  }

  async function handleExportGuests() {
    setDownloadingGuests(true);
    setExportErr('');
    try {
      await downloadBigGameWorkbook('/api/biggame/reports/guests.xlsx', 'BIGGAME_Гости.xlsx');
    } catch (reason) {
      setExportErr(reason instanceof Error ? reason.message : 'Не удалось выгрузить базу гостей');
    } finally {
      setDownloadingGuests(false);
    }
  }

  const openTasksCount = data ? data.crm.tasks.filter(task => task.completedAt === null).length : 0;

  return (
    <>
      <Heading
        title={isBigGame ? 'Гости и CRM' : 'CRM клуба'}
        subtitle={
          isBigGame
            ? `${activeClub?.name ?? 'BIG GAME'} · База резидентов, канбан-воронка, задачи и когорты удержания`
            : `${activeClub?.name ?? ''} · Воронка, база гостей, задачи, удержание и рассылки`
        }
        actions={
          <>
            {isBigGame && (
              <button
                type="button"
                className="button"
                disabled={downloadingGuests}
                onClick={() => void handleExportGuests()}
              >
                <Download size={16} /> {downloadingGuests ? 'Готовим…' : 'База гостей (.xlsx)'}
              </button>
            )}
            {data && (
              <button className="button primary" onClick={() => open({ mode: 'add' })}>
                <Plus size={18} /> Добавить гостя
              </button>
            )}
          </>
        }
      />

      {exportErr && <p className="alert" role="alert">{exportErr}</p>}

      {!data ? (
        <div className="crm-stack">
          {isBigGame && !isConcierge && <BigGameRetentionPanel />}
          <p className="empty">
            Карточки воронки и задач появятся после создания первого турнира в расписании клуба.
          </p>
        </div>
      ) : (
        <>
          <div className="tabs" aria-label="Разделы CRM">
            {visibleTabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={activeTab === id}
                onClick={() => setTab(id)}
              >
                {label}
                {id === 'guests' && <span>{guests.length}</span>}
                {id === 'tasks' && openTasksCount > 0 && <span>{openTasksCount}</span>}
                {id === 'broadcasts' && data.crm.broadcasts.length > 0 && <span>{data.crm.broadcasts.length}</span>}
              </button>
            ))}
          </div>

          {activeTab === 'analytics' && !isBigGame && <CrmAnalyticsTab data={data} />}
          {activeTab === 'pipeline' && (
            <CrmPipelineTab
              guests={guests}
              data={data}
              run={run}
              busy={busy}
              onSelectGuest={setSelectedPlayerId}
              onAddLead={() => open({ mode: 'add' })}
            />
          )}
          {activeTab === 'guests' && (
            <CrmGuestsTab
              guests={guests}
              onSelect={setSelectedPlayerId}
              onAdd={() => open({ mode: 'add' })}
            />
          )}
          {activeTab === 'tasks' && (
            <CrmTasksTab
              guests={guests}
              data={data}
              run={run}
              busy={busy}
              onSelectGuest={setSelectedPlayerId}
            />
          )}
          {activeTab === 'retention' && (
            <div className="crm-stack">
              {isBigGame && <BigGameRetentionPanel />}
              <CrmRetentionTab
                guests={guests}
                data={data}
                hideSummaryGrid={isBigGame}
                onSelectGuest={setSelectedPlayerId}
                onStartBroadcast={isConcierge || memberRole === 'floor' ? undefined : startBroadcastForSegment}
              />
            </div>
          )}
          {activeTab === 'broadcasts' && !isBigGame && (
            <CrmBroadcastsTab
              guests={guests}
              data={data}
              run={run}
              busy={busy}
              initialSegment={broadcastSegment}
            />
          )}

          {selectedGuest && (
            <CrmGuestDrawer
              guest={selectedGuest}
              data={data}
              run={run}
              busy={busy}
              onClose={() => setSelectedPlayerId(null)}
            />
          )}
        </>
      )}
    </>
  );
}
