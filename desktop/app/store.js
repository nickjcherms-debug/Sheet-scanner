'use strict';
// Local data store: atomic JSON writes, previous-copy recovery, dated backups,
// and optional sync through a shared folder (one file per computer, merged on load).
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const KEEP_BACKUPS = 40;

function emptyState() {
  return { version: 2, assessments: [], templates: [], results: {}, rosters: [], bank: [], common: {}, settings: {}, deleted: { a: {}, t: {}, r: {}, ro: {}, b: {} } };
}

function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, text); fs.fsyncSync(fd); fs.closeSync(fd);
  fs.renameSync(tmp, file);
}
function readJSON(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function valid(s) { return s && typeof s === 'object' && Array.isArray(s.assessments) && s.results && typeof s.results === 'object'; }
function normalize(s) {
  const e = emptyState();
  for (const k of Object.keys(e)) if (s[k] == null) s[k] = e[k];
  for (const k of Object.keys(e.deleted)) if (!s.deleted[k]) s.deleted[k] = {};
  return s;
}

// Merge many states: newest `updated` wins per assessment/template/roster, newest `t` per result; tombstones win when newer.
function merge(states) {
  const out = emptyState();
  const pickList = (key, tomb) => {
    const m = new Map();
    for (const s of states) for (const x of s[key] || []) { const o = m.get(x.id); if (!o || (x.updated || 0) > (o.updated || 0)) m.set(x.id, x); }
    for (const s of states) for (const [id, t] of Object.entries(s.deleted[tomb] || {})) { out.deleted[tomb][id] = Math.max(out.deleted[tomb][id] || 0, t); }
    out[key] = [...m.values()].filter(x => !(out.deleted[tomb][x.id] >= (x.updated || 0)));
  };
  pickList('assessments', 'a'); pickList('templates', 't'); pickList('rosters', 'ro'); pickList('bank', 'b');
  // colleagues' common-exam results: newest export per assessment and teacher
  for (const s of states) for (const [aid, byT] of Object.entries(s.common || {})) for (const [tn, f] of Object.entries(byT)) { const C = out.common[aid] || (out.common[aid] = {}); if (!C[tn] || (f.exported || 0) > (C[tn].exported || 0)) C[tn] = f; }
  for (const s of states) for (const [k, t] of Object.entries(s.deleted.r || {})) out.deleted.r[k] = Math.max(out.deleted.r[k] || 0, t);
  for (const s of states) for (const [aid, rows] of Object.entries(s.results || {})) for (const [sid, r] of Object.entries(rows)) {
    if ((out.deleted.r[aid + '/' + sid] || 0) >= r.t || (out.deleted.a[aid] || 0) >= r.t) continue;
    const R = out.results[aid] || (out.results[aid] = {});
    if (!R[sid] || r.t > R[sid].t) R[sid] = r;
  }
  return out;
}

function create(dir, log) {
  fs.mkdirSync(dir, { recursive: true });
  const FILE = path.join(dir, 'data.json'), PREV = path.join(dir, 'data.prev.json'), BK = path.join(dir, 'backups'), CFG = path.join(dir, 'config.json');
  fs.mkdirSync(BK, { recursive: true });
  let cfg = {}; try { cfg = readJSON(CFG); } catch (e) {}
  if (!cfg.deviceId) { cfg.deviceId = os.hostname().replace(/[^\w-]/g, '').slice(0, 24) + '-' + crypto.randomBytes(3).toString('hex'); saveCfg(); }
  function saveCfg() { try { writeAtomic(CFG, JSON.stringify(cfg, null, 1)); } catch (e) { log('error', 'config: ' + e); } }
  let current = null, recovered = null, listeners = [], watcher = null, lastOwnWrite = 0, pollTimer = null;

  function loadLocal() {
    for (const f of [FILE, PREV]) {
      if (!fs.existsSync(f)) continue;
      try { const s = readJSON(f); if (valid(s)) { if (f === PREV) recovered = 'The main data file was damaged; restored the previous save.'; return normalize(s); } } catch (e) { log('error', `load ${f}: ${e}`); }
    }
    const bks = listBackups();
    for (const b of bks) { try { const s = readJSON(path.join(BK, b.name)); if (valid(s)) { recovered = `The data file was damaged; restored the backup from ${b.date}.`; return normalize(s); } } catch (e) {} }
    if (fs.existsSync(FILE)) { try { fs.copyFileSync(FILE, path.join(dir, `data.damaged-${Date.now()}.json`)); } catch (e) {} recovered = 'The data file could not be read and no backup was usable. A copy was kept in the data folder.'; }
    return emptyState();
  }
  function syncDir() { return cfg.syncFolder ? path.join(cfg.syncFolder, 'Sheet Scanner sync') : null; }
  function readSyncStates() {
    const d = syncDir(); if (!d || !fs.existsSync(d)) return [];
    const out = [];
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith('.json') || f === cfg.deviceId + '.json') continue;
      try { const s = readJSON(path.join(d, f)); if (valid(s)) out.push(normalize(s)); } catch (e) { log('warn', `sync read ${f}: ${e}`); }
    }
    return out;
  }
  function writeSync(state) {
    const d = syncDir(); if (!d) return;
    try { fs.mkdirSync(d, { recursive: true }); lastOwnWrite = Date.now(); writeAtomic(path.join(d, cfg.deviceId + '.json'), JSON.stringify(state)); }
    catch (e) { log('warn', 'sync write: ' + e); }
  }
  function withSettings(merged, local) { merged.settings = local.settings || {}; return merged; }

  function load() {
    const local = loadLocal();
    current = cfg.syncFolder ? withSettings(merge([local, ...readSyncStates()]), local) : local;
    startWatch();
    const r = recovered; recovered = null;
    return { state: current, recovered: r, syncFolder: cfg.syncFolder || null, deviceId: cfg.deviceId };
  }
  function save(state) {
    if (!valid(state)) throw new Error('refusing to save invalid state');
    const text = JSON.stringify(state);
    if (fs.existsSync(FILE)) { try { fs.copyFileSync(FILE, PREV); } catch (e) {} }
    writeAtomic(FILE, text);
    current = state;
    writeSync(state);
    return true;
  }
  function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; }
  function backup(reason) {
    const s = current || loadLocal();
    const name = `backup_${stamp()}_${String(reason || 'manual').replace(/[^\w-]/g, '').slice(0, 20)}.json`;
    writeAtomic(path.join(BK, name), JSON.stringify(s));
    const all = listBackups();
    for (const b of all.slice(KEEP_BACKUPS)) { try { fs.unlinkSync(path.join(BK, b.name)); } catch (e) {} }
    return name;
  }
  function listBackups() {
    let names = []; try { names = fs.readdirSync(BK).filter(f => /^backup_.*\.json$/.test(f)); } catch (e) {}
    return names.map(name => { const st = fs.statSync(path.join(BK, name)); const m = /^backup_(\d{4}-\d\d-\d\d)_(\d\d)(\d\d)(\d\d)_?(.*)\.json$/.exec(name) || [];
      let counts = null; try { const s = readJSON(path.join(BK, name)); counts = { assessments: s.assessments.length, scores: Object.values(s.results).reduce((n, r) => n + Object.keys(r).length, 0) }; } catch (e) {}
      return { name, date: m[1] ? `${m[1]} ${m[2]}:${m[3]}` : st.mtime.toISOString(), reason: m[5] || '', size: st.size, mtime: st.mtimeMs, counts }; })
      .sort((a, b) => b.name.localeCompare(a.name));
  }
  function restore(name) {
    if (!/^backup_[\w-]+\.json$/.test(name)) throw new Error('bad backup name');
    const s = readJSON(path.join(BK, name)); if (!valid(s)) throw new Error('That backup is not readable');
    backup('before-restore');
    const st = normalize(s); st.settings = (current && current.settings) || st.settings;
    // a restore must win over other computers in sync, so restamp everything
    const now = Date.now(); st.assessments.forEach(a => a.updated = now); Object.values(st.results).forEach(R => Object.values(R).forEach(r => r.t = Math.max(r.t, now)));
    save(st); return st;
  }
  function exportTo(file) { writeAtomic(file, JSON.stringify(current || loadLocal(), null, 1)); }
  function importFrom(file) {
    const s = readJSON(file); if (!valid(s)) throw new Error('That file is not a Sheet Scanner backup');
    backup('before-import');
    const st = normalize(s); st.settings = (current && current.settings) || st.settings; save(st); return st;
  }
  function dailyBackup() {
    try { if (!fs.existsSync(FILE)) return; const today = stamp().slice(0, 10); if (!listBackups().some(b => b.name.startsWith('backup_' + today))) { current = loadLocal(); backup('daily'); } }
    catch (e) { log('error', 'daily backup: ' + e); }
  }
  function setSyncFolder(folder) {
    if (folder) { fs.accessSync(folder, fs.constants.W_OK); }
    cfg.syncFolder = folder || null; saveCfg(); stopWatch();
    if (folder) { backup('before-sync'); const res = load(); save(res.state); return res; }
    return { state: current, syncFolder: null };
  }
  function syncNow() { if (!cfg.syncFolder) return null; const local = current || loadLocal(); current = withSettings(merge([local, ...readSyncStates()]), local); save(current); return current; }
  function stopWatch() { try { watcher && watcher.close(); } catch (e) {} watcher = null; clearInterval(pollTimer); pollTimer = null; }
  function startWatch() {
    stopWatch(); const d = syncDir(); if (!d) return;
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) { log('warn', 'sync folder unavailable: ' + e); return; }
    let t = null;
    const changed = () => { if (Date.now() - lastOwnWrite < 1500) return; clearTimeout(t); t = setTimeout(() => {
      try { const before = JSON.stringify(current); const s = syncNow(); if (s && JSON.stringify(s) !== before) listeners.forEach(fn => fn(s)); } catch (e) { log('warn', 'sync merge: ' + e); } }, 800); };
    try { watcher = fs.watch(d, changed); } catch (e) { log('warn', 'watch: ' + e); }
    pollTimer = setInterval(changed, 60000);
  }
  const QF = path.join(dir, 'review-queue.json');
  function saveQueue(q) { try { writeAtomic(QF, JSON.stringify(q || [])); } catch (e) { log('error', 'queue save: ' + e); } return true; }
  function loadQueue() { try { const q = readJSON(QF); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  return { saveQueue, loadQueue, load, save, backup, listBackups, restore, exportTo, importFrom, dailyBackup, setSyncFolder, syncNow, onExternalChange: fn => listeners.push(fn) };
}
module.exports = { create, merge, emptyState };
