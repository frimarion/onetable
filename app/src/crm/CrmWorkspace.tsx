import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import type { MemberRole } from '../../shared/access';
import { buildGuestSummaries, pipelineStageMap, type BroadcastSegment, type PipelineStage } from '../../shared/crm';
import type { Club, Command, CommandResult, Snapshot } from '../../shared/model';
import { BIGGAME_CLUB_ID } from '../../shared/workspace';
import { request, type Run } from '../api';
import { BigGameRetentionPanel } from '../biggame/BigGameFinanceReportsTab';
import { downloadBigGameWorkbook } from '../biggame/useBigGameOverview';
import { Dialog, type Modal } from '../crm';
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

function createCmdId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'crm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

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
  const canSyncBigGame = isBigGame && (memberRole === undefined || memberRole === 'owner' || memberRole === 'admin');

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

  // Автономный клубный снимок CRM, если в клубе ещё нет созданных турниров
  const [clubCrmData, setClubCrmData] = useState<Snapshot | null>(null);
  const [clubCrmLoading, setClubCrmLoading] = useState(false);
  const [clubCrmError, setClubCrmError] = useState('');
  const [clubCrmBusy, setClubCrmBusy] = useState(false);
  const [clubCrmNotice, setClubCrmNotice] = useState('');
  const [localModal, setLocalModal] = useState<Modal | undefined>(undefined);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [broadcastSegment, setBroadcastSegment] = useState<BroadcastSegment | undefined>(undefined);
  const [downloadingGuests, setDownloadingGuests] = useState(false);
  const [syncingGuests, setSyncingGuests] = useState(false);
  const [exportErr, setExportErr] = useState('');
  const autoSyncedRef = useRef(false);
  const crmEpochRef = useRef(0);
  const pendingStagesRef = useRef(new Map<string, { stage: PipelineStage; seq: number }>());

  useEffect(() => {
    if (!clubCrmNotice) return;
    const timer = window.setTimeout(() => setClubCrmNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [clubCrmNotice]);

  const loadClubCrm = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      if (!activeClub?.id) return;
      const startedEpoch = crmEpochRef.current;
      if (!silent) {
        setClubCrmLoading(true);
        setClubCrmError('');
      }
      try {
        const snap = await request<Snapshot>(`/api/clubs/${encodeURIComponent(activeClub.id)}/crm`, { signal });
        if (!signal?.aborted && startedEpoch === crmEpochRef.current) {
          const active = pendingStagesRef.current;
          const merged = active.size
            ? {
                ...snap,
                roster: snap.roster.map(p => {
                  const target = active.get(p.id);
                  return target && p.stage !== target.stage ? { ...p, stage: target.stage } : p;
                }),
              }
            : snap;
          setClubCrmData(merged);
        }
      } catch (reason) {
        if (!signal?.aborted && !silent) {
          setClubCrmError(reason instanceof Error ? reason.message : 'Не удалось загрузить данные CRM');
        }
      } finally {
        if (!signal?.aborted && !silent) setClubCrmLoading(false);
      }
    },
    [activeClub?.id],
  );

  useEffect(() => {
    if (data || !activeClub?.id) return;
    const controller = new AbortController();
    void loadClubCrm(controller.signal);
    return () => controller.abort();
  }, [data, activeClub?.id, loadClubCrm]);

  const effectiveData = data ?? clubCrmData ?? undefined;
  const effectiveBusy = data ? busy : clubCrmBusy;

  const handleSyncBigGameGuests = useCallback(
    async (silent = false) => {
      if (!canSyncBigGame) return;
      setSyncingGuests(true);
      if (!silent) {
        setExportErr('');
        setClubCrmNotice('');
      }
      try {
        const res = await request<{ inserted: number; updated: number; total: number }>('/api/biggame/sync-guests', {
          method: 'POST',
        });
        if (!data) {
          await loadClubCrm();
        }
        if (!silent) {
          setClubCrmNotice(
            `Синхронизация завершена: всего ${res.total}, добавлено ${res.inserted}, обновлено ${res.updated}`,
          );
        }
      } catch (reason) {
        if (!silent) {
          setExportErr(reason instanceof Error ? reason.message : 'Не удалось синхронизировать гостей');
        }
      } finally {
        setSyncingGuests(false);
      }
    },
    [canSyncBigGame, data, loadClubCrm],
  );

  // Если в BIG GAME база гостей в OneTable ещё пуста — один раз мягко подтягиваем гостей из приложения BIG GAME
  useEffect(() => {
    if (!isBigGame || !canSyncBigGame || autoSyncedRef.current || !effectiveData) return;
    if (effectiveData.roster.length > 0) return;
    autoSyncedRef.current = true;
    void handleSyncBigGameGuests(true);
  }, [isBigGame, canSyncBigGame, effectiveData, handleSyncBigGameGuests]);

  const clubRun: Run = useCallback(
    async (action: Command, after?: (result: CommandResult) => void) => {
      if (!activeClub?.id) return;

      // Мгновенный оптимистичный перенос карточки в воронке без блокировки интерфейса
      if (action.type === 'setPlayerStage') {
        const existingPlayer = clubCrmData?.roster.find(p => p.id === action.playerId);
        const previousStage = existingPlayer?.stage;
        const stageLabel = pipelineStageMap[action.stage]?.label ?? action.stage;
        const playerLabel = existingPlayer ? (existingPlayer.nickname || existingPlayer.name) : '';
        const seq = ++crmEpochRef.current;
        pendingStagesRef.current.set(action.playerId, { stage: action.stage, seq });
        setClubCrmError('');
        setClubCrmData(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            roster: prev.roster.map(p => (p.id === action.playerId ? { ...p, stage: action.stage } : p)),
          };
        });
        setClubCrmNotice(playerLabel ? `${playerLabel} · этап «${stageLabel}»` : `Этап обновлён: ${stageLabel}`);
        try {
          const res = await request<CommandResult>(`/api/clubs/${encodeURIComponent(activeClub.id)}/crm/commands`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: createCmdId(), action }),
          });
          if (pendingStagesRef.current.get(action.playerId)?.seq === seq) {
            pendingStagesRef.current.delete(action.playerId);
          }
          after?.(res);
          if (pendingStagesRef.current.size === 0) {
            void loadClubCrm(undefined, true);
          }
        } catch (reason) {
          if (pendingStagesRef.current.get(action.playerId)?.seq === seq) {
            pendingStagesRef.current.delete(action.playerId);
            if (previousStage) {
              setClubCrmData(prev => {
                if (!prev) return prev;
                return {
                  ...prev,
                  roster: prev.roster.map(p => (p.id === action.playerId ? { ...p, stage: previousStage } : p)),
                };
              });
            }
            setClubCrmNotice('');
            setClubCrmError(reason instanceof Error ? reason.message : 'Не удалось перенести карточку');
          }
        }
        return;
      }

      crmEpochRef.current += 1;
      setClubCrmBusy(true);
      setClubCrmError('');
      setClubCrmNotice('');
      try {
        const res = await request<CommandResult>(`/api/clubs/${encodeURIComponent(activeClub.id)}/crm/commands`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: createCmdId(), action }),
        });
        await loadClubCrm();
        if (res.message) setClubCrmNotice(res.message);
        after?.(res);
      } catch (reason) {
        setClubCrmError(reason instanceof Error ? reason.message : 'Не удалось выполнить действие');
      } finally {
        setClubCrmBusy(false);
      }
    },
    [activeClub?.id, clubCrmData, loadClubCrm],
  );

  const effectiveRun = data ? run : clubRun;

  const handleOpenAdd = useCallback(() => {
    if (data) {
      open({ mode: 'add' });
    } else if (effectiveData) {
      setLocalModal({ mode: 'add' });
    }
  }, [data, effectiveData, open]);

  const guests = useMemo(
    () =>
      effectiveData
        ? buildGuestSummaries(
            effectiveData.roster,
            effectiveData.crm.registrations,
            effectiveData.visits,
            effectiveData.payments,
            effectiveData.serverTime,
          )
        : [],
    [effectiveData],
  );

  const knownPlayerIds = useMemo(
    () => new Set(effectiveData?.roster.map(p => p.id) ?? []),
    [effectiveData],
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

  const openTasksCount = effectiveData ? effectiveData.crm.tasks.filter(task => task.completedAt === null).length : 0;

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
            {canSyncBigGame && (
              <button
                type="button"
                className="button"
                disabled={syncingGuests}
                onClick={() => void handleSyncBigGameGuests(false)}
                title="Обновить карточки гостей из приложения BIG GAME"
              >
                <RefreshCw size={16} /> {syncingGuests ? 'Синхронизация…' : 'Синхронизировать'}
              </button>
            )}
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
            {effectiveData && (
              <button className="button primary" onClick={handleOpenAdd}>
                <Plus size={18} /> Добавить гостя
              </button>
            )}
          </>
        }
      />

      {(exportErr || clubCrmError) && <p className="alert" role="alert">{exportErr || clubCrmError}</p>}
      {clubCrmNotice && <p className="alert" role="status">{clubCrmNotice}</p>}

      {!effectiveData ? (
        <div className="crm-stack">
          {clubCrmLoading ? (
            <p className="empty">Загружаем базу гостей и воронку CRM…</p>
          ) : (
            <p className="empty">Не удалось загрузить данные CRM клуба.</p>
          )}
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
                {id === 'broadcasts' && effectiveData.crm.broadcasts.length > 0 && (
                  <span>{effectiveData.crm.broadcasts.length}</span>
                )}
              </button>
            ))}
          </div>

          {activeTab === 'analytics' && !isBigGame && <CrmAnalyticsTab data={effectiveData} />}
          {activeTab === 'pipeline' && (
            <CrmPipelineTab
              guests={guests}
              data={effectiveData}
              run={effectiveRun}
              busy={effectiveBusy}
              onSelectGuest={setSelectedPlayerId}
              onAddLead={handleOpenAdd}
            />
          )}
          {activeTab === 'guests' && (
            <CrmGuestsTab
              guests={guests}
              onSelect={setSelectedPlayerId}
              onAdd={handleOpenAdd}
            />
          )}
          {activeTab === 'tasks' && (
            <CrmTasksTab
              guests={guests}
              data={effectiveData}
              run={effectiveRun}
              busy={effectiveBusy}
              onSelectGuest={setSelectedPlayerId}
            />
          )}
          {activeTab === 'retention' && (
            <div className="crm-stack">
              {isBigGame && (
                <BigGameRetentionPanel
                  knownPlayerIds={knownPlayerIds}
                  onSelectGuest={setSelectedPlayerId}
                />
              )}
              <CrmRetentionTab
                guests={guests}
                data={effectiveData}
                hideSummaryGrid={isBigGame}
                onSelectGuest={setSelectedPlayerId}
                onStartBroadcast={isConcierge || memberRole === 'floor' ? undefined : startBroadcastForSegment}
              />
            </div>
          )}
          {activeTab === 'broadcasts' && !isBigGame && (
            <CrmBroadcastsTab
              guests={guests}
              data={effectiveData}
              run={effectiveRun}
              busy={effectiveBusy}
              initialSegment={broadcastSegment}
            />
          )}

          {selectedGuest && (
            <CrmGuestDrawer
              guest={selectedGuest}
              data={effectiveData}
              run={effectiveRun}
              busy={effectiveBusy}
              onClose={() => setSelectedPlayerId(null)}
            />
          )}

          {!data && localModal && (
            <Dialog
              modal={localModal}
              data={effectiveData}
              finances={false}
              run={effectiveRun}
              close={() => setLocalModal(undefined)}
              busy={effectiveBusy}
              notice={clubCrmError || clubCrmNotice}
              change={setLocalModal}
            />
          )}
        </>
      )}
    </>
  );
}
