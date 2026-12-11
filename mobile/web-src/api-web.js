/* Sheet Scanner platform layer for phones, tablets and browsers.
   Replaces the Windows app's file-based storage with on-device storage (IndexedDB), keeps rolling backups,
   and uses the system share sheet / print dialog for files. Same window.api surface as the desktop preload. */
(function () {
'use strict';
const VERSION = '1.4.0';
const CAP = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
// native plugin proxy (works without a bundler: capacitor.js provides registerPlugin)
const plug = name => (window.Capacitor.Plugins && window.Capacitor.Plugins[name]) || window.Capacitor.registerPlugin(name);
const PLATFORM = CAP ? window.Capacitor.getPlatform() : 'web';
const KEEP = 20;
// ---- tiny IndexedDB key-value store ----
let dbp = null;
function db() { if (dbp) return dbp; dbp = new Promise((res, rej) => { const r = indexedDB.open('sheet-scanner', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('backups'); r.result.createObjectStore('log', { autoIncrement: true }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return dbp; }
const tx = async (store, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store); let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
const get = (k, store = 'kv') => tx(store, 'readonly', s => s.get(k));
const put = (k, v, store = 'kv') => tx(store, 'readwrite', s => s.put(v, k));
const del = (k, store = 'kv') => tx(store, 'readwrite', s => s.delete(k));
const keys = store => tx(store, 'readonly', s => s.getAllKeys());
// ---- state helpers ----
const empty = () => ({ version: 2, assessments: [], templates: [], results: {}, rosters: [], settings: {}, deleted: { a: {}, t: {}, r: {}, ro: {} } });
const valid = s => s && typeof s === 'object' && Array.isArray(s.assessments) && s.results && typeof s.results === 'object';
function normalize(s) { const e = empty(); for (const k of Object.keys(e)) if (s[k] == null) s[k] = e[k]; for (const k of Object.keys(e.deleted)) if (!s.deleted[k]) s.deleted[k] = {}; return s; }
const pad = n => String(n).padStart(2, '0');
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
let current = null;
async function backup(reason) {
  const s = current || (await get('state')); if (!valid(s)) return null;
  const name = `backup_${stamp()}_${String(reason || 'manual').replace(/[^\w-]/g, '').slice(0, 20)}.json`;
  await put(name, JSON.stringify(s), 'backups');
  const all = (await keys('backups')).sort().reverse(); for (const k of all.slice(KEEP)) await del(k, 'backups');
  return name;
}
async function listBackups() {
  const ks = (await keys('backups')).sort().reverse(), out = [];
  for (const name of ks) { const m = /^backup_(\d{4}-\d\d-\d\d)_(\d\d)(\d\d)(\d\d)_?(.*)\.json$/.exec(name) || []; let counts = null, size = 0;
    try { const t = await get(name, 'backups'); size = t.length; const s = JSON.parse(t); counts = { assessments: s.assessments.length, scores: Object.values(s.results).reduce((n, r) => n + Object.keys(r).length, 0) }; } catch (e) {}
    out.push({ name, date: m[1] ? `${m[1]} ${m[2]}:${m[3]}` : name, reason: m[5] || '', size, counts }); }
  return out;
}
// ---- files: download in a browser, share sheet / Documents folder in the Android app ----
function b64(text) { return btoa(unescape(encodeURIComponent(text))); }
async function saveText(name, text, mime) {
  if (CAP) {
    const Filesystem = plug('Filesystem'), Share = plug('Share');
    const r = await Filesystem.writeFile({ path: name, data: b64(text), directory: 'CACHE' });
    try { await Share.share({ title: name, url: r.uri, dialogTitle: 'Save or send ' + name }); } catch (e) { if (!/cancel/i.test(String(e && e.message))) throw e; return null; }
    return name;
  }
  const blob = new Blob([text], { type: mime || 'text/plain' }), u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); return name;
}
// Several CSV files: the share sheet (pick Gmail / Outlook) on phones and tablets; otherwise download them and open a new email.
function mailto(m, extra) { const a = document.createElement('a'); a.href = `mailto:${encodeURIComponent(m.to || '').replace(/%40/g, '@')}?subject=${encodeURIComponent(m.subject || '')}&body=${encodeURIComponent((m.body || '') + (extra || ''))}`; document.body.appendChild(a); a.click(); a.remove(); }
async function shareFiles(files, m) {
  if (CAP) { const Filesystem = plug('Filesystem'), Share = plug('Share'); const uris = [];
    for (const f of files) uris.push((await Filesystem.writeFile({ path: f.name, data: b64(f.text), directory: 'CACHE' })).uri);
    try { await Share.share({ title: m.subject, text: m.body, files: uris, dialogTitle: 'Send the CSV files' }); } catch (e) { if (/cancel/i.test(String(e && e.message))) return null; throw e; } return { mode: 'share' }; }
  const fl = files.map(f => new File([f.text], f.name, { type: 'text/csv' }));
  if (navigator.canShare && navigator.share) { let can = false; try { can = navigator.canShare({ files: fl }); } catch (e) {}
    if (can) { try { await navigator.share({ files: fl, title: m.subject, text: m.body }); return { mode: 'share' }; } catch (e) { if (e && e.name === 'AbortError') return null; } } }
  for (const f of files) { await saveText(f.name, f.text, 'text/csv'); await new Promise(r => setTimeout(r, 350)); }
  mailto(m, '\n\nAttach the downloaded CSV files to this email.'); return { mode: 'download' };
}
async function saveFiles(files) { if (CAP) return shareFiles(files, { subject: files.length + ' CSV files', body: '' }); for (const f of files) { await saveText(f.name, f.text, 'text/csv'); await new Promise(r => setTimeout(r, 350)); } return {}; }
function pickFile(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.style.display = 'none'; document.body.appendChild(i);
  i.onchange = async () => { const f = i.files && i.files[0]; i.remove(); if (!f) return res(null); res({ name: f.name, text: await f.text() }); }; i.click(); setTimeout(() => { if (document.body.contains(i) && !i.files.length) { /* stays until chosen */ } }, 60000); }); }
// ---- printing: Android print framework in the app (includes Save as PDF), the browser print dialog elsewhere ----
function printHTML(html, name) {
  if (CAP) return plug('SheetPrinter').print({ html, name: name || 'Sheet Scanner' }).then(() => true).catch(() => false);
  return new Promise(res => { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    f.onload = () => { setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => { f.remove(); res(true); }, 1500); }, 250); };
    f.srcdoc = html; });
}
async function log(level, msg) { try { console[level === 'error' ? 'error' : 'log']('[' + level + ']', msg); await tx('log', 'readwrite', s => s.add({ t: Date.now(), level, msg: String(msg).slice(0, 2000) })); } catch (e) {} }
window.addEventListener('error', e => log('error', e.message));

window.api = {
  isWeb: true, platform: PLATFORM,
  async load() {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
    let recovered = null, s = null;
    for (const k of ['state', 'state.prev']) { try { const t = await get(k); if (t) { const v = JSON.parse(t); if (valid(v)) { s = v; if (k !== 'state') recovered = 'The saved data was damaged; restored the previous save.'; break; } } } catch (e) { log('error', 'load ' + k + ' ' + e); } }
    if (!s) { const b = (await keys('backups')).sort().reverse(); for (const k of b) { try { const v = JSON.parse(await get(k, 'backups')); if (valid(v)) { s = v; recovered = 'The saved data was damaged; restored a backup.'; break; } } catch (e) {} } }
    current = normalize(s || empty());
    const today = stamp().slice(0, 10); if (s && !(await keys('backups')).some(k => k.startsWith('backup_' + today))) await backup('daily');
    return { state: current, recovered, syncFolder: null, deviceId: 'device' };
  },
  async save(state) { if (!valid(state)) throw new Error('refusing to save invalid state'); const prev = await get('state'); if (prev) await put('state.prev', prev); await put('state', JSON.stringify(state)); current = state; return true; },
  saveQueue: q => put('queue', JSON.stringify(q || [])),
  loadQueue: async () => { try { const q = JSON.parse((await get('queue')) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } },
  backups: listBackups,
  backup,
  async restore(name) { const t = await get(name, 'backups'); const s = JSON.parse(t); if (!valid(s)) throw new Error('bad backup'); await backup('before-restore'); const st = normalize(s); st.settings = (current && current.settings) || st.settings; await window.api.save(st); return st; },
  exportBackup: () => saveText(`Sheet Scanner backup ${stamp().slice(0, 10)}.json`, JSON.stringify(current || empty(), null, 1), 'application/json'),
  async importBackup() { const f = await pickFile('.json,application/json'); if (!f) return null; const s = JSON.parse(f.text); if (!valid(s)) throw new Error('not a backup'); await backup('before-import'); const st = normalize(s); st.settings = (current && current.settings) || st.settings; await window.api.save(st); return st; },
  chooseSync: async () => null, syncOff: async () => null, syncNow: async () => null,
  info: async () => ({ dataDir: PLATFORM === 'android' ? 'Saved inside the Sheet Scanner app on this device' : 'Saved in this browser on this device', version: VERSION, platform: PLATFORM, device: navigator.userAgent }),
  openData: async () => null, openLogs: async () => null, openCameraPrivacy: async () => null,
  log,
  saveFiles, shareFiles,
  saveFile: (name, text) => saveText(name, text, name.endsWith('.csv') ? 'text/csv' : 'text/plain'),
  openFile: filters => pickFile(filters && filters[0] ? filters[0].extensions.map(e => '.' + e).join(',') : ''),
  savePDF: (html, name) => printHTML(html, name).then(ok => ok ? name : null),
  pdfBuffer: async () => { throw new Error('not available on this device'); },
  print: (html, name) => printHTML(html, name),
  printers: async () => [],
  onExternal: () => {}, onMenu: () => {}
};
})();
