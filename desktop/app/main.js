'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, safeStorage, net } = require('electron');
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const store = require('./store');

if (process.env.SHEET_SCANNER_DATA) app.setPath('userData', process.env.SHEET_SCANNER_DATA);   // tests: separate data folders act as separate computers
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.commandLine.appendSwitch('disable-component-update');

let win = null;
const DATA_DIR = process.env.SHEET_SCANNER_DATA || app.getPath('userData');
const LOG_DIR = path.join(DATA_DIR, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

function log(level, msg) {
  try {
    const line = `${new Date().toISOString()} [${level}] ${String(msg).replace(/\s+$/, '')}\n`;
    const f = path.join(LOG_DIR, 'app.log');
    try { if (fs.statSync(f).size > 2e6) fs.renameSync(f, path.join(LOG_DIR, 'app.old.log')); } catch (e) {}
    fs.appendFileSync(f, line);
  } catch (e) {}
}
process.on('uncaughtException', e => { log('fatal', e && e.stack || e); });
process.on('unhandledRejection', e => { log('error', e && e.stack || e); });

const db = store.create(DATA_DIR, log);

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 920, minWidth: 900, minHeight: 640,
    title: 'Sheet Scanner', backgroundColor: '#e7e4df', show: false,
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', (e, d) => { log('error', 'renderer gone: ' + d.reason); if (d.reason !== 'clean-exit') dialog.showMessageBox({ type: 'error', message: 'Sheet Scanner hit a problem and will reload. Your saved work is safe.' }).then(() => win && win.reload()); });
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const tpl = [
    { label: 'File', submenu: [
      { label: 'Back up now', click: () => win && win.webContents.send('menu', 'backup') },
      { label: 'Open data folder', click: () => shell.openPath(DATA_DIR) },
      { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools', label: 'Developer tools' }] },
    { label: 'Help', submenu: [
      { label: 'Open log folder', click: () => shell.openPath(LOG_DIR) },
      { label: 'About Sheet Scanner', click: () => dialog.showMessageBox({ type: 'info', title: 'About', message: `Sheet Scanner ${app.getVersion()}`, detail: `Data folder:\n${DATA_DIR}` }) }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  log('info', `start v${app.getVersion()} on ${os.platform()} ${os.release()}`);
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'clipboard-sanitized-write'].includes(perm)));
  ses.setPermissionCheckHandler((wc, perm) => ['media', 'clipboard-sanitized-write'].includes(perm));
  ses.setDevicePermissionHandler(() => true);
  // stay fully offline: no spell-check dictionary downloads
  try { ses.setSpellCheckerEnabled(false); ses.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/'); } catch (e) {}
  buildMenu();
  db.dailyBackup();
  createWindow();
  db.onExternalChange(state => win && win.webContents.send('state-external', state));
});
app.on('window-all-closed', () => app.quit());

/* ---------- IPC ---------- */
const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { try { return await fn(...a); } catch (err) { log('error', `${ch}: ${err && err.stack || err}`); throw err; } });

handle('state:load', () => db.load());
handle('state:save', state => db.save(state));
handle('queue:save', q => db.saveQueue(q));
handle('queue:load', () => db.loadQueue());
handle('backup:list', () => db.listBackups());
handle('backup:create', reason => db.backup(reason || 'manual'));
handle('backup:restore', name => db.restore(name));
handle('backup:export', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Save a full backup', defaultPath: `Sheet Scanner backup ${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'Backup', extensions: ['json'] }] });
  if (r.canceled) return null; db.exportTo(r.filePath); return r.filePath;
});
handle('backup:import', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Restore from a backup file', properties: ['openFile'], filters: [{ name: 'Backup', extensions: ['json'] }] });
  if (r.canceled) return null; return db.importFrom(r.filePaths[0]);
});
handle('sync:choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a shared folder (for example, in Google Drive)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null; return db.setSyncFolder(r.filePaths[0]);
});
handle('sync:off', () => db.setSyncFolder(null));
handle('sync:now', () => db.syncNow());
handle('info', () => ({ dataDir: DATA_DIR, version: app.getVersion(), platform: process.platform, device: os.hostname() }));
handle('open:data', () => shell.openPath(DATA_DIR));
handle('open:logs', () => shell.openPath(LOG_DIR));
handle('open:camera-privacy', () => process.platform === 'win32' ? shell.openExternal('ms-settings:privacy-webcam') : null);
handle('log', (level, msg) => log(level, msg));

handle('file:save', async (name, text, filters) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: filters || [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled) return null; fs.writeFileSync(r.filePath, text, 'utf8'); return r.filePath;
});
// CSV exports: several files at once. Email can't attach files from a mailto: link on Windows, so the files go in a dated
// folder under Documents that opens next to the new email.
function exportDir() { const d = new Date(), z = n => String(n).padStart(2, '0'), dir = path.join(app.getPath('documents'), 'Sheet Scanner exports', `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}${z(d.getMinutes())}`); fs.mkdirSync(dir, { recursive: true }); return dir; }
const safeName = n => String(n).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 120) || 'export.csv';
handle('files:save', async (files) => {
  const base = path.join(app.getPath('documents'), 'Sheet Scanner exports'); fs.mkdirSync(base, { recursive: true });
  const r = await dialog.showOpenDialog(win, { title: 'Choose a folder for the CSV files', defaultPath: base, properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null; for (const f of files) fs.writeFileSync(path.join(r.filePaths[0], safeName(f.name)), f.text, 'utf8'); return { folder: r.filePaths[0] };
});
handle('files:share', async (files, mail) => {
  const dir = exportDir(); const paths = files.map(f => { const p = path.join(dir, safeName(f.name)); fs.writeFileSync(p, f.text, 'utf8'); return p; });
  const q = `subject=${encodeURIComponent(mail.subject || '')}&body=${encodeURIComponent((mail.body || '') + '\n\nFiles to attach are in: ' + dir)}`;
  try { await shell.openExternal(`mailto:${encodeURIComponent(mail.to || '').replace(/%40/g, '@')}?${q}`); } catch (e) { log('warn', 'mailto ' + e.message); }
  shell.showItemInFolder(paths[0]); return { mode: 'folder', folder: dir };
});
// ---- Google sign-in (Windows): the system browser + a one-time local address (Google's method for installed apps, with
// PKCE). The long-lived sign-in (refresh token) is kept encrypted by Windows for this user only. ----
const GTOK = () => path.join(DATA_DIR, 'google-signin.bin');
const b64u = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function readRefresh() { try { const b = fs.readFileSync(GTOK()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : b.toString('utf8'); } catch (e) { return null; } }
function writeRefresh(t) { try { fs.writeFileSync(GTOK(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t) : Buffer.from(t, 'utf8')); } catch (e) { log('error', 'google token save ' + e); } }
async function tokenReq(cfg, params) {
  const r = await fetch(cfg.tokenUrl || 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error_description || j.error || 'Google token request failed (' + r.status + ')'); e.code = j.error; throw e; } return j;
}
const donePage = ok => `<!doctype html><meta charset="utf-8"><title>Sheet Scanner</title><body style="font:18px system-ui;display:grid;place-items:center;height:90vh;color:#2b2522;background:#faf8f5"><div style="text-align:center"><div style="font-size:44px;color:${ok ? '#1f7a45' : '#9d2235'}">${ok ? '&#10003;' : '&#10007;'}</div><h2>${ok ? 'Signed in to Sheet Scanner' : 'Sign-in did not finish'}</h2><p>You can close this tab and go back to Sheet Scanner.</p></div>`;
let gPending = null;
handle('google:signIn', async (cfg, scope, hint) => {
  if (!cfg || !cfg.desktopClientId) throw new Error('Google sign-in is not set up yet');
  if (gPending) { try { gPending.close(); } catch (e) {} }
  const verifier = b64u(crypto.randomBytes(32)), challenge = b64u(crypto.createHash('sha256').update(verifier).digest()), state = b64u(crypto.randomBytes(12));
  const srv = http.createServer(); gPending = srv; await new Promise(r => srv.listen(0, '127.0.0.1', r)); const redirect = `http://127.0.0.1:${srv.address().port}/`;
  const q = new URLSearchParams({ client_id: cfg.desktopClientId, redirect_uri: redirect, response_type: 'code', scope, code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent' }); if (hint) q.set('login_hint', hint);
  const code = await new Promise((res, rej) => {
    const to = setTimeout(() => { srv.close(); rej(new Error('Sign-in timed out')); }, 10 * 60000);
    srv.on('close', () => { clearTimeout(to); rej(new Error('Sign-in was cancelled')); });
    srv.on('request', (rq, rs) => { const u = new URL(rq.url, redirect); if (u.pathname !== '/') { rs.writeHead(404); return rs.end(); }
      const ok = !!u.searchParams.get('code') && u.searchParams.get('state') === state; rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); rs.end(donePage(ok));
      clearTimeout(to); ok ? res(u.searchParams.get('code')) : rej(new Error(u.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled' : (u.searchParams.get('error') || 'Sign-in failed'))); setTimeout(() => srv.close(), 50); });
    shell.openExternal((cfg.authUrl || 'https://accounts.google.com/o/oauth2/v2/auth') + '?' + q.toString()).catch(rej);
  });
  gPending = null;
  const t = await tokenReq(cfg, { code, client_id: cfg.desktopClientId, client_secret: cfg.desktopClientSecret || '', redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier });
  if (t.refresh_token) writeRefresh(t.refresh_token); if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  return { access_token: t.access_token, expires_in: t.expires_in };
});
handle('google:token', async (cfg) => {
  const rt = readRefresh(); if (!rt || !cfg || !cfg.desktopClientId) return null;
  try { const t = await tokenReq(cfg, { refresh_token: rt, client_id: cfg.desktopClientId, client_secret: cfg.desktopClientSecret || '', grant_type: 'refresh_token' }); return { access_token: t.access_token, expires_in: t.expires_in }; }
  catch (e) { if (e.code === 'invalid_grant') { try { fs.unlinkSync(GTOK()); } catch (x) {} return null; } throw e; }
});
handle('google:signOut', async (cfg) => { const rt = readRefresh(); try { fs.unlinkSync(GTOK()); } catch (e) {} if (rt) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(rt), { method: 'POST' }).catch(() => {}); return true; });
handle('google:consume', async () => null);
handle('file:open', async (filters) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: filters || [{ name: 'Text', extensions: ['csv', 'txt', 'json'] }] });
  if (r.canceled) return null; return { name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8') };
});

async function renderDoc(html) {
  const tmp = path.join(os.tmpdir(), `sheetscanner-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  await w.loadFile(tmp);
  return { w, cleanup: () => { try { w.destroy(); } catch (e) {} try { fs.unlinkSync(tmp); } catch (e) {} } };
}
handle('pdf:save', async (html, name) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled) return null;
  const { w, cleanup } = await renderDoc(html);
  try { const buf = await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true }); fs.writeFileSync(r.filePath, buf); }
  finally { cleanup(); }
  shell.openPath(r.filePath);
  return r.filePath;
});
handle('pdf:buffer', async html => { const { w, cleanup } = await renderDoc(html); try { return await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true }); } finally { cleanup(); } });
handle('print', async html => {
  const { w, cleanup } = await renderDoc(html);
  return new Promise(res => w.webContents.print({ silent: false, printBackground: true, margins: { marginType: 'none' }, pageSize: 'Letter' }, (ok, why) => { cleanup(); if (!ok && why && why !== 'cancelled') log('warn', 'print: ' + why); res(ok); }));
});
// Updates (Windows app only): download the installer from this repository's GitHub release and run it. The installer
// is per-user and keeps the data folder, so assessments and scores survive. Only this repo's release files are accepted.
const UPDATE_URL = /^https:\/\/github\.com\/nickjcherms-debug\/Sheet-scanner\/releases\/download\/v[\d.]+\/[^/]+\.exe$/i;
handle('update:install', async (url, name, size) => {
  if (!UPDATE_URL.test(url) || !/^Sheet[ .]Scanner[ .]Setup[ .][\d.]+\.exe$/i.test(name)) return { ok: false, error: 'That download is not a Sheet Scanner release.' };
  if (process.platform !== 'win32') return { ok: false, error: 'Automatic install works on Windows only. Use the release page.' };
  const r = await net.fetch(url); if (!r.ok) return { ok: false, error: `The download failed (${r.status}).` };
  const buf = Buffer.from(await r.arrayBuffer()); if (size && buf.length !== size) return { ok: false, error: 'The download was incomplete. Try again.' };
  if (buf.slice(0, 2).toString() !== 'MZ') return { ok: false, error: 'The download is not a Windows program.' };
  const file = path.join(app.getPath('temp'), name.replace(/\s+/g, ' ')); fs.writeFileSync(file, buf);
  require('child_process').spawn(file, [], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 800); return { ok: true };
});
// Copier folder: poll (works on network shares, where file events are unreliable); a file is sent once its size stops changing.
const WATCH = { dir: null, timer: null, sizes: new Map(), sent: new Set() }, SCAN_EXT = /\.(pdf|png|jpe?g)$/i, DONE = 'Read by Sheet Scanner';
function watchPoll() { const d = WATCH.dir; if (!d) return; let names; try { names = fs.readdirSync(d); } catch (e) { log('warn', 'watch folder: ' + e); return; }
  for (const n of names) { if (!SCAN_EXT.test(n) || WATCH.sent.has(n)) continue; const p = path.join(d, n); let st; try { st = fs.statSync(p); } catch (e) { continue; } if (!st.isFile() || !st.size) continue;
    if (WATCH.sizes.get(n) !== st.size) { WATCH.sizes.set(n, st.size); continue; }
    WATCH.sent.add(n); WATCH.sizes.delete(n); try { win.webContents.send('watch-file', { name: n, data: fs.readFileSync(p) }); } catch (e) { log('error', 'watch send: ' + e); } } }
handle('watch:choose', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose the folder your copier scans into', properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
handle('watch:start', dir => { clearInterval(WATCH.timer); WATCH.dir = null; WATCH.sizes.clear(); WATCH.sent.clear(); if (!dir || !fs.existsSync(dir)) return false; WATCH.dir = dir; WATCH.timer = setInterval(watchPoll, 2000); return true; });
handle('watch:stop', () => { clearInterval(WATCH.timer); WATCH.dir = null; return true; });
handle('watch:done', name => { if (!WATCH.dir || path.basename(name) !== name) return false; const src = path.join(WATCH.dir, name), dd = path.join(WATCH.dir, DONE); fs.mkdirSync(dd, { recursive: true });
  let dst = path.join(dd, name); for (let i = 2; fs.existsSync(dst); i++) dst = path.join(dd, name.replace(/(\.\w+)$/, ` (${i})$1`)); fs.renameSync(src, dst); WATCH.sent.delete(name); return true; });
handle('printers', async () => win ? (await win.webContents.getPrintersAsync()).map(p => ({ name: p.displayName || p.name, isDefault: !!p.isDefault })) : []);
