import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowLeft,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutGrid,
  Megaphone,
  MessageSquare,
  Plus,
  QrCode,
  Smartphone,
  Star,
  Trophy,
  UserRoundCog,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  allowedOfficeSections,
  canManageTournaments,
  defaultOfficeSection,
  navGroupLabels,
  type NavGroupId,
  type OfficeSectionId,
} from '../shared/access';
import { BIGGAME_CLUB_ID } from '../shared/workspace';
import { request, useOffice, type OAuthProvidersStatus } from './api';
import { useChatList } from './biggame/BigGameChats';
import type { MarketingSubTab } from './biggame/BigGameMarketingScreen';
import { useBigGameOverview } from './biggame/useBigGameOverview';
import { ClubAccounts } from './ClubAccounts';
import { ClubFinance } from './ClubFinance';
import { Crm, Dialog, bustModal, type Modal } from './crm';
import { Display } from './Display';
import { Live } from './Live';
import { MobileNav, MobileSection, MobileSections } from './MobileNav';
import { usePreferences } from './preferences';
import {
  OAuthProviderIcon,
  ProfileMenu,
  requestTelegramOidcToken,
  TelegramWidget,
  type OAuthResult,
} from './ProfileMenu';
import { scheduleHref } from './PublicSchedule';
import { RatingStudio } from './RatingBuilder';
import { StaffTournament } from './StaffTournament';
import { TournamentEditor } from './TournamentEditor';
import { TournamentWeek } from './TournamentWeek';
import { Brand, Heading, pad, Person, State, Timer, money, startLabel } from './widgets';

const BigGameOverviewScreen = lazy(() => import('./biggame/BigGameOverviewScreen'));
const BigGameHallScreen = lazy(() => import('./biggame/BigGameHallScreen'));
const BigGameCommsScreen = lazy(() => import('./biggame/BigGameCommsScreen'));
const BigGameMarketingScreen = lazy(() => import('./biggame/BigGameMarketingScreen'));
const BigGameFinanceScreen = lazy(() => import('./biggame/BigGameFinanceScreen'));
const BigGameRatingScreen = lazy(() => import('./biggame/BigGameRatingScreen'));
const BigGameAppSettingsScreen = lazy(() => import('./biggame/BigGameAppSettingsScreen'));

type View =
  | OfficeSectionId
  | 'live'
  | 'create'
  | 'edit'
  | 'week';

type SidebarNavEntry = {
  id: OfficeSectionId;
  group: NavGroupId;
  label: string;
  mobileLabel: string;
  Icon: LucideIcon;
  badge?: number;
};

const TOURNAMENT_SCREENS = new Set<View>(['tournaments', 'live', 'create', 'edit', 'week']);

function sectionOfView(v: View): OfficeSectionId {
  if (TOURNAMENT_SCREENS.has(v)) return 'tournaments';
  return v as OfficeSectionId;
}

function buildPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function ProdAuthScreen({
  busy,
  onLogin,
  onLoginTelegram,
  onAcceptInvite,
}: {
  busy: boolean;
  onLogin: (email: string, password: string) => Promise<void>;
  onLoginTelegram: (auth: Record<string, unknown>) => Promise<void>;
  onAcceptInvite: (token: string, name: string, password: string) => Promise<void>;
}) {
  const params = new URLSearchParams(location.search);
  const inviteToken = params.get('invite') || '';
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [existing, setExisting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState(() => params.get('oauth_error') || '');
  const [tgBusy, setTgBusy] = useState(false);
  const [providers, setProviders] = useState<OAuthProvidersStatus | null>(null);

  useEffect(() => {
    if (params.has('oauth_error')) {
      const next = new URLSearchParams(location.search);
      next.delete('oauth_error');
      const qs = next.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    }
    if (!inviteToken) {
      request<OAuthProvidersStatus>('/api/auth/providers').then(setProviders).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteToken]);

  const hasOAuth =
    !inviteToken &&
    Boolean(providers && (providers.telegram.enabled || providers.vk.enabled || providers.yandex.enabled));

  async function handleTelegram(user: Record<string, unknown>) {
    setErr('');
    try {
      await onLoginTelegram(user);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : 'Ошибка входа через Telegram');
    }
  }

  async function handleTelegramOidc(clientId: string) {
    setErr('');
    setTgBusy(true);
    try {
      const idToken = await requestTelegramOidcToken(clientId);
      if (idToken) await onLoginTelegram({ idToken });
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : 'Ошибка входа через Telegram');
    } finally {
      setTgBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErr('');
    if (inviteToken && !existing && password !== confirmPassword) {
      setErr('Пароли не совпадают');
      return;
    }
    try {
      if (inviteToken) await onAcceptInvite(inviteToken, name, password);
      else await onLogin(email, password);
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : 'Ошибка входа');
    }
  }

  return (
    <main className="standalone auth-screen">
      <div className="panel auth-card">
        <Brand />
        <h1>{inviteToken ? 'Активация доступа' : 'Вход в кабинет'}</h1>
        {inviteToken && (
          <p className="muted">Добавьте доступ к существующей учётной записи или создайте новую.</p>
        )}
        {err && (
          <p className="alert" role="alert">
            {err}
          </p>
        )}
        <form className="admin-form" onSubmit={submit}>
          {inviteToken && (
            <label className="crm-checkbox">
              <input
                type="checkbox"
                checked={existing}
                disabled={busy}
                onChange={event => setExisting(event.target.checked)}
              />
              У меня уже есть учётная запись OneTable
            </label>
          )}
          {inviteToken ? (
            !existing && (
              <label>
                Ваше имя
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  disabled={busy}
                  onChange={e => setName(e.target.value)}
                  placeholder="Александр"
                />
              </label>
            )
          ) : (
            <label>
              Email
              <input
                type="email"
                required
                autoFocus
                autoComplete="username"
                value={email}
                disabled={busy}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@club.ru"
              />
            </label>
          )}
          <label>
            {inviteToken && !existing ? 'Новый пароль' : 'Пароль'}
            <span className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={inviteToken && !existing ? 10 : 1}
                autoComplete={inviteToken && !existing ? 'new-password' : 'current-password'}
                value={password}
                disabled={busy}
                onChange={e => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                onClick={() => setShowPassword(v => !v)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          {inviteToken && !existing && (
            <label>
              Повторить пароль
              <span className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={confirmPassword}
                  disabled={busy}
                  onChange={e => setConfirmPassword(e.target.value)}
                />
              </span>
            </label>
          )}
          <button className="button primary wide" type="submit" disabled={busy}>
            {busy ? 'Подождите…' : inviteToken ? 'Активировать доступ' : 'Войти'}
          </button>
        </form>
        {hasOAuth && providers && (
          <div className="auth-oauth">
            <div className="auth-oauth-divider">
              <span>или войти через</span>
            </div>
            <div className="auth-oauth-buttons">
              {providers.telegram.enabled && providers.telegram.mode === 'oidc' && providers.telegram.clientId && (
                <button
                  type="button"
                  className="button oauth-btn oauth-telegram"
                  disabled={busy || tgBusy}
                  onClick={() => void handleTelegramOidc(providers.telegram.clientId!)}
                >
                  <OAuthProviderIcon provider="telegram" />
                  <span>{tgBusy ? 'Входим через Telegram…' : 'Войти через Telegram'}</span>
                </button>
              )}
              {providers.vk.enabled && (
                <a
                  className="button oauth-btn oauth-vk"
                  href={`/api/auth/oauth/vk/start?mode=login&returnTo=${encodeURIComponent(location.pathname)}`}
                >
                  <OAuthProviderIcon provider="vk" />
                  <span>Войти через VK ID</span>
                </a>
              )}
              {providers.yandex.enabled && (
                <a
                  className="button oauth-btn oauth-yandex"
                  href={`/api/auth/oauth/yandex/start?mode=login&returnTo=${encodeURIComponent(location.pathname)}`}
                >
                  <OAuthProviderIcon provider="yandex" />
                  <span>Войти с Яндекс ID</span>
                </a>
              )}
              {providers.telegram.enabled && providers.telegram.mode !== 'oidc' && providers.telegram.botUsername && (
                <div className="auth-tg-wrap">
                  <TelegramWidget
                    botUsername={providers.telegram.botUsername}
                    size="medium"
                    onAuth={user => {
                      void handleTelegram(user);
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export function App() {
  const office = useOffice();
  const {
    session,
    data,
    busy,
    error,
    notice,
    setNotice,
    sessions,
    run,
    select,
    external,
    isDoyleLive,
    prodMode,
    prodAuth,
    authChecked,
    prodLogin,
    prodLoginTelegram,
    prodAcceptInvite,
    prodLogout,
    updateProfile,
    setIdentities,
    waitingForTournament,
  } = office;
  const { prefs } = usePreferences();
  const [view, setView] = useState<View>();
  const [modal, setModal] = useState<Modal>();
  const [mobileMore, setMobileMore] = useState(false);
  const closeMobileMore = useCallback(() => setMobileMore(false), []);
  const [tournamentsPage, setTournamentsPage] = useState(1);
  const [marketingIntent, setMarketingIntent] = useState<{
    tab: MarketingSubTab;
    segment?: string;
  } | null>(null);

  const [oauthResult, setOAuthResult] = useState<OAuthResult | null>(() => {
    const params = new URLSearchParams(location.search);
    const errText = params.get('oauth_error');
    if (errText) return { kind: 'err', text: errText };
    const names: Record<string, string> = {
      'linked:vk': 'VK ID',
      'linked:yandex': 'Яндекс ID',
      'linked:telegram': 'Telegram',
    };
    const name = names[params.get('oauth') || ''];
    return typeof name === 'string' ? { kind: 'ok', text: `${name} успешно привязан к аккаунту` } : null;
  });

  const isBigGame = session?.club.id === BIGGAME_CLUB_ID;
  const memberRole = prodMode ? prodAuth?.role : undefined;
  const isOwner = !prodMode || memberRole === 'owner';
  const finances = isOwner;
  const canEditTournaments = canManageTournaments(prodMode, memberRole);

  // Живой пульс и счётчики для клуба BIG GAME (в других клубах отключены и не делают запросов)
  const bgEnabled = Boolean(session && isBigGame && session.role !== 'display' && session.role !== 'dealer');
  const bgState = useBigGameOverview(bgEnabled);
  const canBgChats = Boolean(bgState.overview?.actor.permissions.includes('chats'));
  const bgChatList = useChatList(bgEnabled && canBgChats);

  const allowedSections = useMemo(
    () => allowedOfficeSections({ isBigGame, prodMode, memberRole }),
    [isBigGame, prodMode, memberRole],
  );

  useEffect(() => {
    setTournamentsPage(1);
  }, [session?.club.id, isDoyleLive, prefs.tournamentsPerPage]);

  useEffect(() => {
    if (prodMode && authChecked && !prodAuth) setOAuthResult(null);
    if (!prodAuth || !oauthResult) return;
    const params = new URLSearchParams(location.search);
    if (!params.has('oauth') && !params.has('oauth_error')) return;
    params.delete('oauth');
    params.delete('oauth_error');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }, [prodMode, authChecked, prodAuth, oauthResult]);

  const profileControl = (
    <ProfileMenu
      prodMode={prodMode}
      prodAuth={prodAuth}
      oauthResult={prodAuth ? oauthResult : null}
      onDismissOAuthResult={() => setOAuthResult(null)}
      onLogout={
        prodMode && prodAuth
          ? () => {
              void prodLogout();
            }
          : undefined
      }
      onUpdateProfile={async patch => {
        await updateProfile(patch);
      }}
      onIdentitiesChange={setIdentities}
    />
  );

  const open = (next: Modal) => {
    setNotice('');
    setModal(next);
  };
  const admin = sessions.find(item => item.role === 'admin' && item.club.id === session?.club.id);

  if (prodMode && authChecked && ((!prodAuth && !error) || new URLSearchParams(location.search).has('invite'))) {
    return (
      <ProdAuthScreen
        busy={busy}
        onLogin={prodLogin}
        onLoginTelegram={prodLoginTelegram}
        onAcceptInvite={prodAcceptInvite}
      />
    );
  }

  const clubSelector = session && sessions.length > 1 && (
    <div className="club-switch">
      <label htmlFor="club">Рабочее пространство</label>
      <select
        id="club"
        aria-label="Рабочее пространство"
        value={session.club.id}
        disabled={busy}
        onChange={event => {
          const next = sessions.find(
            item => item.club.id === event.target.value && (prodMode || item.role === 'admin'),
          );
          if (next) {
            setView(undefined);
            setModal(undefined);
            void select(next);
          }
        }}
      >
        {sessions
          .filter(item => prodMode || item.role === 'admin')
          .map(item => (
            <option key={item.club.id} value={item.club.id}>
              {item.club.name}
            </option>
          ))}
      </select>
    </div>
  );

  const needsInitialSnapshot =
    !session ||
    session.role === 'display' ||
    (!waitingForTournament && !prodAuth?.doyleUnavailable && !data);

  if (!session || (needsInitialSnapshot && !data)) {
    return (
      <main className="standalone">
        <Brand />
        <h1>
          {error
            ? 'Не удалось открыть кабинет'
            : isDoyleLive
              ? 'Загружаем данные Дойла…'
              : 'Загружаем кабинет'}
        </h1>
        {error && (
          <>
            <p>{error}</p>
            {clubSelector}
            <div className="actions">
              {prodMode && !prodAuth && (
                <a className="button" href="/">
                  Открыть основной клуб
                </a>
              )}
              {prodMode && prodAuth && (
                <button className="button" onClick={() => void prodLogout()}>
                  Выйти
                </button>
              )}
              <button className="button" onClick={() => location.reload()}>
                Повторить
              </button>
            </div>
          </>
        )}
      </main>
    );
  }

  if (session.role === 'display') {
    return <Display key={data!.tournament.id} data={data!} error={error} />;
  }

  // Планшет дилера за конкретным столом (без бокового меню кабинета)
  const dealer = session.role === 'dealer';
  if (dealer) {
    return (
      <div className="shell dealer-shell">
        <header className="topbar">
          <Brand />
          {data && (
            <div className="top-context">
              <span>{session.club.name}</span>
              <ChevronRight size={14} />
              <span>Планшет дилера</span>
            </div>
          )}
          <div className="top-right">
            {prodMode ? (
              profileControl
            ) : (
              <button className="button" onClick={() => admin && select(admin)}>
                <ArrowLeft size={16} /> Кабинет
              </button>
            )}
          </div>
        </header>
        <main className="sheet account-sheet">
          {prodMode && clubSelector}
          {prodMode ? (
            data ? (
              <StaffTournament
                key={data.club.id}
                data={data}
                tableNo={session.table}
                busy={busy}
                run={run}
                setId={id => {
                  office.setId(id);
                  setModal(undefined);
                }}
                open={open}
              />
            ) : (
              <Heading
                title={error || (waitingForTournament ? 'Нет доступных турниров' : 'Загружаем турнир…')}
                subtitle={session.club.name}
              />
            )
          ) : !data!.config.seating ? (
            <Heading title="Рассадка отключена" subtitle={data!.tournament.name} />
          ) : (
            <>
              <Heading
                title={'Стол ' + pad(session.table!)}
                subtitle={data!.tournament.name + ' · ' + data!.club.name}
                state={<State tournament={data!.tournament} />}
              />
              <div className="dealer-content">
                <div className="panel roster">
                  <div className="panel-head">
                    <h2>Игроки стола</h2>
                    <span className="count">{data!.entries.filter(item => item.status === 'active').length} в игре</span>
                  </div>
                  {data!.entries.length ? (
                    data!.entries
                      .slice()
                      .sort((a, b) => (a.seatNo ?? 99) - (b.seatNo ?? 99))
                      .map(entry => (
                        <div className="person-row dealer-row" key={entry.playerId}>
                          <Person
                            name={entry.name}
                            nickname={entry.nickname}
                            detail={
                              entry.status === 'out'
                                ? 'Вылетел · Реэнтри ' + entry.reentries
                                : 'Место ' + entry.seatNo + (entry.confirmed ? ' · На месте' : '')
                            }
                          />
                          {data!.tournament.state === 'live' && (
                            <div className="actions">
                              {entry.status === 'active' && !entry.confirmed && (
                                <button
                                  className="button"
                                  disabled={busy}
                                  onClick={() => run({ type: 'confirmSeat', playerId: entry.playerId })}
                                >
                                  На месте
                                </button>
                              )}
                              <button
                                className="button"
                                disabled={busy}
                                onClick={() =>
                                  open(
                                    entry.status === 'out'
                                      ? {
                                          mode: 'confirm',
                                          title: 'Оформить реэнтри?',
                                          message:
                                            entry.name +
                                            ' · ' +
                                            money(data!.config.reentryFee) +
                                            '. Игрок вернётся в очередь на рассадку.',
                                          label: 'Оформить реэнтри',
                                          action: { type: 'reenter', playerId: entry.playerId },
                                        }
                                      : bustModal(entry, data!),
                                  )
                                }
                              >
                                {entry.status === 'out' ? 'Реэнтри' : 'Вылет'}
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                  ) : (
                    <p className="empty">За столом пока нет игроков</p>
                  )}
                </div>
                <div className="panel timer-panel">
                  <div className="timer-title">
                    <Clock3 size={17} />
                    <h2>Таймер турнира</h2>
                  </div>
                  <Timer data={data!} />
                </div>
              </div>
            </>
          )}
        </main>
        {data && modal && (
          <Dialog
            modal={modal}
            data={data}
            finances={finances}
            run={run}
            close={() => setModal(undefined)}
            busy={busy}
            notice={notice}
            change={open}
          />
        )}
        {notice && !modal && (
          <div className="toast" role="status">
            {notice}
            <button aria-label="Скрыть сообщение" onClick={() => setNotice('')}>
              <X size={17} />
            </button>
          </div>
        )}
      </div>
    );
  }

  // Единый рабочий кабинет для владельца, управляющего, маркетолога, консьержа и флора
  const floorDesk = session.role === 'floor';
  const fallbackSection = defaultOfficeSection({
    isBigGame,
    prodMode,
    memberRole,
    preferredStart: prefs.startView,
  });

  const requestedView: View =
    view ??
    (!isBigGame && prefs.startView === 'live' && allowedSections.includes('tournaments') && data
      ? 'live'
      : fallbackSection);

  const requestedSection = sectionOfView(requestedView);
  const safeView: View = allowedSections.includes(requestedSection) ? requestedView : fallbackSection;

  const screen: View =
    safeView === 'live' && data?.tournament.state === 'draft'
      ? 'edit'
      : (safeView === 'live' || safeView === 'edit' || safeView === 'week') && !data
        ? 'tournaments'
        : (safeView === 'create' || safeView === 'edit' || safeView === 'week') && !canEditTournaments
          ? 'tournaments'
          : safeView;

  const activeSection = sectionOfView(screen);

  function navigate(next: View) {
    setView(next);
    setMobileMore(false);
    window.scrollTo(0, 0);
  }

  function openMarketingBroadcast(segment: string) {
    if (allowedSections.includes('bg-marketing')) {
      setMarketingIntent({ tab: 'broadcasts', segment });
      navigate('bg-marketing');
    }
  }

  const isMarketerFeedbackOnly = isBigGame && memberRole === 'marketer' && !canBgChats;

  const catalog: Record<OfficeSectionId, Omit<SidebarNavEntry, 'id'>> = {
    'bg-overview': {
      group: 'operations',
      label: 'Сводка дня',
      mobileLabel: 'Сводка',
      Icon: Activity,
    },
    'bg-hall': {
      group: 'operations',
      label: 'Ресепшен и зал',
      mobileLabel: 'Зал и QR',
      Icon: QrCode,
      badge: bgState.hallPendingCount > 0 ? bgState.hallPendingCount : undefined,
    },
    tournaments: {
      group: 'operations',
      label: 'Турниры',
      mobileLabel: 'Турниры',
      Icon: LayoutGrid,
    },
    'bg-chats': {
      group: 'operations',
      label: isMarketerFeedbackOnly ? 'Отзывы гостей' : 'Чаты и отзывы',
      mobileLabel: isMarketerFeedbackOnly ? 'Отзывы' : 'Чаты',
      Icon: isMarketerFeedbackOnly ? Star : MessageSquare,
      badge: bgChatList.unread > 0 ? bgChatList.unread : undefined,
    },
    crm: {
      group: 'growth',
      label: isBigGame ? 'Гости и CRM' : 'CRM клуба',
      mobileLabel: isBigGame ? 'Гости' : 'CRM',
      Icon: UsersRound,
    },
    'bg-marketing': {
      group: 'growth',
      label: 'Маркетинг',
      mobileLabel: 'Маркетинг',
      Icon: Megaphone,
    },
    finance: {
      group: 'management',
      label: isBigGame ? 'Финансы и касса' : 'Финансы',
      mobileLabel: 'Финансы',
      Icon: Wallet,
    },
    rating: {
      group: 'management',
      label: isBigGame ? 'Рейтинг и награды' : 'Рейтинг',
      mobileLabel: 'Рейтинг',
      Icon: Trophy,
    },
    'bg-app': {
      group: 'management',
      label: 'Приложение клуба',
      mobileLabel: 'Приложение',
      Icon: Smartphone,
    },
    accounts: {
      group: 'management',
      label: isBigGame ? 'Команда и аудит' : 'Учётные записи',
      mobileLabel: isBigGame ? 'Команда' : 'Доступы',
      Icon: UserRoundCog,
    },
  };

  const navEntries: SidebarNavEntry[] = allowedSections.map(secId => ({
    id: secId,
    ...catalog[secId],
  }));

  const groupedNav = (['operations', 'growth', 'management'] as const)
    .map(groupId => ({
      groupId,
      title: navGroupLabels[groupId],
      items: navEntries.filter(item => item.group === groupId),
    }))
    .filter(g => g.items.length > 0);

  const breadcrumb = catalog[activeSection]?.label ?? 'Турниры';

  // Мобильный таббар: не более 4 кнопок (если разделов > 4, показываем 3 основных + «Ещё»)
  const primaryMobileEntries = navEntries.length <= 4 ? navEntries : navEntries.slice(0, 3);
  const overflowMobileEntries = navEntries.length <= 4 ? [] : navEntries.slice(3);
  const overflowActive = overflowMobileEntries.some(item => item.id === activeSection);
  const overflowBadge = overflowMobileEntries.reduce((sum, item) => sum + (item.badge ?? 0), 0);

  const perPage = prefs.tournamentsPerPage;
  const scheduleList = data?.schedule ?? [];
  const totalTournaments = scheduleList.length;
  const totalPages = Math.max(1, Math.ceil(totalTournaments / perPage));
  const safePage = Math.min(tournamentsPage, totalPages);
  const pageStart = (safePage - 1) * perPage;
  const visibleTournaments = scheduleList.slice(pageStart, pageStart + perPage);
  const pageEnd = Math.min(totalTournaments, pageStart + visibleTournaments.length);

  function goToPage(nextPage: number) {
    setTournamentsPage(Math.min(Math.max(1, nextPage), totalPages));
    window.scrollTo({ top: 0, behavior: prefs.reducedMotion ? 'auto' : 'smooth' });
  }

  return (
    <div className={isBigGame ? 'shell admin-shell bg-shell' : 'shell admin-shell'}>
      <header className="topbar">
        <Brand />
        <div className="top-context">
          <span>{session.club.name}</span>
          <ChevronRight size={14} />
          <span>{breadcrumb}</span>
        </div>
        <div className="top-right">{profileControl}</div>
      </header>

      <aside className="sidebar">
        {clubSelector}
        {isBigGame ? (
          <nav className="sidebar-groups" aria-label="Разделы клуба">
            {groupedNav.map(group => (
              <div className="sidebar-group" key={group.groupId}>
                <span className="sidebar-group-label">{group.title}</span>
                <div className="sidebar-group-items">
                  {group.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      className={activeSection === item.id ? 'selected' : ''}
                      onClick={() => navigate(item.id)}
                    >
                      <item.Icon size={18} />
                      <span className="sidebar-item-label">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <b className="nav-badge accent" aria-label={`Активных событий: ${item.badge}`}>
                          {item.badge}
                        </b>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        ) : (
          <nav aria-label="Разделы клуба">
            {navEntries.map(item => (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                className={activeSection === item.id ? 'selected' : ''}
                onClick={() => navigate(item.id)}
              >
                <item.Icon size={18} />
                <span className="sidebar-item-label">{item.label}</span>
              </button>
            ))}
          </nav>
        )}

        <div className="sidebar-bottom">
          {prodMode && prodAuth ? (
            <div className="sidebar-conn">
              <div>
                <strong>{session.club.name}</strong>
                <small>{session.club.venue}</small>
              </div>
            </div>
          ) : (
            <div className="sidebar-conn">
              <div>
                <strong>Демо-кабинет</strong>
                <small>Локальные данные</small>
              </div>
            </div>
          )}
        </div>
      </aside>

      <main className="sheet">
        {error && !waitingForTournament && (
          <p className="alert" role="status">
            Связь прервана. Показано последнее состояние.
          </p>
        )}

        {screen === 'bg-overview' && isBigGame && (
          <Suspense fallback={<Heading title="Сводка дня" subtitle="Загружаем данные…" />}>
            <BigGameOverviewScreen
              key={session.club.id}
              club={session.club}
              state={bgState}
              unreadChats={bgChatList.unread}
              allowedSections={allowedSections}
              onNavigate={sec => navigate(sec)}
            />
          </Suspense>
        )}

        {screen === 'bg-hall' && isBigGame && (
          <Suspense fallback={<Heading title="Ресепшен и зал" subtitle="Загружаем очередь…" />}>
            <BigGameHallScreen key={session.club.id} club={session.club} state={bgState} />
          </Suspense>
        )}

        {screen === 'bg-chats' && isBigGame && (
          <Suspense fallback={<Heading title="Чаты и отзывы" subtitle="Загружаем сообщения…" />}>
            <BigGameCommsScreen
              key={session.club.id}
              club={session.club}
              state={bgState}
              chatList={bgChatList}
            />
          </Suspense>
        )}

        {screen === 'bg-marketing' && isBigGame && (
          <Suspense fallback={<Heading title="Маркетинг" subtitle="Загружаем модуль…" />}>
            <BigGameMarketingScreen
              key={session.club.id}
              club={session.club}
              state={bgState}
              initialTab={marketingIntent?.tab}
              initialBroadcastSegment={marketingIntent?.segment}
              onInitialConsumed={() => setMarketingIntent(null)}
            />
          </Suspense>
        )}

        {screen === 'bg-app' && isBigGame && (
          <Suspense fallback={<Heading title="Приложение клуба" subtitle="Загружаем контент…" />}>
            <BigGameAppSettingsScreen key={session.club.id} club={session.club} state={bgState} />
          </Suspense>
        )}

        {screen === 'tournaments' && (
          prodAuth?.doyleUnavailable ? (
            <>
              <Heading title="Турниры" subtitle={session.club.name} />
              <p className="alert" role="status">
                Для вашей учётной записи доступ к турнирам Doyle ещё не настроен.
              </p>
            </>
          ) : floorDesk ? (
            data ? (
              <StaffTournament
                key={data.club.id}
                data={data}
                tableNo={session.table}
                busy={busy}
                run={run}
                setId={id => {
                  office.setId(id);
                  setModal(undefined);
                }}
                open={open}
              />
            ) : (
              <Heading
                title={waitingForTournament ? 'Нет активных турниров' : 'Загружаем турнир…'}
                subtitle={session.club.name}
              />
            )
          ) : !data ? (
            <>
              <Heading
                title="Турниры"
                subtitle={session.club.name}
                actions={
                  canEditTournaments ? (
                    <button className="button primary" disabled={busy} onClick={() => navigate('create')}>
                      <Plus size={17} /> Создать турнир
                    </button>
                  ) : undefined
                }
              />
              <p className="empty">В расписании клуба пока нет турниров.</p>
            </>
          ) : (
            <>
              <Heading
                title="Турниры"
                subtitle={session.club.name}
                actions={
                  canEditTournaments && (!isDoyleLive || prodAuth?.doyleWrite) ? (
                    <>
                      {!isDoyleLive && (
                        <a className="button" href={scheduleHref(data.club.id)} target="_blank" rel="noreferrer">
                          Расписание клуба <ExternalLink size={15} />
                        </a>
                      )}
                      <button
                        className="button"
                        disabled={busy}
                        onClick={() => {
                          setNotice('');
                          navigate('week');
                        }}
                      >
                        <CalendarPlus size={17} /> Создать неделю
                      </button>
                      <button
                        className="button primary"
                        disabled={busy}
                        onClick={() => {
                          setNotice('');
                          navigate('create');
                        }}
                      >
                        <Plus size={17} /> Создать турнир
                      </button>
                    </>
                  ) : undefined
                }
              />
              <section className="panel schedule" aria-label="Список турниров">
                {visibleTournaments.length ? (
                  visibleTournaments.map(item => (
                    <button
                      className="schedule-row"
                      key={item.id}
                      disabled={busy}
                      onClick={() => {
                        office.setId(item.id);
                        navigate('live');
                      }}
                    >
                      <span>
                        <strong>{item.name}</strong>
                        <small>{startLabel(item.startsAt)}</small>
                      </span>
                      <State tournament={item} />
                      <ChevronRight size={17} />
                    </button>
                  ))
                ) : (
                  <p className="empty">Турниров пока нет</p>
                )}
              </section>
              {totalPages > 1 && (
                <div className="pagination" role="navigation" aria-label="Страницы списка турниров">
                  <span className="pagination-info">
                    Показано {pageStart + 1}–{pageEnd} из {totalTournaments}
                  </span>
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="pagination-nav"
                      disabled={safePage <= 1}
                      aria-label="Предыдущая страница"
                      onClick={() => goToPage(safePage - 1)}
                    >
                      <ChevronLeft size={15} /> Назад
                    </button>
                    <div className="pagination-pages">
                      {buildPageNumbers(safePage, totalPages).map((entry, idx) =>
                        entry === 'ellipsis' ? (
                          <span key={'e' + idx} className="pagination-ellipsis" aria-hidden="true">
                            …
                          </span>
                        ) : (
                          <button
                            key={entry}
                            type="button"
                            className={'pagination-page' + (entry === safePage ? ' active' : '')}
                            aria-current={entry === safePage ? 'page' : undefined}
                            onClick={() => goToPage(entry)}
                          >
                            {entry}
                          </button>
                        ),
                      )}
                    </div>
                    <button
                      type="button"
                      className="pagination-nav"
                      disabled={safePage >= totalPages}
                      aria-label="Следующая страница"
                      onClick={() => goToPage(safePage + 1)}
                    >
                      Вперёд <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )
        )}

        {screen === 'week' && data && (
          <TournamentWeek key={data.club.id} data={data} busy={busy} run={run} back={() => navigate('tournaments')} />
        )}

        {(screen === 'create' || screen === 'edit') && (
          <TournamentEditor
            key={screen + (data?.tournament.id ?? 'new')}
            data={data ?? { club: session.club, presets: [], ratingPresets: [] }}
            creating={screen === 'create'}
            busy={busy}
            run={run}
            back={() => navigate(screen === 'create' || !data || data.tournament.state === 'draft' ? 'tournaments' : 'live')}
            created={() => navigate('live')}
            published={() => navigate('live')}
          />
        )}

        {screen === 'live' && data && (
          floorDesk ? (
            <StaffTournament
              key={data.club.id}
              data={data}
              tableNo={session.table}
              busy={busy}
              run={run}
              setId={id => {
                office.setId(id);
                setModal(undefined);
              }}
              open={open}
            />
          ) : (
            <Live
              key={data.tournament.id}
              data={data}
              busy={busy}
              run={run}
              external={external}
              open={open}
              exportPayments={office.exportPayments}
              finances={finances}
              nativeDealer={prodMode}
              back={() => navigate('tournaments')}
              edit={() => {
                setNotice('');
                navigate('edit');
              }}
              crm={() => navigate('crm')}
            />
          )
        )}

        {screen === 'accounts' && (
          <ClubAccounts
            key={session.club.id}
            club={session.club}
            canManageAccounts={isOwner}
            bigGameState={isBigGame ? bgState : undefined}
          />
        )}

        {screen === 'crm' && (
          <Crm
            key={session.club.id}
            data={data}
            club={session.club}
            memberRole={memberRole}
            run={run}
            busy={busy}
            open={open}
            onOpenMarketingBroadcast={openMarketingBroadcast}
          />
        )}

        {screen === 'rating' && (
          isBigGame ? (
            <Suspense fallback={<Heading title="Рейтинг и награды" subtitle="Загружаем сезоны…" />}>
              <BigGameRatingScreen
                key={session.club.id}
                club={session.club}
                data={data}
                busy={busy}
                run={run}
                state={bgState}
              />
            </Suspense>
          ) : data ? (
            <RatingStudio key={data.club.id} data={data} busy={busy} run={run} />
          ) : (
            <>
              <Heading title="Рейтинг" subtitle={session.club.name} />
              <p className="empty">Создайте первый турнир, чтобы настроить клубные макеты рейтинга.</p>
            </>
          )
        )}

        {screen === 'finance' && (
          isBigGame ? (
            <Suspense fallback={<Heading title="Финансы и касса" subtitle="Загружаем данные…" />}>
              <BigGameFinanceScreen
                key={session.club.id}
                club={session.club}
                data={data}
                canTournamentFinance={finances}
                exportPayments={office.exportPayments}
                openTournament={id => {
                  office.setId(id);
                  navigate('live');
                }}
                onChanged={bgState.refresh}
              />
            </Suspense>
          ) : data ? (
            <ClubFinance
              key={data.club.id}
              data={data}
              exportPayments={office.exportPayments}
              openTournament={id => {
                office.setId(id);
                navigate('live');
              }}
            />
          ) : (
            <>
              <Heading title="Финансы клуба" subtitle={session.club.name} />
              <p className="empty">Нет данных по турнирам.</p>
            </>
          )
        )}
      </main>

      {(screen !== 'live' || floorDesk) && (
        <>
          <MobileNav
            label="Разделы клуба"
            busy={busy}
            items={[
              ...primaryMobileEntries.map(entry => ({
                label: entry.mobileLabel,
                Icon: entry.Icon,
                action: () => navigate(entry.id),
                active: activeSection === entry.id,
                badge: entry.badge,
              })),
              ...(overflowMobileEntries.length > 0
                ? [
                    {
                      label: 'Ещё',
                      Icon: Ellipsis,
                      action: () => setMobileMore(true),
                      active: overflowActive,
                      expanded: mobileMore,
                      badge: overflowBadge > 0 ? overflowBadge : undefined,
                    },
                  ]
                : []),
            ]}
          />
          {mobileMore && overflowMobileEntries.length > 0 && (
            <MobileSections close={closeMobileMore}>
              {groupedNav.map(group => (
                <div className="mobile-section-group" key={group.groupId}>
                  {isBigGame && <span className="mobile-group-title">{group.title}</span>}
                  {group.items.map(entry => (
                    <MobileSection
                      key={entry.id}
                      label={entry.label}
                      Icon={entry.Icon}
                      badge={entry.badge}
                      active={activeSection === entry.id}
                      action={() => navigate(entry.id)}
                    />
                  ))}
                </div>
              ))}
            </MobileSections>
          )}
        </>
      )}

      {data && modal && (
        <Dialog
          modal={modal}
          data={data}
          finances={finances}
          run={run}
          close={() => setModal(undefined)}
          busy={busy}
          notice={notice}
          change={open}
        />
      )}

      {notice && !modal && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="Скрыть сообщение" onClick={() => setNotice('')}>
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
