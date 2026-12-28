import { useEffect, useMemo, useState } from 'react';
import type { AppSettings, BuilderProgress, DeviceCodeInfo, LogEntry, PreviewReport, PublicSettings, RuntimeSnapshot } from '../../shared/types';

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
    autoAlign: true, cornerSupportBlock: false, rotation: 'none', catchUpPacing: true,
    pauseOnLag: true, resumeTps: 15, checkBehind: true, mineLookahead: true,
    adaptiveMining: false, adaptivePlacements: false, instamineBypass: true,
    doubleMine: false, fastBreak: false, speedmine: false,
    blocksPerTick: 9, placeRange: 5.4, packetPlacement: false,
    diggingMaterials: ['minecraft:netherrack', 'minecraft:basalt', 'minecraft:blackstone', 'minecraft:soul_soil'],
    pavingMaterials: ['minecraft:obsidian'],
    foodRestock: true, foodManagement: 'auto-eat', saveFood: 16,
    keepTrashBlockStacks: 1, ejectUselessShulkers: true, searchShulkers: true,
    searchEnderChest: false, mineEnderChests: true, saveEnderChests: 4,
    manageHotbar: true, minimumEmptySlots: 1,
    protectedItems: ['minecraft:ender_chest', 'minecraft:obsidian', 'minecraft:netherite_pickaxe', 'minecraft:enchanted_golden_apple'],
    shulkerPickupRecovery: true, shulkerPickupTimeoutSeconds: 30,
    foodItems: ['minecraft:enchanted_golden_apple'],
    kitbotRestock: true, kitbotEChestRestock: true, kitbotPickaxeRestock: true,
    kitbotFoodRestock: false, kitbotCollectDelay: true, kitbotPauseRestockNearby: true,
    kitbotUpdateIntervalMinutes: 60, autoUpdates: false, updateOnFinish: false,
    enderChestRestockAmount: 4, pickaxeRestockAmount: 4, restockSourceOrder: 'kitbot-first',
    reconnectOnDisconnect: true, resumeAfterReconnect: true, disconnectOnFinish: false,
    statisticsEnabled: true, statisticsIntervalMinutes: 60,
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
  const [builderProgress, setBuilderProgress] = useState<BuilderProgress>({ running: false, phase: 'idle', completed: 0, total: 0, broken: 0, placed: 0, message: 'Builder stopped.' });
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

  async function startBuilder() {
    setError(''); setNotice('');
    try {
      const saved = await window.mineflare.saveSettings(settings);
      setPublicSettings(saved);
      setBusy(false);
      setNotice('Builder started. It will process the scanned section only and will pause rather than walk into unscanned terrain.');
      void window.mineflare.startBuilder(settings).catch((cause) => {
        setError(cause instanceof Error ? cause.message : 'Builder could not start.');
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save builder settings.');
    } finally { setBusy(false); }
  }

  async function stopBuilder() {
    try { setBuilderProgress(await window.mineflare.stopBuilder()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not stop builder.'); }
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
            <section className="panel builder-banner"><div><div className="eyebrow accent">LIVE BUILDER ENGINE</div><h2>Dig and pave a scanned section</h2><p>The builder validates the visible section, checks inventory, then verifies each block change. It deliberately does not walk forward into unscanned terrain.</p><div className="form-actions">{!builderProgress.running ? <button className="primary-button" disabled={!connected || busy || !preview || settings.builder.dryRun} onClick={startBuilder}>Start building</button> : <button className="danger-button" onClick={stopBuilder}>Stop builder</button>}<span className="tag tag-muted">{builderProgress.phase.toUpperCase()}</span></div><p>{builderProgress.message}</p><p>Completed {builderProgress.completed}/{builderProgress.total} · broken {builderProgress.broken} · placed {builderProgress.placed}</p></div><span className="tag tag-amber">{settings.builder.dryRun ? 'DRY RUN ON' : 'WORLD EDITS ENABLED'}</span></section>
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
              <div className="section-heading"><div className="eyebrow">DIGGING & PACING</div><h3>Work behaviour</h3></div>
              <div className="field-grid">
                <label className="field"><span>Floor handling</span><select value={settings.builder.floorMode} onChange={(e) => updateBuilder('floorMode', e.target.value as 'replace' | 'place-missing')}><option value="replace">Replace floor</option><option value="place-missing">Fill missing only</option></select></label>
                <label className="field"><span>Rotation</span><select value={settings.builder.rotation} onChange={(e) => updateBuilder('rotation', e.target.value as typeof settings.builder.rotation)}><option value="none">None</option><option value="mine">Mining</option><option value="place">Placing</option><option value="both">Both</option></select></label>
                <label className="field"><span>Resume TPS threshold</span><input type="number" min="10" max="20" value={settings.builder.resumeTps} onChange={(e) => updateBuilder('resumeTps', Number(e.target.value))} /></label>
                <label className="field"><span>Pickaxes to keep</span><input type="number" min="0" max="36" value={settings.builder.pickaxeRestockAmount} onChange={(e) => updateBuilder('pickaxeRestockAmount', Number(e.target.value))} /></label>
              </div>
              <div className="toggle-list">
                <label className="toggle-row"><span><strong>Automatic alignment</strong><small>Keep the bot aligned to the highway axis.</small></span><input type="checkbox" checked={settings.builder.autoAlign} onChange={(e) => updateBuilder('autoAlign', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Catch-up pacing</strong><small>Adjust work pacing after server tick delays.</small></span><input type="checkbox" checked={settings.builder.catchUpPacing} onChange={(e) => updateBuilder('catchUpPacing', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Pause on lag</strong><small>Pause when server performance is unstable.</small></span><input type="checkbox" checked={settings.builder.pauseOnLag} onChange={(e) => updateBuilder('pauseOnLag', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Check behind</strong><small>Recheck recent rows for missed gaps.</small></span><input type="checkbox" checked={settings.builder.checkBehind} onChange={(e) => updateBuilder('checkBehind', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Mining lookahead</strong><small>Inspect upcoming rows while working.</small></span><input type="checkbox" checked={settings.builder.mineLookahead} onChange={(e) => updateBuilder('mineLookahead', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Adaptive mining</strong><small>Reduce mining rate if the server rejects work.</small></span><input type="checkbox" checked={settings.builder.adaptiveMining} onChange={(e) => updateBuilder('adaptiveMining', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Adaptive placement</strong><small>Reduce placement rate if blocks fail to register.</small></span><input type="checkbox" checked={settings.builder.adaptivePlacements} onChange={(e) => updateBuilder('adaptivePlacements', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Instamine bypass</strong><small>THM-compatible preference; unsupported bypass techniques stay disabled.</small></span><input type="checkbox" checked={settings.builder.instamineBypass} onChange={(e) => updateBuilder('instamineBypass', e.target.checked)} /></label>
              </div>
              <div className="section-heading"><div className="eyebrow">INVENTORY & RECOVERY</div><h3>Supplies</h3></div>
              <div className="field-grid">
                <label className="field"><span>Food reserve threshold</span><input type="number" min="1" max="32" value={settings.builder.saveFood} onChange={(e) => updateBuilder('saveFood', Number(e.target.value))} /></label>
                <label className="field"><span>Keep spare block stacks</span><input type="number" min="1" max="10" value={settings.builder.keepTrashBlockStacks} onChange={(e) => updateBuilder('keepTrashBlockStacks', Number(e.target.value))} /></label>
                <label className="field"><span>Paving block(s), comma-separated</span><input type="text" value={settings.builder.pavingMaterials.join(', ')} onChange={(e) => updateBuilder('pavingMaterials', e.target.value.split(',').map(value => value.trim()).filter(Boolean))} placeholder="minecraft:obsidian" /></label>
                <label className="field"><span>Ender chest reserve</span><input type="number" min="0" max="64" value={settings.builder.saveEnderChests} onChange={(e) => updateBuilder('saveEnderChests', Number(e.target.value))} /></label>
                <label className="field"><span>Minimum empty slots</span><input type="number" min="0" max="9" value={settings.builder.minimumEmptySlots} onChange={(e) => updateBuilder('minimumEmptySlots', Number(e.target.value))} /></label>
                <label className="field"><span>Food management</span><select value={settings.builder.foodManagement} onChange={(e) => updateBuilder('foodManagement', e.target.value as 'none' | 'auto-eat')}><option value="none">Off</option><option value="auto-eat">Auto eat</option></select></label>
                <label className="field"><span>Shulker recovery timeout (sec)</span><input type="number" min="5" max="120" value={settings.builder.shulkerPickupTimeoutSeconds} onChange={(e) => updateBuilder('shulkerPickupTimeoutSeconds', Number(e.target.value))} /></label>
              </div>
              <div className="toggle-list">
                <label className="toggle-row"><span><strong>Recover mined shulkers</strong><small>Wait for the item, approach it if needed, and verify it entered inventory before continuing.</small></span><input type="checkbox" checked={settings.builder.shulkerPickupRecovery} onChange={(e) => updateBuilder('shulkerPickupRecovery', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Search inventory shulkers</strong><small>Include stored shulker contents when looking for supplies.</small></span><input type="checkbox" checked={settings.builder.searchShulkers} onChange={(e) => updateBuilder('searchShulkers', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Search ender chest</strong><small>Allow local ender-chest supply checks.</small></span><input type="checkbox" checked={settings.builder.searchEnderChest} onChange={(e) => updateBuilder('searchEnderChest', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Eject useless shulkers</strong><small>Mark empty/unneeded shulkers as disposable during cleanup.</small></span><input type="checkbox" checked={settings.builder.ejectUselessShulkers} onChange={(e) => updateBuilder('ejectUselessShulkers', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Manage hotbar</strong><small>Keep the configured work items in predictable hotbar slots.</small></span><input type="checkbox" checked={settings.builder.manageHotbar} onChange={(e) => updateBuilder('manageHotbar', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Mine ender chests</strong><small>Allow ender-chest mining for obsidian supply.</small></span><input type="checkbox" checked={settings.builder.mineEnderChests} onChange={(e) => updateBuilder('mineEnderChests', e.target.checked)} /></label>
              </div>
              <div className="section-heading"><div className="eyebrow">KITBOT & SESSION</div><h3>Restock and updates</h3></div>
              <div className="field-grid">
                <label className="field"><span>Ender-chest kits per restock</span><input type="number" min="1" max="10" value={settings.builder.enderChestRestockAmount} onChange={(e) => updateBuilder('enderChestRestockAmount', Number(e.target.value))} /></label>
                <label className="field"><span>Pickaxe kits per restock</span><input type="number" min="1" max="10" value={settings.builder.pickaxeRestockAmount} onChange={(e) => updateBuilder('pickaxeRestockAmount', Number(e.target.value))} /></label>
                <label className="field"><span>Restock source order</span><select value={settings.builder.restockSourceOrder} onChange={(e) => updateBuilder('restockSourceOrder', e.target.value as 'kitbot-first' | 'ender-chest-first')}><option value="kitbot-first">KitBot first</option><option value="ender-chest-first">Ender chest first</option></select></label>
                <label className="field"><span>KitBot update interval (minutes)</span><input type="number" min="30" max="60" value={settings.builder.kitbotUpdateIntervalMinutes} onChange={(e) => updateBuilder('kitbotUpdateIntervalMinutes', Number(e.target.value))} /></label>
                <label className="field"><span>Statistics interval (minutes)</span><input type="number" min="1" max="1440" value={settings.builder.statisticsIntervalMinutes} onChange={(e) => updateBuilder('statisticsIntervalMinutes', Number(e.target.value))} /></label>
              </div>
              <div className="toggle-list">
                <label className="toggle-row"><span><strong>KitBot restocking</strong><small>Permit configured KitBot restock requests.</small></span><input type="checkbox" checked={settings.builder.kitbotRestock} onChange={(e) => updateBuilder('kitbotRestock', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>KitBot ender-chest kits</strong><small>Use KitBot for ender-chest supply.</small></span><input type="checkbox" checked={settings.builder.kitbotEChestRestock} onChange={(e) => updateBuilder('kitbotEChestRestock', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>KitBot pickaxe kits</strong><small>Use KitBot for pickaxe supply.</small></span><input type="checkbox" checked={settings.builder.kitbotPickaxeRestock} onChange={(e) => updateBuilder('kitbotPickaxeRestock', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>KitBot food kits</strong><small>Use KitBot for enchanted golden apple restock.</small></span><input type="checkbox" checked={settings.builder.kitbotFoodRestock} onChange={(e) => updateBuilder('kitbotFoodRestock', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Wait for KitBot item pickup</strong><small>Allow extra time for delivered drops to enter inventory.</small></span><input type="checkbox" checked={settings.builder.kitbotCollectDelay} onChange={(e) => updateBuilder('kitbotCollectDelay', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Pause restock near KitBot</strong><small>Do not run a second restock while KitBot is nearby.</small></span><input type="checkbox" checked={settings.builder.kitbotPauseRestockNearby} onChange={(e) => updateBuilder('kitbotPauseRestockNearby', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Automatic updates</strong><small>Send periodic KitBot update requests while building.</small></span><input type="checkbox" checked={settings.builder.autoUpdates} onChange={(e) => updateBuilder('autoUpdates', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Update when finished</strong><small>Send a final KitBot update when the current build session ends.</small></span><input type="checkbox" checked={settings.builder.updateOnFinish} onChange={(e) => updateBuilder('updateOnFinish', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Reconnect after disconnect</strong><small>Reconnect after unexpected network/server disconnects.</small></span><input type="checkbox" checked={settings.builder.reconnectOnDisconnect} onChange={(e) => updateBuilder('reconnectOnDisconnect', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Resume after reconnect</strong><small>Resume only from a saved, verified checkpoint.</small></span><input type="checkbox" checked={settings.builder.resumeAfterReconnect} onChange={(e) => updateBuilder('resumeAfterReconnect', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Disconnect when finished</strong><small>End the bot session after the configured job completes.</small></span><input type="checkbox" checked={settings.builder.disconnectOnFinish} onChange={(e) => updateBuilder('disconnectOnFinish', e.target.checked)} /></label>
                <label className="toggle-row"><span><strong>Statistics logging</strong><small>Track placed/broken blocks and restock events.</small></span><input type="checkbox" checked={settings.builder.statisticsEnabled} onChange={(e) => updateBuilder('statisticsEnabled', e.target.checked)} /></label>
              </div>
              <label className="toggle-row"><span><strong>Dry-run mode</strong><small>Keep enabled to prevent world changes. Turn off only when you are ready to let Mineflare dig or place blocks.</small></span><input type="checkbox" checked={settings.builder.dryRun} onChange={(e) => updateBuilder('dryRun', e.target.checked)} /></label><div className="dry-run-note"><span className="status-dot amber" /><div><strong>Safety limits</strong><p>One scanned section per run. The bot pauses on unknown blocks, missing supplies, unsafe blocks, failed verification, death or player movement. No anti-cheat bypass or packet placement is used.</p></div></div>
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
