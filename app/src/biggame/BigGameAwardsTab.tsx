import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Award, Check, Medal, Plus, RefreshCw, Search, Trophy } from 'lucide-react';
import { request } from '../api';
import { format } from '../widgets';

type SeasonItem = {
  id: string;
  title: string;
  seriesName: string;
  periodText: string;
  isCurrent: boolean;
  multiplier: number;
  sortOrder: number;
};

type MedalCatalogItem = {
  id: string;
  title: string;
  series: string;
  condition: string;
};

type AchievementCatalogItem = {
  id: string;
  code: string;
  title: string;
  condition: string;
};

type StatusCatalogItem = {
  id: string;
  label: string;
};

type PlayerMedal = {
  medalId: string;
  count: number;
  earnedDate: string;
  featured: boolean;
};

type PlayerAchievement = {
  achId: string;
  earnedDate: string;
};

type LeaderboardPlayer = {
  rank: number;
  id: string;
  name: string;
  nickname: string;
  statusId: string;
  membershipId: string;
  seasonPts: number;
  seasonGames: number;
  seasonKo: number;
  globalPts: number;
  globalGames: number;
  globalWins: number;
  globalFinals: number;
  medals: PlayerMedal[];
  achievements: PlayerAchievement[];
};

type AuditItem = {
  id: number;
  actorType: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: Record<string, unknown>;
  createdAt: number;
};

type AwardsOverview = {
  ok: boolean;
  seasons: SeasonItem[];
  medalsCatalog: MedalCatalogItem[];
  achievementsCatalog: AchievementCatalogItem[];
  statusesCatalog: StatusCatalogItem[];
  leaderboard: LeaderboardPlayer[];
  recentAudit: AuditItem[];
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  'season.activate': 'Активация сезона',
  'season.create': 'Создание сезона',
  'rating.adjust': 'Корректировка рейтинга',
  'awards.medal_grant': 'Выдача медали',
  'awards.medal_revoke': 'Отзыв медали',
  'awards.achievement_grant': 'Выдача достижения',
  'awards.achievement_revoke': 'Отзыв достижения',
};

const dateTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});

export function BigGameAwardsTab({ onChanged }: { onChanged?: () => void }) {
  const [data, setData] = useState<AwardsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');

  // Форма нового сезона
  const [seasonTitle, setSeasonTitle] = useState('');
  const [seasonSeries, setSeasonSeries] = useState('Серия BIG GAME');
  const [seasonPeriod, setSeasonPeriod] = useState('');
  const [seasonMultiplier, setSeasonMultiplier] = useState('1');
  const [seasonMakeCurrent, setSeasonMakeCurrent] = useState(false);

  // Форма корректировки рейтинга
  const [seasonPtsDelta, setSeasonPtsDelta] = useState('0');
  const [seasonKoDelta, setSeasonKoDelta] = useState('0');
  const [globalPtsDelta, setGlobalPtsDelta] = useState('0');
  const [nextStatusId, setNextStatusId] = useState('');
  const [ratingReason, setRatingReason] = useState('');

  // Форма медалей и достижений
  const [medalId, setMedalId] = useState('');
  const [medalReason, setMedalReason] = useState('');
  const [achId, setAchId] = useState('');
  const [achReason, setAchReason] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const res = await request<AwardsOverview>('/api/biggame/awards/overview', { signal });
      if (signal?.aborted) return;
      setData(res);
      setSelectedId(prev => (prev && res.leaderboard.some(p => p.id === prev) ? prev : res.leaderboard[0]?.id || ''));
      setMedalId(prev => prev || res.medalsCatalog[0]?.id || '');
      setAchId(prev => prev || res.achievementsCatalog[0]?.id || '');
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить данные рейтинга и наград');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const filteredPlayers = (data?.leaderboard || []).filter(p => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [p.id, p.nickname, p.name].some(v => v.toLowerCase().includes(q));
  });

  const selectedPlayer =
    (data?.leaderboard || []).find(p => p.id === selectedId) || filteredPlayers[0] || null;

  const medalsMap = new Map((data?.medalsCatalog || []).map(m => [m.id, m]));
  const achsMap = new Map((data?.achievementsCatalog || []).map(a => [a.id, a]));

  async function postAction(path: string, body: Record<string, unknown>, okText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setNotice(okText);
      await load();
      onChanged?.();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось выполнить операцию');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSeason(event: FormEvent) {
    event.preventDefault();
    const ok = await postAction(
      '/api/biggame/awards/season',
      {
        action: 'create',
        title: seasonTitle.trim(),
        seriesName: seasonSeries.trim(),
        periodText: seasonPeriod.trim(),
        multiplier: Number(seasonMultiplier || 1),
        isCurrent: seasonMakeCurrent,
      },
      'Новый сезон создан',
    );
    if (ok) {
      setSeasonTitle('');
      setSeasonPeriod('');
      setSeasonMultiplier('1');
      setSeasonMakeCurrent(false);
    }
  }

  async function handleAdjustRating(event: FormEvent) {
    event.preventDefault();
    if (!selectedPlayer) return;
    const ok = await postAction(
      '/api/biggame/awards/rating-adjust',
      {
        playerId: selectedPlayer.id,
        seasonPtsDelta: Number(seasonPtsDelta || 0),
        seasonKoDelta: Number(seasonKoDelta || 0),
        globalPtsDelta: Number(globalPtsDelta || 0),
        ...(nextStatusId ? { statusId: nextStatusId } : {}),
        reason: ratingReason.trim(),
      },
      `Рейтинг игрока @${selectedPlayer.nickname} обновлён`,
    );
    if (ok) {
      setSeasonPtsDelta('0');
      setSeasonKoDelta('0');
      setGlobalPtsDelta('0');
      setNextStatusId('');
      setRatingReason('');
    }
  }

  async function handleGrantMedal(event: FormEvent) {
    event.preventDefault();
    if (!selectedPlayer || !medalId) return;
    const ok = await postAction(
      '/api/biggame/awards/medal',
      { playerId: selectedPlayer.id, medalId, action: 'grant', reason: medalReason.trim() },
      `Медаль выдана игроку @${selectedPlayer.nickname}`,
    );
    if (ok) setMedalReason('');
  }

  async function handleRevokeMedal(mId: string) {
    if (!selectedPlayer) return;
    const reason = window.prompt('Укажите причину отзыва медали (от 3 символов):')?.trim();
    if (!reason) return;
    await postAction(
      '/api/biggame/awards/medal',
      { playerId: selectedPlayer.id, medalId: mId, action: 'revoke', reason },
      `Медаль отозвана у @${selectedPlayer.nickname}`,
    );
  }

  async function handleGrantAchievement(event: FormEvent) {
    event.preventDefault();
    if (!selectedPlayer || !achId) return;
    const ok = await postAction(
      '/api/biggame/awards/achievement',
      { playerId: selectedPlayer.id, achId, action: 'grant', reason: achReason.trim() },
      `Достижение выдано игроку @${selectedPlayer.nickname}`,
    );
    if (ok) setAchReason('');
  }

  async function handleRevokeAchievement(aId: string) {
    if (!selectedPlayer) return;
    const reason = window.prompt('Укажите причину отзыва достижения (от 3 символов):')?.trim();
    if (!reason) return;
    await postAction(
      '/api/biggame/awards/achievement',
      { playerId: selectedPlayer.id, achId: aId, action: 'revoke', reason },
      `Достижение отозвано у @${selectedPlayer.nickname}`,
    );
  }

  return (
    <div className="crm-stack">
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert" role="status">{notice}</p>}

      {loading && !data && <p className="empty">Загружаем рейтинг, сезоны и каталог наград…</p>}

      {data && (
        <>
          <section className="panel crm-panel" aria-label="Сезоны рейтинга BIG GAME">
            <div className="panel-head">
              <h2><Trophy size={16} /> Сезоны рейтинга</h2>
              <button type="button" className="button compact" disabled={loading || busy} onClick={() => void load()}>
                <RefreshCw size={14} /> Обновить
              </button>
            </div>
            <div className="crm-panel-body crm-stack">
              <div className="bg-table">
                <table>
                  <thead>
                    <tr>
                      <th>Сезон</th>
                      <th>Серия</th>
                      <th>Период</th>
                      <th>Множитель</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.seasons.map(season => (
                      <tr key={season.id}>
                        <td><strong>{season.title}</strong></td>
                        <td>{season.seriesName}</td>
                        <td>{season.periodText}</td>
                        <td>×{season.multiplier}</td>
                        <td>
                          {season.isCurrent ? (
                            <span className="bg-status">Текущий сезон</span>
                          ) : (
                            <button
                              type="button"
                              className="button compact"
                              disabled={busy}
                              onClick={() => void postAction('/api/biggame/awards/season', { action: 'activate', seasonId: season.id }, `Сезон «${season.title}» сделан текущим`)}
                            >
                              <Check size={14} /> Сделать текущим
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form className="admin-form bg-partner-form" onSubmit={e => void handleCreateSeason(e)}>
                <label>
                  Новый сезон
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={seasonTitle}
                    onChange={e => setSeasonTitle(e.target.value)}
                    placeholder="Зима 2026–2027"
                  />
                </label>
                <label>
                  Серия
                  <input
                    type="text"
                    maxLength={80}
                    value={seasonSeries}
                    onChange={e => setSeasonSeries(e.target.value)}
                    placeholder="Серия BIG GAME"
                  />
                </label>
                <label>
                  Период
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={seasonPeriod}
                    onChange={e => setSeasonPeriod(e.target.value)}
                    placeholder="Дек 2026 — Фев 2027"
                  />
                </label>
                <label>
                  Множитель очков
                  <input
                    type="number"
                    step="0.05"
                    min="0.25"
                    max="10"
                    value={seasonMultiplier}
                    onChange={e => setSeasonMultiplier(e.target.value)}
                  />
                </label>
                <label className="bg-checkbox">
                  <input
                    type="checkbox"
                    checked={seasonMakeCurrent}
                    onChange={e => setSeasonMakeCurrent(e.target.checked)}
                  />
                  Сразу активировать как текущий
                </label>
                <div className="actions">
                  <button type="submit" className="button primary compact" disabled={busy}>
                    <Plus size={14} /> Создать сезон
                  </button>
                </div>
              </form>
            </div>
          </section>

          <div className="crm-two-col">
            <section className="panel crm-panel" aria-label="Таблица рейтинга игроков">
              <div className="panel-head">
                <h2>Рейтинг игроков</h2>
                <span className="count">{filteredPlayers.length}</span>
              </div>
              <div className="crm-panel-body crm-stack">
                <label className="search">
                  <Search size={16} />
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Поиск по никнейму, имени или ID…"
                  />
                </label>
                <div className="bg-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Игрок</th>
                        <th>Статус</th>
                        <th>Сезон</th>
                        <th>Награды</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPlayers.map(player => {
                        const isSelected = selectedPlayer?.id === player.id;
                        const medalsCount = player.medals.reduce((sum, m) => sum + m.count, 0);
                        return (
                          <tr key={player.id}>
                            <td>
                              <button
                                type="button"
                                className="bg-link"
                                aria-pressed={isSelected}
                                onClick={() => setSelectedId(player.id)}
                              >
                                #{player.rank} <strong>@{player.nickname}</strong>
                              </button>
                              <div><small className="muted">{player.name} · {player.id}</small></div>
                            </td>
                            <td>{player.statusId.toUpperCase()}</td>
                            <td>
                              <strong>{format.format(player.seasonPts)}</strong>
                              <div><small className="muted">KO: {player.seasonKo}</small></div>
                            </td>
                            <td>
                              {medalsCount} мед. / {player.achievements.length} дост.
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <section className="panel crm-panel" aria-label="Управление игроком">
              <div className="panel-head">
                <h2>
                  {selectedPlayer ? `Игрок @${selectedPlayer.nickname}` : 'Выберите игрока'}
                </h2>
                {selectedPlayer && <span className="count">{selectedPlayer.id}</span>}
              </div>
              <div className="crm-panel-body crm-stack">
                {!selectedPlayer ? (
                  <p className="empty">Выберите игрока в таблице слева для корректировки рейтинга и выдачи наград.</p>
                ) : (
                  <>
                    <p className="muted">
                      Сезон: <strong>{format.format(selectedPlayer.seasonPts)} б.</strong> (KO {selectedPlayer.seasonKo}) ·
                      Карьера: <strong>{format.format(selectedPlayer.globalPts)} б.</strong> ·
                      Статус: <strong>{selectedPlayer.statusId.toUpperCase()}</strong>
                    </p>

                    <form className="admin-form bg-partner-form" onSubmit={e => void handleAdjustRating(e)}>
                      <label>
                        Δ Баллы сезона
                        <input
                          type="number"
                          step="1"
                          value={seasonPtsDelta}
                          onChange={e => setSeasonPtsDelta(e.target.value)}
                        />
                      </label>
                      <label>
                        Δ Нокауты сезона
                        <input
                          type="number"
                          step="1"
                          value={seasonKoDelta}
                          onChange={e => setSeasonKoDelta(e.target.value)}
                        />
                      </label>
                      <label>
                        Δ Глобальные баллы
                        <input
                          type="number"
                          step="1"
                          value={globalPtsDelta}
                          onChange={e => setGlobalPtsDelta(e.target.value)}
                        />
                      </label>
                      <label>
                        Игровой статус (опционально)
                        <select value={nextStatusId} onChange={e => setNextStatusId(e.target.value)}>
                          <option value="">Без изменения ({selectedPlayer.statusId.toUpperCase()})</option>
                          {data.statusesCatalog.map(st => (
                            <option key={st.id} value={st.id}>{st.label}</option>
                          ))}
                        </select>
                      </label>
                      <label style={{ gridColumn: '1 / -1' }}>
                        Причина корректировки (в audit_log)
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={500}
                          value={ratingReason}
                          onChange={e => setRatingReason(e.target.value)}
                          placeholder="Например: пересчёт итогов турнира после сверки протокола"
                        />
                      </label>
                      <div className="actions">
                        <button type="submit" className="button primary compact" disabled={busy}>
                          Применить корректировку
                        </button>
                      </div>
                    </form>

                    <div className="bg-visit-sources">
                      <h3><Medal size={15} /> Медали игрока ({selectedPlayer.medals.reduce((s, m) => s + m.count, 0)})</h3>
                      {selectedPlayer.medals.length ? (
                        <div className="crm-stack">
                          {selectedPlayer.medals.map(m => {
                            const meta = medalsMap.get(m.medalId);
                            return (
                              <div key={m.medalId} className="bg-detail-heading">
                                <span>
                                  <strong>{meta?.title || m.medalId}</strong> ×{m.count}{' '}
                                  <small className="muted">({m.earnedDate})</small>
                                </span>
                                <button
                                  type="button"
                                  className="button compact"
                                  disabled={busy}
                                  onClick={() => void handleRevokeMedal(m.medalId)}
                                >
                                  Отозвать
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="muted">Медалей пока нет.</p>
                      )}

                      <form className="admin-form bg-partner-form" onSubmit={e => void handleGrantMedal(e)}>
                        <label>
                          Выдать медаль
                          <select value={medalId} onChange={e => setMedalId(e.target.value)}>
                            {data.medalsCatalog.map(m => (
                              <option key={m.id} value={m.id}>{m.title} — {m.series}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Причина выдачи
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={500}
                            value={medalReason}
                            onChange={e => setMedalReason(e.target.value)}
                            placeholder="1-е место BIGGAME Premiere"
                          />
                        </label>
                        <div className="actions">
                          <button type="submit" className="button compact primary" disabled={busy}>
                            <Plus size={14} /> Выдать медаль
                          </button>
                        </div>
                      </form>
                    </div>

                    <div className="bg-visit-sources">
                      <h3><Award size={15} /> Достижения игрока ({selectedPlayer.achievements.length})</h3>
                      {selectedPlayer.achievements.length ? (
                        <div className="crm-stack">
                          {selectedPlayer.achievements.map(a => {
                            const meta = achsMap.get(a.achId);
                            return (
                              <div key={a.achId} className="bg-detail-heading">
                                <span>
                                  <strong>{meta?.title || a.achId}</strong>{' '}
                                  <small className="muted">({a.earnedDate})</small>
                                </span>
                                <button
                                  type="button"
                                  className="button compact"
                                  disabled={busy}
                                  onClick={() => void handleRevokeAchievement(a.achId)}
                                >
                                  Отозвать
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="muted">Достижений пока нет.</p>
                      )}

                      <form className="admin-form bg-partner-form" onSubmit={e => void handleGrantAchievement(e)}>
                        <label>
                          Выдать достижение
                          <select value={achId} onChange={e => setAchId(e.target.value)}>
                            {data.achievementsCatalog.map(a => (
                              <option key={a.id} value={a.id}>{a.title} ({a.code})</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Причина выдачи
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={500}
                            value={achReason}
                            onChange={e => setAchReason(e.target.value)}
                            placeholder="Подтверждение спортивной вехи"
                          />
                        </label>
                        <div className="actions">
                          <button type="submit" className="button compact primary" disabled={busy}>
                            <Plus size={14} /> Выдать достижение
                          </button>
                        </div>
                      </form>
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>

          <section className="panel crm-panel" aria-label="Журнал изменений рейтинга и наград">
            <div className="panel-head">
              <h2>Журнал изменений рейтинга и наград</h2>
              <span className="count">{data.recentAudit.length}</span>
            </div>
            <div className="crm-panel-body">
              {data.recentAudit.length ? (
                <ul className="journal">
                  {data.recentAudit.map(entry => {
                    const reasonText = typeof entry.detail?.reason === 'string' ? entry.detail.reason : '';
                    const nick = typeof entry.detail?.nickname === 'string' ? `@${entry.detail.nickname}` : entry.targetId;
                    return (
                      <li key={entry.id}>
                        <i />
                        <div>
                          <strong>
                            {AUDIT_ACTION_LABELS[entry.action] || entry.action} · {nick}
                          </strong>
                          {reasonText && <p className="muted">{reasonText}</p>}
                          <small>
                            {entry.actorId || entry.actorType} · {dateTimeFmt.format(entry.createdAt)} МСК
                          </small>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="empty">Изменений рейтинга, сезонов и наград пока не зафиксировано.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
