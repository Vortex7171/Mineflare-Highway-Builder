import { useEffect, useMemo, useState } from 'react';
import type { AppSettings, DeviceCodeInfo, LogEntry, PreviewReport, PublicSettings, RuntimeSnapshot } from '../../shared/types';

const initialSettings: AppSettings = {
  host: '',
  port: 25565,
  version: '26.3',
  username: 'VortexsPaver',
  authMode: 'offline',
  autoServerLogin: true,
  builder: {
    enabled: false, dryRun: true, mode: 'dig', width: 5, height: 4, floorMode: 'replace',
    railings: true, mineAboveRailings: true, useThmSpeed: true, highwaySpeed: 6,
    blocksPerTick: 9, placeRange: 5.4, packetPlacement: false,
    diggingMaterials: ['minecraft:netherrack', 'minecraft:basalt', 'minecraft:blackstone', 'minecraft:soul_soil'],
    pavingMaterials: ['minecraft:netherrack', 'minecraft:basalt', 'minecraft:blackstone', 'minecraft:soul_soil'],
    foodRestock: true, foodItems: ['minecraft:enchanted_golden_apple'], kitbotRestock: true,
    enderChestRestockAmount: 1, pickaxeRestockAmount: 3, restockSourceOrder: 'kitbot-first',
  },
};

const initialRuntime: RuntimeSnapshot = {
  connection: 'disconnected', serverAuth: 'not-checked', username: '', host: '',
  position: null, lastError: null, updatedAt: Date.now(),
};

function positionText(position: RuntimeSnapshot['position']): string {
  if (!position) return 'Waiting for spawn';
  return `${position.x.toFixed(1)}, ${position.y.toFixed(1)}, ${position.z.toFixed(1)}`;
}

function timeText(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [publicSettings, setPublicSettings] = useState<PublicSettings | null>(null);
  const [runtime, setRuntime] = useState<RuntimeSnapshot>(initialRuntime);
  const [activeTab, setActiveTab] = useState<'overview' | 'connection' | 'builder'>('overview');
  const [serverPassword, setServerPassword] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [deviceCode, setDeviceCode] = useState<DeviceCodeInfo | null>(null);
  const [preview, setPreview] = useState<PreviewReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    window.mineflare.loadSettings().then((saved) => {
      if (!mounted) return;
      setPublicSettings(saved);
      const { hasSavedServerPassword: _hasPassword, secureVaultAvailable: _secure, ...appSettings } = saved;
      setSettings(appSettings);
    }).catch(() => setError('Could not load local settings.'));
    const offStatus = window.mineflare.onStatus(setRuntime);
    const offLog = window.mineflare.onLog((entry) => setLogs((current) => [entry, ...current].slice(0, 120)));
    const offCode = window.mineflare.onDeviceCode(setDeviceCode);
    return () => { mounted = false; offStatus(); offLog(); offCode(); };
  }, []);

  const connected = runtime.connection === 'connected';
  const connectionLabel = useMemo(() => {
    if (runtime.connection === 'connecting') return 'Connecting';
    if (runtime.connection === 'connected') return 'Connected';
    if (runtime.connection === 'error') return 'Connection error';
    return 'Disconnected';
  }, [runtime.connection]);

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function updateBuilder<K extends keyof AppSettings['builder']>(key: K, value: AppSettings['builder'][K]) {
    setSettings((current) => ({ ...current, builder: { ...current.builder, [key]: value } }));
  }

  async function save() {
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await window.mineflare.saveSettings(settings, serverPassword || undefined);
      setPublicSettings(saved);
      setServerPassword('');
      setNotice(saved.secureVaultAvailable
        ? 'Settings saved. A supplied server password is stored with OS-backed encryption.'
        : 'Settings saved. Secure keychain storage is unavailable, so the password will only remain in memory for this app session.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  }

  async function connect() {
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await window.mineflare.saveSettings(settings, serverPassword || undefined);
      setPublicSettings(saved);
      if (serverPassword) setServerPassword('');
      setDeviceCode(null);
      await window.mineflare.connect();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not connect to the server.'); }
    finally { setBusy(false); }
  }

  async function scanPreview() {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await window.mineflare.previewSection(settings);
      setPreview(result);
      setNotice(`Read-only scan complete: ${result.cells.length} blocks checked. No blocks were changed.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not scan the next highway section.');
    } finally { setBusy(false); }
  }

  async function disconnect() {
    setBusy(true); setError('');
    try { await window.mineflare.disconnect(); setDeviceCode(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not disconnect.'); }
    finally { setBusy(false); }
  }

  async function forgetPassword() {
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await window.mineflare.clearServerPassword();
      setPublicSettings(saved); setServerPassword('');
      setNotice('Saved server password cleared from Mineflare.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not clear the password.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">M</div>
          <div><div className="brand-name">MINEFLARE</div><div className="brand-subtitle">HIGHWAY BUILDER</div></div>
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="nav-list">
          <button className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}><span>◈</span> Overview</button>
          <button className={`nav-item ${activeTab === 'connection' ? 'active' : ''}`} onClick={() => setActiveTab('connection')}><span>◎</span> Connection</button>
          <button className={`nav-item ${activeTab === 'builder' ? 'active' : ''}`} onClick={() => setActiveTab('builder')}><span>▦</span> Highway builder</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-version">
            <div className="version-top"><span className="tiny-dot" /> PRIVATE PREVIEW</div>
            <div className="version-build">MINEFLARE 0.1.0</div>
            <div className="version-note">Headless client foundation</div>
          </div>
          <div className="sidebar-footer">Made for careful, server-permitted automation.</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div><div className="eyebrow">MINECRAFT JAVA · HEADLESS CLIENT</div><div className="page-title">{activeTab === 'overview' ? 'Overview' : activeTab === 'connection' ? 'Connection setup' : 'Highway builder'}</div></div>
          <div className={`connection-pill ${runtime.connection}`}><span className="status-dot" />{connectionLabel}</div>
        </header>

        {error && <div className="notice error-notice">{error}</div>}
        {notice && <div className="notice success-notice">{notice}</div>}

        {activeTab === 'overview' && (
          <div className="content-grid">
            <section className="hero-card">
              <div className="hero-copy">
                <div className="eyebrow accent">CONTROL CENTER</div>
                <h1>Build the road.<br /><span>Leave the game window behind.</span></h1>
                <p>Mineflare runs a dedicated Minecraft client in the background. Configure the server here, connect, and watch the session from one place.</p>
                <div className="hero-actions">
                  {!connected ? <button className="primary-button" disabled={busy || runtime.connection === 'connecting'} onClick={connect}>{busy || runtime.connection === 'connecting' ? 'Connecting…' : 'Connect bot'} <span>↗</span></button> : <button className="danger-button" disabled={busy} onClick={disconnect}>Disconnect</button>}
                  <button className="secondary-button" onClick={() => setActiveTab('connection')}>Connection settings</button>
                </div>
              </div>
              <div className="hero-graphic"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="road-grid" /><div className="hero-core"><span>MF</span><small>ONLINE</small></div><div className="graphic-tag">HEADLESS / 26.3</div></div>
            </section>

            <div className="stats-row">
              <div className="stat-card"><div className="stat-label">PLAYER</div><div className="stat-value">{settings.username || 'Not set'}</div><div className="stat-foot">Configured identity</div></div>
              <div className="stat-card"><div className="stat-label">SERVER</div><div className="stat-value">{settings.host || 'Not configured'}</div><div className="stat-foot">{settings.port} · Java {settings.version}</div></div>
              <div className="stat-card"><div className="stat-label">POSITION</div><div className="stat-value position-value">{positionText(runtime.position)}</div><div className="stat-foot">Live bot coordinates</div></div>
            </div>

            <section className="panel auth-panel">
              <div className="panel-heading"><div><div className="eyebrow">SERVER AUTHENTICATION</div><h2>Login status</h2></div><span className={`tag ${runtime.serverAuth === 'confirmed' ? 'tag-green' : 'tag-muted'}`}>{runtime.serverAuth.replaceAll('-', ' ')}</span></div>
              <p className="panel-copy">The bot waits for the server's /login prompt. It will send the saved server password once per connection, only after that prompt appears.</p>
              {runtime.serverAuth === 'password-required' && <div className="inline-warning">The server asked for /login, but Mineflare has no saved password. Open Connection to add it.</div>}
              {deviceCode && <div className="device-code"><div><span className="eyebrow">MICROSOFT DEVICE CODE</span><strong>{deviceCode.userCode}</strong></div><button className="secondary-button small" onClick={() => window.mineflare.openExternal(deviceCode.verificationUri)}>Open sign-in page ↗</button></div>}
            </section>

            <section className="panel log-panel">
              <div className="panel-heading"><div><div className="eyebrow">SESSION ACTIVITY</div><h2>Event log</h2></div><span className="log-count">{logs.length} events</span></div>
              <LogList logs={logs.slice(0, 7)} />
            </section>
          </div>
        )}

        {activeTab === 'connection' && (
          <div className="settings-layout">
            <section className="panel settings-panel">
              <div className="panel-heading"><div><div className="eyebrow">SERVER DETAILS</div><h2>Connection profile</h2></div><span className="tag tag-muted">LOCAL SETTINGS</span></div>
              <div className="field-grid">
                <label className="field full"><span>Server address</span><input value={settings.host} onChange={(e) => update('host', e.target.value)} placeholder="play.example.net" autoComplete="off" /></label>
                <label className="field"><span>Port</span><input type="number" min="1" max="65535" value={settings.port} onChange={(e) => update('port', Number(e.target.value))} /></label>
                <label className="field"><span>Minecraft version</span><input value={settings.version} onChange={(e) => update('version', e.target.value)} placeholder="26.3" /></label>
                <label className="field full"><span>Username / Microsoft email</span><input value={settings.username} onChange={(e) => update('username', e.target.value)} placeholder="Minecraft username" autoComplete="off" /></label>
                <label className="field full"><span>Account authentication</span><select value={settings.authMode} onChange={(e) => update('authMode', e.target.value as AppSettings['authMode'])}><option value="offline">Offline / server account</option><option value="microsoft">Microsoft account (device code)</option></select></label>
                <label className="field full"><span>Server /login password <small>Not your Microsoft password</small></span><input type="password" value={serverPassword} onChange={(e) => setServerPassword(e.target.value)} placeholder={publicSettings?.hasSavedServerPassword ? 'Saved securely · enter new value to replace' : 'Enter server login password'} autoComplete="new-password" /></label>
              </div>
              <label className="toggle-row"><span><strong>Automatic server login</strong><small>Send /login once after a matching server prompt.</small></span><input type="checkbox" checked={settings.autoServerLogin} onChange={(e) => update('autoServerLogin', e.target.checked)} /></label>
              <div className="form-actions"><button className="primary-button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</button>{publicSettings?.hasSavedServerPassword && <button className="text-button" disabled={busy} onClick={forgetPassword}>Forget saved password</button>}</div>
            </section>

            <aside className="side-info">
              <div className="info-card"><div className="info-icon">⌁</div><h3>Two separate logins</h3><p>Offline-mode servers may ask for a server-specific /login password. Microsoft authentication is separate and uses a device-code flow; Mineflare never asks for a Microsoft password.</p></div>
              <div className="info-card"><div className="info-icon">▣</div><h3>Local secret storage</h3><p>{publicSettings?.secureVaultAvailable ? 'OS-backed encryption is available on this system. A saved server password is encrypted outside the normal settings file.' : 'Secure keychain storage is not currently available. A server password will stay in memory only and must be entered again after restarting.'}</p></div>
              <div className="info-card info-warning"><div className="info-icon">!</div><h3>First connection only</h3><p>For now this milestone verifies connection and server authentication. The highway engine is intentionally not allowed to move, mine, or place blocks yet.</p></div>
            </aside>
          </div>
        )}

        {activeTab === 'builder' && (
          <div className="builder-page">
            <section className="panel builder-banner"><div><div className="eyebrow accent">BUILDER ENGINE · MILESTONE 02</div><h2>Highway automation is being ported</h2><p>The configuration model is ready, but the movement and block-interaction engine is not enabled. This prevents an untested bot from changing the world.</p></div><span className="tag tag-amber">PREVIEW ONLY</span></section>
            <section className="panel settings-panel"><div className="panel-heading"><div><div className="eyebrow">CURRENT PROFILE</div><h2>Highway profile</h2></div><span className="tag tag-muted">SAVED LOCALLY</span></div>
              <div className="preview-toolbar">
                <div><strong>Live world preview</strong><small>Scan the next six blocks in front of the connected player.</small></div>
                <button className="secondary-button" disabled={!connected || busy} onClick={scanPreview}>{busy ? 'Scanning…' : 'Scan section ↗'}</button>
              </div>
              {preview && <div className="preview-output">
                <div className="preview-summary">
                  <div><strong>{preview.counts.dig}</strong><small>To dig</small></div>
                  <div><strong>{preview.counts.place}</strong><small>To place</small></div>
                  <div><strong>{preview.counts.replace}</strong><small>To replace</small></div>
                  <div><strong>{preview.counts.blocked}</strong><small>Blocked</small></div>
                  <div><strong>{preview.counts.unknown}</strong><small>Unloaded</small></div>
                </div>
                <div className="preview-list">
                  {preview.cells.filter((cell) => cell.action !== 'keep').slice(0, 12).map((cell, index) => <div className="preview-item" key={`${cell.x}-${cell.y}-${cell.z}-${index}`}>
                    <span className={`preview-action ${cell.action}`}>{cell.action}</span>
                    <span className="preview-block">{cell.currentBlock}</span>
                    <span className="preview-coords">{cell.x} {cell.y} {cell.z}</span>
                    {cell.plannedBlock && <span className="preview-target">→ {cell.plannedBlock}</span>}
                  </div>)}
                  {preview.cells.every((cell) => cell.action === 'keep') && <div className="empty-log">This scanned section has no planned block changes.</div>}
                </div>
                <div className="preview-footnote">Read-only inspection · {preview.width} wide · {preview.height} high · {preview.length} blocks ahead · {new Date(preview.scannedAt).toLocaleTimeString()}</div>
              </div>}
              <div className="field-grid">
                <label className="field"><span>Mode</span><select value={settings.builder.mode} onChange={(e) => updateBuilder('mode', e.target.value as 'dig' | 'pave')}><option value="dig">Digging</option><option value="pave">Paving</option></select></label>
                <label className="field"><span>Width</span><input type="number" min="1" max="7" value={settings.builder.width} onChange={(e) => updateBuilder('width', Number(e.target.value))} /></label>
                <label className="field"><span>Height</span><input type="number" min="2" max="5" value={settings.builder.height} onChange={(e) => updateBuilder('height', Number(e.target.value))} /></label>
                <label className="field"><span>Blocks per tick</span><input type="number" min="1" max="30" value={settings.builder.blocksPerTick} onChange={(e) => updateBuilder('blocksPerTick', Number(e.target.value))} /></label>
                <label className="field"><span>Highway speed</span><input type="number" min="0.1" max="10" step="0.1" value={settings.builder.highwaySpeed} onChange={(e) => updateBuilder('highwaySpeed', Number(e.target.value))} /></label>
                <label className="field"><span>Placement range</span><input type="number" min="1" max="6" step="0.1" value={settings.builder.placeRange} onChange={(e) => updateBuilder('placeRange', Number(e.target.value))} /></label>
              </div>
              <div className="toggle-list">
                <label className="toggle-row"><span><strong>THM-style speed profile</strong><small>Use the saved speed profile value.</small></span><input type="checkbox" checked={settings.builder.useThmSpeed} onChange={(e) => updateBuilder('useThmSpeed', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Railings</strong><small>Include side railings in the planned highway.</small></span><input type="checkbox" checked={settings.builder.railings} onChange={(e) => updateBuilder('railings', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Mine above railings</strong><small>Clear space above the edge blocks.</small></span><input type="checkbox" checked={settings.builder.mineAboveRailings} onChange={(e) => updateBuilder('mineAboveRailings', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Food restock</strong><small>Keep configured food supplies available.</small></span><input type="checkbox" checked={settings.builder.foodRestock} onChange={(e) => updateBuilder('foodRestock', e.target.checked)} /></label>
              </div>
              <div className="dry-run-note"><span className="status-dot amber" /><div><strong>Dry-run is permanently on in this milestone.</strong><p>Settings can be edited and saved, but no block-breaking or block-placement actions can be started yet.</p></div></div>
              <div className="form-actions"><button className="primary-button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save builder profile'}</button></div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function LogList({ logs }: { logs: LogEntry[] }) {
  if (logs.length === 0) return <div className="empty-log">No session activity yet. Connect the bot to see events here.</div>;
  return <div className="log-list">{logs.map((entry, index) => (
    <div className="log-row" key={`${entry.at}-${index}`}>
      <span className="log-time">{timeText(entry.at)}</span>
      <span className={`log-level ${entry.level}`}>{entry.level}</span>
      <span className="log-message">{entry.message}</span>
    </div>
  ))}</div>;
}
