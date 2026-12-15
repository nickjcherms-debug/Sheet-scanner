// Google account: sign in with Google, keep assessments, answer keys, templates and settings in a private app file in
// the teacher's own Google Drive (the hidden "app data" folder, which only Sheet Scanner can see), and merge it with
// this device. Scores, answers and rosters never leave the device.
(function () {
  const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
  const FILE = 'sheet-scanner-library.json';
  const SYNC_SETTINGS = ['flagBlank', 'sens', 'dupPolicy', 'sound', 'csvPick', 'mailTo', 'copies', 'autoscan'];
  let C = null;   // the app's functions, handed over by app.js at start-up (ACCT.init)
  const A = window.ACCT = { cfg: null, token: null, busy: false, err: '', api: 'https://www.googleapis.com', fetch: (u, o) => fetch(u, o), last: '' };
  const acc = () => C && C.settings().account || null;
  const $ = s => document.querySelector(s);

  async function config() {
    if (A.cfg) return A.cfg; let c = Object.assign({}, window.SS_ACCOUNT || {});
    if (c.configUrl) { try { const r = await fetch(c.configUrl, { cache: 'no-store' }); if (r.ok) { const j = await r.json(); for (const k of Object.keys(j)) if (j[k]) c[k] = j[k]; } } catch (e) {} }
    return (A.cfg = c);
  }
  A.ready = async () => { const c = await config(); return !!(C.api.isWeb ? c.webClientId : c.desktopClientId); };

  // ---- tokens (each platform signs in its own way; see C.api.google in main.js / api-web.js) ----
  async function token(interactive) {
    if (A.token && A.token.exp > Date.now() + 60000) return A.token.access;
    const c = await config(); let t = null;
    try { t = interactive ? await C.api.google.signIn(c, SCOPE, acc() && acc().email) : await C.api.google.token(c, SCOPE, acc() && acc().email); }
    catch (e) { A.err = e.message || String(e); throw e; }
    if (!t || !t.access_token) return null;
    A.token = { access: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 }; return A.token.access;
  }
  async function gfetch(path, opt = {}, retry = true) {
    const tk = await token(false); if (!tk) { const e = new Error('signin'); e.signin = true; throw e; }
    const r = await A.fetch(path.startsWith('http') ? path : A.api + path, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + tk }, opt.headers || {}) }));
    if (r.status === 401 && retry) { A.token = null; return gfetch(path, opt, false); }
    if (!r.ok) { const txt = await r.text().catch(() => ''); const e = new Error(`Google said ${r.status}${/accessNotConfigured|has not been used/.test(txt) ? ' (the Drive API is not turned on in the Google Cloud project)' : ''}`); e.status = r.status; throw e; }
    return r;
  }

  // ---- the library file ----
  function library() {
    const st = C.settings(), s = {}; SYNC_SETTINGS.forEach(k => { if (st[k] !== undefined) s[k] = st[k]; });
    return { v: 1, assessments: C.S.assessments, templates: C.S.templates || [], deleted: { a: C.S.deleted.a || {}, t: C.S.deleted.t || {} }, settings: s, settingsT: st.settingsT || 0 };
  }
  function mergeLib(local, remote) {
    const out = { v: 1, deleted: { a: {}, t: {} } };
    for (const tomb of ['a', 't']) for (const L of [local, remote]) for (const [id, t] of Object.entries((L.deleted || {})[tomb] || {})) out.deleted[tomb][id] = Math.max(out.deleted[tomb][id] || 0, t);
    const pick = (key, tomb) => { const m = new Map(); for (const L of [local, remote]) for (const x of L[key] || []) { const o = m.get(x.id); if (!o || (x.updated || 0) > (o.updated || 0)) m.set(x.id, x); }
      return [...m.values()].filter(x => !(out.deleted[tomb][x.id] >= (x.updated || 0))); };
    out.assessments = pick('assessments', 'a'); out.templates = pick('templates', 't');
    const newer = (remote.settingsT || 0) > (local.settingsT || 0) ? remote : local; out.settings = newer.settings || {}; out.settingsT = newer.settingsT || 0;
    return out;
  }
  const sig = L => JSON.stringify([L.assessments.map(a => [a.id, a.updated]).sort(), (L.templates || []).map(a => [a.id, a.updated]).sort(), L.deleted, L.settingsT]);

  async function findFile() {
    const r = await gfetch(`/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${FILE}' and trashed=false`)}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`);
    const j = await r.json(); return j.files && j.files[0] ? j.files[0].id : null;
  }
  async function readRemote(id) { const r = await gfetch(`/drive/v3/files/${id}?alt=media`); try { return await r.json(); } catch (e) { return null; } }
  async function writeRemote(id, lib) {
    const body = JSON.stringify(lib);
    if (id) { await gfetch(`/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body }); return id; }
    const b = 'ssb' + Math.random().toString(36).slice(2), meta = JSON.stringify({ name: FILE, parents: ['appDataFolder'], mimeType: 'application/json' });
    const r = await gfetch('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` });
    return (await r.json()).id;
  }

  // Pull, merge, apply locally, push if anything changed. Safe to call often.
  A.sync = async function (why) {
    if (!acc() || A.busy) return false; A.busy = true; A.err = ''; paint();
    try {
      const id = acc().fileId || await findFile(), remote = id ? (await readRemote(id)) || {} : {}, local = library(), m = mergeLib(local, remote);
      const changedHere = sig(m) !== sig(local);
      if (changedHere) {   // apply what came from other devices
        const gone = C.S.assessments.filter(a => !m.assessments.some(x => x.id === a.id) && C.S.results[a.id] && Object.keys(C.S.results[a.id]).length);
        if (gone.length) { try { await C.api.backup('before-sync-removed'); } catch (e) {} C.toast(`"${gone[0].name}"${gone.length > 1 ? ` and ${gone.length - 1} more` : ''} was deleted on another device. A backup with its scores was saved in Settings.`, 8000); }
        const curOk = m.assessments.some(a => a.id === C.S.cur);
        C.S.assessments = m.assessments.length ? m.assessments : C.S.assessments; C.S.templates = m.templates; C.S.deleted.a = m.deleted.a; C.S.deleted.t = m.deleted.t;
        if ((m.settingsT || 0) > (C.settings().settingsT || 0)) { Object.assign(C.settings(), m.settings); C.settings().settingsT = m.settingsT; }
        if (!curOk) C.S.cur = C.S.assessments[0].id;
      }
      const fileId = (!id || sig(m) !== sig(Object.assign({ assessments: [], templates: [], deleted: { a: {}, t: {} } }, remote))) ? await writeRemote(id, m) : id;
      C.settings().account = Object.assign({}, acc(), { fileId, synced: Date.now() }); A.last = sig(library());
      window.__acctSaving = true; C.save(true); window.__acctSaving = false;
      if (changedHere && why !== 'quiet') { const v = document.querySelector('nav button.on'); const n = v && v.dataset.v; if (n === 'edit') C.renderEdit(); if (n === 'home') C.renderHome(); }
      return true;
    } catch (e) {
      A.err = e.signin ? 'signin' : (e.message || String(e)); C.api.log('warn', 'account sync: ' + A.err); return false;
    } finally { A.busy = false; paint(); }
  };

  A.signIn = async function () {
    if (!(await A.ready())) { C.toast('Google sign-in is not set up yet. See "Set up Google sign-in" in the guide.', 7000); return; }
    try {
      if (!C.api.isWeb) C.toast('Finish signing in with Google in your web browser…', 9000);
      const tk = await token(true); if (!tk) return; await finishSignIn(tk);
    } catch (e) { if (!/cancel/i.test(e.message || '')) C.toast('Google sign-in did not finish: ' + (e.message || e), 7000); else C.toast('Sign-in was cancelled'); paint(); }
  };
  async function finishSignIn(tk) {
    {
      const r = await A.fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + tk } }); const u = r.ok ? await r.json() : {};
      const prev = acc(); C.settings().account = { email: u.email || '', name: u.name || u.given_name || '', fileId: prev && prev.email === u.email ? prev.fileId : null, synced: 0 };
      C.save(true); paint(); C.toast(`Signed in as ${u.email || 'your Google account'}. Syncing your assessments…`);
      if (await A.sync('signin')) C.toast('Your assessments are saved to your Google account');
    }
  }
  A.signOut = async function () { try { await C.api.google.signOut(); } catch (e) {} A.token = null; delete C.settings().account; C.save(true); paint(); C.toast('Signed out. Your assessments stay on this device.'); };

  // ---- sharing a copy with a colleague (a file sent by email; they import it) ----
  // common: colleagues keep the same sheet code (and versions), so everyone's results can be combined later
  A.shareCopy = async function (a, opt = {}) {
    const c = JSON.parse(JSON.stringify(a)); if (!opt.common) delete c.vB; const name = (a.name || 'Assessment').replace(/[^\w\- ]+/g, '').trim().slice(0, 50) || 'Assessment';
    const file = { name: `${name}${opt.common ? ' - common exam' : ''}.sheetscanner.json`, text: JSON.stringify({ sheetScanner: 'assessment', v: 1, common: !!opt.common, from: (acc() && acc().email) || '', assessment: c }, null, 1) };
    if (opt.common) { const r = await C.api.shareFiles([file], { subject: `Sheet Scanner common exam: ${a.name}`, body: `This is the common exam "${a.name}" (code ${a.id}, ${a.items.length} questions, with the answer key).\nIn Sheet Scanner: Assessments > Import shared, then pick the attached file. Print your sheets from it; they carry the same code as mine.\nAfter scanning, use Results > Common exam > Export my results and send the file back so we can combine scores.` }); if (r) C.toast('Common exam shared. Colleagues print sheets with the same code.'); return; }
    const r = await C.api.shareFiles([file], { subject: `Sheet Scanner assessment: ${a.name}`, body: `Here is a copy of "${a.name}" (${a.items.length} questions, with the answer key).\nIn Sheet Scanner: Assessments > Import a shared assessment, then pick the attached file.\nPrinted sheets from my copy won't scan into yours; print your own sheets after importing.` });
    if (r) C.toast(r.mode === 'share' ? 'Pick your email app to send the copy' : 'A new email opened. Attach the assessment file from the folder that opened.', 8000);
  };
  A.importCopy = async function () {
    const f = await C.api.openFile([{ name: 'Sheet Scanner assessment', extensions: ['json'] }]); if (!f) return;
    let j; try { j = JSON.parse(f.text); } catch (e) { C.toast("That file isn't a Sheet Scanner assessment"); return; }
    const a = j && j.sheetScanner === 'assessment' ? j.assessment : null; if (!a || !Array.isArray(a.items)) { C.toast("That file isn't a Sheet Scanner assessment"); return; }
    if (j.common) { if (C.S.assessments.some(x => x.id === a.id)) { C.S.cur = a.id; C.renderEdit(); C.toast('You already have this common exam'); return; }
      a.common = true; a.created = a.updated = C.now(); C.S.assessments.push(a); C.S.cur = a.id; C.save(); C.renderEdit(); C.toast(`Imported the common exam "${a.name}"${j.from ? ' from ' + j.from : ''}. Your sheets carry the same code (${a.id}).`, 7000); return; }
    a.id = C.uid(); a.created = a.updated = C.now(); a.items.forEach(it => it.id = C.uid(5)); delete a.vB; if (a.name && !/\(shared\)$/.test(a.name)) a.name = (a.name + ' (shared)').slice(0, 60);
    C.S.assessments.push(a); C.S.cur = a.id; C.save(); C.renderEdit(); C.toast(`Imported "${a.name}"${j.from ? ' from ' + j.from : ''}. It has its own sheet code; print new sheets for it.`, 7000);
  };

  // ---- account panel in Settings ----
  function ago(t) { if (!t) return 'not yet'; const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); }
  A.panel = function () {
    const a = acc();
    if (!a) return `<div class="panel acct" id="acct"><h3>Google account</h3><p class="note" style="margin-top:0">Sign in to keep your assessments, answer keys, templates and settings in your Google account, so they follow you to every computer, phone and tablet you sign in on. Scores, answers and rosters stay on each device.</p>
      <button class="btn primary gbtn" id="acct-in"><span class="g">G</span>Sign in with Google</button><p class="note" id="acct-msg">${A.err && A.err !== 'signin' ? C.esc(A.err) : ''}</p></div>`;
    const bad = A.err && A.err !== 'signin';
    return `<div class="panel acct" id="acct"><h3>Google account</h3><div class="acct-who"><span class="avatar">${C.esc((a.name || a.email || '?')[0].toUpperCase())}</span><div><b>${C.esc(a.name || a.email)}</b><small>${C.esc(a.email)}</small></div></div>
      <p class="note" id="acct-msg">${A.busy ? 'Syncing…' : A.err === 'signin' ? 'Sign in again to keep syncing.' : bad ? 'Last sync failed: ' + C.esc(A.err) : 'Assessments synced ' + ago(a.synced) + '.'}</p>
      <div class="row">${A.err === 'signin' ? '<button class="btn primary" id="acct-re">Sign in again</button>' : '<button class="btn" id="acct-sync">Sync now</button>'}<button class="btn" id="acct-out">Sign out</button></div>
      <p class="note">Saved in a private Sheet Scanner file in your Google Drive that only this app can open. Scores, answers and rosters are not uploaded. <a href="https://nickjcherms-debug.github.io/Sheet-scanner/privacy.html" target="_blank" rel="noopener">Privacy policy</a></p></div>`;
  };
  function paint() { const el = document.getElementById('acct'); if (el) el.outerHTML = A.panel(); const chip = document.getElementById('acctchip'); if (chip) chip.outerHTML = A.chip(); }
  A.chip = () => { const a = acc(); return `<button class="acctchip${a ? ' on' : ''}${A.err && a ? ' bad' : ''}" id="acctchip" title="${a ? C.esc(a.email) : 'Sign in with Google to sync between devices'}">${a ? C.esc((a.name || a.email || '?')[0].toUpperCase()) : '<span class="g" aria-hidden="true">G</span>Sign in'}</button>`; };
  document.addEventListener('click', e => { const id = e.target.closest('button') && e.target.closest('button').id;
    if (id === 'acct-in' || id === 'acct-re') A.signIn(); if (id === 'acct-out') A.signOut(); if (id === 'acct-sync') A.sync('manual').then(ok => ok && C.toast('Synced'));
    if (id === 'acctchip') { if (acc()) document.querySelector('nav [data-v=settings]').click(); else A.signIn(); } });

  // ---- when to sync: after changes (a few seconds later), when the app comes back to the front, and every few minutes ----
  let t = null;
  window.addEventListener('ss-saved', () => { if (!C) return; const ls = JSON.stringify(library().settings); if (ls !== A.lastSet) { A.lastSet = ls; if (!window.__acctSaving) C.settings().settingsT = Date.now(); } if (window.__acctSaving || !acc()) return; const s = sig(library()); if (s === A.last) return; clearTimeout(t); t = setTimeout(() => A.sync('quiet'), 4000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && acc()) A.sync('quiet'); });
  setInterval(() => { if (!document.hidden && acc()) A.sync('quiet'); }, 3 * 60000);
  A.init = async ctx => { C = ctx; A.lastSet = JSON.stringify(library().settings); A.start();
    // back from Google's sign-in page (web app)
    try { const back = C.api.google && C.api.google.consume ? await C.api.google.consume() : null;
      if (back && back.error) C.toast('Google sign-in did not finish: ' + back.error, 7000);
      else if (back && back.access_token) { A.token = { access: back.access_token, exp: Date.now() + (back.expires_in || 3600) * 1000 }; await finishSignIn(back.access_token); } } catch (e) { C.api.log('warn', 'signin return ' + e); } };
  A.start = () => { const hd = document.querySelector('header .devchip'); if (hd && !document.getElementById('acctchip')) hd.insertAdjacentHTML('beforebegin', A.chip()); if (acc()) A.sync('quiet'); };
  A._merge = mergeLib;
})();
