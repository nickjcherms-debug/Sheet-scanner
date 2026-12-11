'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const store = require('./store');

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
handle('printers', async () => win ? (await win.webContents.getPrintersAsync()).map(p => ({ name: p.displayName || p.name, isDefault: !!p.isDefault })) : []);
