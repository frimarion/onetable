import { useEffect, useState } from 'react';
import { request } from '../api';

type Settings = { url: string; audience: 'registered' | 'visited'; opens: number };
const endpoint = '/api/biggame/marketing/community';

export function CommunitySettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<Settings>(endpoint, { signal: controller.signal }).then(setSettings).catch(e => {
      if (!controller.signal.aborted) setError(String(e));
    });
    return () => controller.abort();
  }, []);
  return <section className="panel crm-panel">
    <div className="panel-head"><h3>Private Community</h3></div>
    <div className="crm-panel-body">
      {error && <p role="alert" className="alert">{error}</p>}
      {!settings && !error && <p role="status">Загружаем настройки…</p>}
      {settings && <form className="admin-form" onChange={() => setSaved(false)} onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        setBusy(true); setError(''); setSaved(false);
        try {
          await request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: settings.url.trim(), audience: settings.audience }) });
          setSaved(true);
        } catch (e) { setError(String(e)); } finally { setBusy(false); }
      }}>
        <label>Пригласительная ссылка Telegram<input type="url" placeholder="https://t.me/+…" value={settings.url}
          disabled={busy} onChange={e => setSettings({ ...settings, url: e.target.value })} /></label>
        <small className="muted">Очистите поле, чтобы закрыть приглашение в приложении.</small>
        <label>Кому доступна ссылка<select value={settings.audience} disabled={busy}
          onChange={e => setSettings({ ...settings, audience: e.target.value as Settings['audience'] })}>
          <option value="registered">Всем зарегистрированным игрокам</option><option value="visited">После первого визита в клуб</option>
        </select></label>
        <small className="muted">Переходы из приложения за всё время · {settings.opens}</small>
        <div><button className="button primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button></div>
        {saved && <p role="status">Настройки сохранены</p>}
      </form>}
    </div>
  </section>;
}
