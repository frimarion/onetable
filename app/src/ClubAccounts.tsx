import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  roleDescriptions,
  roleLabels,
  type ClubAccounts as AccountList,
  type MemberRole,
  type StaffRole,
} from '../shared/access';
import type { Club } from '../shared/model';
import { BIGGAME_CLUB_ID } from '../shared/workspace';
import { request } from './api';
import {
  formatAuditAction,
  permissionRuLabels,
  type useBigGameOverview,
} from './biggame/useBigGameOverview';
import { Heading } from './widgets';

const expiry = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow' });
const auditTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});

type Removal = { id: string; name: string } | { email: string; name: string };
type TeamTab = 'team' | 'audit';

export function ClubAccounts({
  club,
  canManageAccounts = true,
  bigGameState,
  onSynced,
}: {
  club: Club;
  canManageAccounts?: boolean;
  bigGameState?: ReturnType<typeof useBigGameOverview>;
  onSynced?: () => void;
}) {
  const isBigGame = club.id === BIGGAME_CLUB_ID;
  const [tab, setTab] = useState<TeamTab>(canManageAccounts ? 'team' : 'audit');
  const activeTab: TeamTab = !isBigGame ? 'team' : tab;

  const [list, setList] = useState<AccountList>();
  const [role, setRole] = useState<StaffRole>('admin');
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [removal, setRemoval] = useState<Removal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const [auditFilter, setAuditFilter] = useState<string>('all');

  const report = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : 'Не удалось сохранить изменения');

  useEffect(() => {
    if (!canManageAccounts) return;
    const controller = new AbortController();
    request<AccountList>('/api/auth/accounts', { signal: controller.signal })
      .then(setList)
      .catch(reason => {
        if (!controller.signal.aborted) report(reason);
      });
    return () => controller.abort();
  }, [canManageAccounts]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    setCopied(false);
    setLink('');
    try {
      const invitation = await request<{ token: string }>('/api/auth/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fields.get('email'),
          role,
          tableNo: role === 'dealer' ? Number(fields.get('table')) : null,
        }),
      });
      setLink(location.origin + '/?' + new URLSearchParams({ invite: invitation.token }));
      form.reset();
      setList(await request<AccountList>('/api/auth/accounts'));
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  }

  async function remove(target: Removal) {
    setBusy(true);
    setError('');
    try {
      await request('/api/auth/accounts', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify('id' in target ? { id: target.id } : { email: target.email }),
      });
      setRemoval(undefined);
      setLink('');
      setList(await request<AccountList>('/api/auth/accounts'));
    } catch (reason) {
      report(reason);
    } finally {
      setBusy(false);
    }
  }

  async function handleManualSync() {
    if (!bigGameState) return;
    setError('');
    setSyncNotice('');
    try {
      const msg = await bigGameState.syncGuests();
      setSyncNotice(msg);
      onSynced?.();
    } catch (reason) {
      report(reason);
    }
  }

  const overview = bigGameState?.overview;
  const canSync = Boolean(overview?.actor.permissions.includes('sync'));
  const canAudit = Boolean(overview?.actor.permissions.includes('audit'));
  const auditRows = (overview?.recentAudit ?? []).filter(entry => {
    if (auditFilter === 'all') return true;
    return entry.action.startsWith(auditFilter + '.');
  });

  return (
    <div className="crm-stack">
      <Heading
        title={isBigGame ? 'Команда и аудит' : 'Учётные записи'}
        subtitle={
          isBigGame
            ? `${club.name} · Доступы сотрудников по ролям, журнал действий и статус синхронизации 152-ФЗ`
            : club.name
        }
      />

      {(error || bigGameState?.error) && <p className="alert" role="alert">{error || bigGameState?.error}</p>}
      {syncNotice && <p className="alert" role="status">{syncNotice}</p>}

      {isBigGame && (
        <div className="tabs" aria-label="Разделы управления командой и аудитом">
          <button type="button" aria-pressed={activeTab === 'team'} onClick={() => setTab('team')}>
            {canManageAccounts ? 'Сотрудники и роли' : 'Матрица ролей'}
            {list && <span>{list.members.length}</span>}
          </button>
          <button type="button" aria-pressed={activeTab === 'audit'} onClick={() => setTab('audit')}>
            Журнал аудита и 152-ФЗ
            {canAudit && (overview?.recentAudit.length ?? 0) > 0 && <span>{overview?.recentAudit.length}</span>}
          </button>
        </div>
      )}

      {activeTab === 'team' && (
        <>
          {canManageAccounts && (
            <section className="panel admin-pane">
              <h2>Добавить сотрудника</h2>
              <form className="admin-form" onSubmit={invite}>
                <div className="fields-grid">
                  <label>
                    Email
                    <input name="email" type="email" maxLength={254} required disabled={busy} placeholder="staff@club.ru" />
                  </label>
                  <label>
                    Роль
                    <select value={role} onChange={event => setRole(event.target.value as StaffRole)} disabled={busy}>
                      <option value="admin">{roleLabels.admin}</option>
                      {isBigGame && (
                        <>
                          <option value="marketer">{roleLabels.marketer}</option>
                          <option value="concierge">{roleLabels.concierge}</option>
                        </>
                      )}
                      <option value="floor">{roleLabels.floor}</option>
                      <option value="dealer">{roleLabels.dealer}</option>
                    </select>
                  </label>
                  {role === 'dealer' && (
                    <label>
                      Номер стола
                      <input name="table" type="number" min={1} max={20} required disabled={busy} />
                    </label>
                  )}
                </div>
                <p className="muted bg-role-hint">
                  <strong>{roleLabels[role]}:</strong> {roleDescriptions[role]}
                </p>
                <button className="button primary" disabled={busy}>Создать приглашение</button>
                {link && (
                  <label>
                    Одноразовая ссылка на 24 часа
                    <input readOnly value={link} onFocus={event => event.currentTarget.select()} />
                  </label>
                )}
                {link && (
                  <button
                    className="button"
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        setCopied(true);
                      } catch {
                        setError('Выделите ссылку и скопируйте её вручную');
                      }
                    }}
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? 'Скопировано' : 'Копировать ссылку'}
                  </button>
                )}
              </form>
            </section>
          )}

          {canManageAccounts && list && (
            <>
              <section className="panel roster" style={{ marginTop: 0 }}>
                <div className="panel-head">
                  <h2>Сотрудники клуба</h2>
                  <span className="count">{list.members.length}</span>
                </div>
                {list.members.map(member => (
                  <div className="person-row account-row" key={member.id}>
                    <span>
                      <strong>{member.name || member.email}</strong>
                      <small>
                        {member.email} · {roleLabels[member.role]}
                        {member.tableNo ? ' · Стол ' + member.tableNo : ''}
                      </small>
                    </span>
                    {member.role !== 'owner' && (
                      <button
                        className="button compact"
                        type="button"
                        disabled={busy}
                        onClick={() => setRemoval({ id: member.id, name: member.name || member.email })}
                      >
                        <Trash2 size={15} /> Удалить доступ
                      </button>
                    )}
                  </div>
                ))}
              </section>

              {list.invitations.length > 0 && (
                <section className="panel roster" style={{ marginTop: 0 }}>
                  <div className="panel-head">
                    <h2>Ожидают активации</h2>
                    <span className="count">{list.invitations.length}</span>
                  </div>
                  {list.invitations.map(invitation => (
                    <div className="person-row account-row" key={invitation.email}>
                      <span>
                        <strong>{invitation.email}</strong>
                        <small>
                          {roleLabels[invitation.role]}
                          {invitation.tableNo ? ' · Стол ' + invitation.tableNo : ''} · До {expiry.format(invitation.expiresAt)} МСК
                        </small>
                      </span>
                      <button
                        className="button compact"
                        type="button"
                        disabled={busy}
                        onClick={() => setRemoval({ email: invitation.email, name: invitation.email })}
                      >
                        Отозвать ссылку
                      </button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}

          {isBigGame && overview && (
            <section className="panel crm-panel" aria-label="Матрица ролей сотрудников BIG GAME">
              <div className="panel-head">
                <h2>Матрица прав ролей в клубе BIG GAME</h2>
                <span className="count">{overview.roleCatalog.length}</span>
              </div>
              <div className="crm-panel-body crm-stack">
                {overview.roleCatalog.map(roleItem => (
                  <div key={roleItem.id} className="crm-bar-row">
                    <div className="crm-bar-head">
                      <strong>
                        {roleItem.label}
                        {overview.actor.role === roleItem.id ? ' (ваша роль)' : ''}
                      </strong>
                      <span className="muted">{roleItem.permissions.length} разд.</span>
                    </div>
                    <small className="muted">
                      {roleDescriptions[roleItem.id as MemberRole]
                        ? `${roleDescriptions[roleItem.id as MemberRole]} · `
                        : ''}
                      Права: {roleItem.permissions.map(p => permissionRuLabels[p] || p).join(' · ')}
                    </small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {activeTab === 'audit' && isBigGame && (
        <div className="crm-stack">
          {overview && (
            <section className="panel crm-bot-banner" aria-label="Статус 152-ФЗ и синхронизации БД">
              <div className="crm-bot-status">
                <ShieldCheck size={18} />
                <div>
                  <strong>Контур 152-ФЗ и двусторонняя синхронизация с приложением</strong>
                  <small className="muted">
                    AES-256-GCM + слепые HMAC-индексы · Outbox доставлено: {overview.outbox.delivered}, в очереди:{' '}
                    {overview.outbox.pending}
                    {overview.outbox.retryable > 0 ? `, повтор: ${overview.outbox.retryable}` : ''}
                  </small>
                </div>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="button compact"
                  disabled={bigGameState?.loading}
                  onClick={() => bigGameState?.refresh()}
                >
                  <RefreshCw size={14} /> Обновить
                </button>
                {canSync && (
                  <button
                    type="button"
                    className="button compact"
                    disabled={bigGameState?.syncing || bigGameState?.loading}
                    onClick={() => void handleManualSync()}
                  >
                    {bigGameState?.syncing ? 'Синхронизация…' : 'Сверить базу гостей с CRM'}
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="panel crm-panel" aria-label="Журнал действий сотрудников">
            <div className="panel-head">
              <h2>Журнал действий сотрудников</h2>
              <div className="crm-filters">
                <select
                  aria-label="Категория событий аудита"
                  value={auditFilter}
                  onChange={e => setAuditFilter(e.target.value)}
                >
                  <option value="all">Все события</option>
                  <option value="reception">Ресепшен и вход</option>
                  <option value="hall">Зал и Lounge</option>
                  <option value="finance">Касса и депозиты</option>
                  <option value="crm">Экспорт и синхронизация</option>
                </select>
              </div>
            </div>
            <div className="crm-panel-body">
              {!canAudit ? (
                <p className="empty">Просмотр полного журнала аудита доступен владельцу и управляющему клуба</p>
              ) : auditRows.length ? (
                <ul className="journal" style={{ padding: 0 }}>
                  {auditRows.map(entry => (
                    <li key={entry.id}>
                      <i />
                      <div>
                        <strong>
                          {formatAuditAction(entry.action)}
                          {entry.targetId ? ` · ${entry.targetId}` : ''}
                        </strong>
                        <small>
                          {entry.actorId || entry.actorType} · {auditTimeFmt.format(entry.createdAt)} МСК
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">Записей в журнале по выбранному фильтру пока нет</p>
              )}
            </div>
          </section>
        </div>
      )}

      {removal && (
        <div className="backdrop">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="account-removal">
            <div className="dialog-body admin-form">
              <h2 id="account-removal">
                {'id' in removal ? 'Удалить доступ к клубу?' : 'Отозвать приглашение?'}
              </h2>
              <p>{removal.name}</p>
              {error && <p className="alert" role="alert">{error}</p>}
              <div className="actions">
                <button className="button" disabled={busy} onClick={() => setRemoval(undefined)}>
                  Отмена
                </button>
                <button className="button primary" disabled={busy} onClick={() => void remove(removal)}>
                  Подтвердить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
