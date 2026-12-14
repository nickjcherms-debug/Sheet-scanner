(function () {
'use strict';
const SS = window.SS, AN = window.AN, api = window.api;
const $ = s => document.querySelector(s), esc = SS.esc;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const uid = n => { let s = ''; const a = new Uint8Array(n || 6); crypto.getRandomValues(a); for (const v of a) s += ALPH[v % ALPH.length]; return s; };
const now = () => Date.now();
const r2 = v => Math.round(v * 100) / 100;
window.addEventListener('error', e => api.log('error', `${e.message} @${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => api.log('error', 'promise: ' + (e.reason && e.reason.stack || e.reason)));
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

/* ============ state ============ */
let S = null, INFO = {}, SYNC = null; const WEB = !!api.isWeb; const PDFHINT = 'In the print screen, pick your printer, or choose Save as PDF to keep a file';   // phone/tablet/browser build: no shared-folder sync, no data folder
const Q = [], LOG = []; const tally = { ok: 0, rv: 0, x: 0 };
let saveT = null, saving = Promise.resolve();
function save(now_) { clearTimeout(saveT); const run = () => { saving = saving.then(() => api.save(S)).catch(e => { toast('Could not save. Check the log folder.'); api.log('error', 'save ' + e); }); };
  if (now_) run(); else saveT = setTimeout(run, 250); window.dispatchEvent(new Event('ss-saved')); }
function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms || 3600); }
const getA = id => S.assessments.find(a => a.id === id);
const settings = () => S.settings;
function defaults() {
  const st = S.settings; if (st.flagBlank === undefined) st.flagBlank = true; if (st.sens === undefined) st.sens = 0; if (!st.cam) st.cam = {}; if (st.autoscan === undefined) st.autoscan = true;
  if (!S.assessments.length) S.assessments.push(sample());
  if (!S.cur || !getA(S.cur)) S.cur = S.assessments[0].id;
}
function newItem(t = 'M', n = 4, sec = '') { return { id: uid(5), sec, t, n: t === 'T' ? 2 : n, key: [], pts: t === 'P' ? n - 1 : 1, w: 1, partial: false, pc: {}, note: '' }; }
function sample() {
  const sA = { id: uid(4), name: 'Vocabulary' }, sB = { id: uid(4), name: 'Concepts' }, sC = { id: uid(4), name: 'Short answer' };
  const items = []; const k = 'BDACABDCCA';
  for (let i = 0; i < 10; i++) { const it = newItem('M', 4, sA.id); it.key = ['ABCD'.indexOf(k[i])]; items.push(it); }
  [0, 1, 1, 0].forEach(v => { const it = newItem('T', 2, sB.id); it.key = [v]; items.push(it); });
  const s1 = newItem('S', 5, sB.id); s1.key = [0, 2, 3]; s1.pts = 2; s1.partial = true; items.push(s1);
  [3, 0, 5, 2].forEach(v => { const it = newItem('J', 6, sB.id); it.key = [v]; items.push(it); });
  const p = newItem('P', 5, sC.id); p.note = '4 pts: claim + two pieces of evidence. 2 pts: claim with one piece. 0: no claim.'; items.push(p);
  items[0].pc = { 2: 50 }; items[0].note = 'C earns half credit: partially correct definition.';
  return { id: uid(), sample: true, name: 'Sample quiz (edit or delete)', instructions: 'Answer every question. You may not use notes.', sections: [sA, sB, sC], items, created: now(), updated: now() };
}
function touch(a) { if (a.vB && a.vB.length !== a.items.length) a.vB = SS.shuffleOrder(a, a.vScope); a.updated = now(); save(); }
function keyHash(a) { const s = JSON.stringify(a.items.map(it => [it.t, it.n, it.key, it.pts, it.w, it.partial, it.pc])); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const resultsOf = a => S.results[a.id] || {};
const scanned = a => Object.keys(resultsOf(a)).length;

/* ============ navigation ============ */
const VIEWS = ['home', 'edit', 'scan', 'review', 'results', 'settings', 'guide'];
function show(v, anchor) { document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v)); VIEWS.forEach(x => $('#v-' + x).hidden = x !== v); CURVIEW = v; banners(); renderTip(v); render(v, anchor); window.scrollTo(0, 0); }
let CURVIEW = 'home';
function render(v, anchor) { if (v === 'home') renderHome(); if (v === 'guide') { $('#v-guide').innerHTML = window.GUIDE.html(); if (anchor) { const el = document.getElementById(anchor); if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 30); } } if (v === 'edit') renderEdit(); if (v === 'review') renderReview(); if (v === 'scan') renderClassSet(); if (v === 'results') renderResults(); if (v === 'settings') renderSettings(); }
document.querySelector('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });
$('#devchip').addEventListener('click', () => show('settings'));
$('#brand').addEventListener('click', () => show('home'));
$('#help-btn').addEventListener('click', () => show('guide'));
document.addEventListener('click', e => { const g = e.target.closest('[data-guide]'); if (g) { e.preventDefault(); show('guide', g.dataset.guide); } const go = e.target.closest('[data-go-view]'); if (go) { if (go.dataset.aid) S.cur = go.dataset.aid; show(go.dataset.goView); } });
/* tips: one short "what to do here" note per screen, dismissible */
const TIPS = {
  edit: ['Make the answer sheet here.', 'Name it, set the number of questions, click the right answer for each one (or type the key), then print. The preview on the right is exactly what prints.', 'make'],
  scan: ['Slide one sheet at a time under the camera.', 'Let go so it lies flat and follow the message (Move closer, Hold still). When the outline turns green the scanner reads it, clicks, and shows what it read. A student who already has a score is not counted twice. Copier PDFs and phone photos can be dropped in the box below.', 'scan'],
  review: ['Settle anything the scanner wasn\'t sure about.', 'Look at the picture, pick what you see, press Enter. Letters and numbers on the keyboard pick answers; Backspace leaves it blank.', 'review'],
  results: ['Scores, question analysis and exports.', 'Score bands, standards mastery (tag questions with a standard on the Assessments tab), question quality flags, trends, and combined results for common exams. Pick a class to see who hasn\'t turned in a sheet. Email the CSV files (Aeries import, scores, question analysis, answers) or print result slips to hand back (IDs only, no names).', 'results'],
  settings: ['Camera, reading sensitivity, rosters, backups and sync.', 'If marks are being missed, raise the sensitivity. If the camera isn\'t found, use Check again and the troubleshooting steps.', 'camera'] };
function renderTip(v) { const t = TIPS[v], hid = (S && settings().tipsHidden) || {}; const box = $('#tipbar'); if (!t || hid[v]) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="tip"><div><b>${t[0]}</b> ${t[1]} <a data-guide="g-${t[2]}">Show me how</a></div><button class="x" data-tipx="${v}" aria-label="Hide this tip">Hide tip</button></div>`; }
$('#tipbar').addEventListener('click', e => { const x = e.target.closest('[data-tipx]'); if (!x) return; settings().tipsHidden = Object.assign({}, settings().tipsHidden, { [x.dataset.tipx]: true }); save(); renderTip(CURVIEW); });
function renderBadge() { if (typeof renderBadgeAll === 'function' && S) renderBadgeAll(); else $('#rv-badge').textContent = Q.length || ''; }
const opts = (sel, list = S.assessments) => list.map(a => `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}${list === S.assessments ? ` (${a.id})` : ''}</option>`).join('');
let BN_HIDE = '';
function banners() {
  const out = [];
  if (CURVIEW !== 'scan' || BN_HIDE === CAM.state) { $('#banners').innerHTML = ''; return; }
  if (CAM.state === 'disconnected') out.push(`<div class="bn bad">The document camera was disconnected. Plug it back in; scanning resumes on its own. <button class="btn small" data-bn="settings">Camera settings</button></div>`);
  if (CAM.state === 'none') out.push(`<div class="bn bad">No camera found. Connect your document camera, or upload scans instead. <button class="btn small" data-bn="settings">Troubleshoot</button></div>`);
  if (CAM.state === 'blocked') out.push(`<div class="bn bad">${esc(CAM.msg)} <button class="btn small" data-bn="settings">Fix it</button></div>`);
  $('#banners').innerHTML = out.map(h => h.replace('</div>', ' <button class="btn small" data-bnx="1" aria-label="Dismiss">Dismiss</button></div>')).join('');
}
$('#banners').addEventListener('click', e => { if (e.target.dataset.bn) show(e.target.dataset.bn); if (e.target.dataset.bnx) { BN_HIDE = CAM.state; banners(); } });

/* ============ assessment editor ============ */
let PV = 'A', DET = new Set(), UNDO = [], dragFrom = null;
function snapshot(a) { UNDO.push({ id: a.id, json: JSON.stringify(a) }); if (UNDO.length > 60) UNDO.shift(); }
function undo() { const u = UNDO.pop(); if (!u) { toast('Nothing to undo'); return; } const i = S.assessments.findIndex(a => a.id === u.id); if (i < 0) return; S.assessments[i] = JSON.parse(u.json); S.assessments[i].updated = now(); S.cur = u.id; save(); renderEdit(); toast('Undone'); }
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'e-count') { e.preventDefault(); const b = document.getElementById('e-setcount'); if (b) b.click(); } });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && CURVIEW === 'edit' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); undo(); } });
function locked(a) { return scanned(a) > 0; }
function renderEdit() {
  const a = getA(S.cur), Lo = SS.L(a), lk = locked(a), sc = SS.score(a, a.items.map(it => it.t === 'P' ? [it.n - 1] : it.key));
  const noKey = a.items.filter(it => it.t !== 'P' && !(it.key || []).length).length;
  const stale = Object.values(resultsOf(a)).filter(r => r.kh !== keyHash(a) && r.resp).length;
  $('#v-edit').innerHTML = `
  <div class="row between" style="margin-bottom:14px">
    <div class="row"><label class="f">Assessment<select id="a-pick" style="min-width:260px">${opts(S.cur)}</select></label>
      <div class="row" style="align-self:flex-end"><button class="btn dark" id="a-new">New</button><select id="a-tpl" aria-label="New from template" style="max-width:200px"><option value="">New from template…</option>${S.templates.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div></div>
    <div class="row" style="align-self:flex-end"><button class="btn small" id="a-undo" ${UNDO.length ? '' : 'disabled'}>Undo</button><button class="btn small" id="a-dup">Duplicate</button><button class="btn small" id="a-savetpl">Save as template</button><button class="btn small" id="a-del">Delete</button><button class="btn small" id="a-share" title="Email a copy of this assessment and its key to a colleague">Share a copy</button><button class="btn small" id="a-common" title="Colleagues print the same sheet code, so everyone's results can be combined on the Results tab">Share as common exam</button><button class="btn small" id="a-import" title="Add an assessment a colleague sent you">Import shared</button></div>
  </div>
  <div id="a-conf"></div>
  <div class="split">
   <div>
    <div class="panel">
      <div class="row" style="align-items:flex-end;margin-bottom:12px"><label class="f" style="flex:1 1 300px">Title<input type="text" id="e-name" maxlength="56" value="${esc(a.name)}"></label><span class="pill">Code ${a.id}</span></div>
      <label class="f">Instructions printed on the sheet<textarea id="e-instr" maxlength="320" placeholder="e.g. Answer every question. Calculators allowed.">${esc(a.instructions || '')}</textarea></label>
      <div style="margin-top:12px"><div class="f" style="font-size:13px;color:var(--mute);font-weight:600;margin-bottom:4px">Sections</div>
        <div class="secs">${(a.sections || []).map(s => `<span class="row" style="gap:2px"><input type="text" data-sec="${s.id}" value="${esc(s.name)}" maxlength="30" aria-label="Section name"><button class="btn icon" data-secdel="${s.id}" title="Remove section" aria-label="Remove section ${esc(s.name)}">×</button></span>`).join('')}<button class="btn small" id="e-secadd">Add section</button></div></div>
    </div>
    <div class="panel"><h3>Sheet options</h3>
      ${a.items.some(it => it.t === 'P') ? `<label class="f" style="margin-bottom:12px">Short-answer questions<select id="e-sa"${lk ? ' disabled' : ''}><option value="sheet"${a.saMode !== 'screen' ? ' selected' : ''}>Fill in the point bubbles on each sheet before scanning</option><option value="screen"${a.saMode === 'screen' ? ' selected' : ''}>Scan first, then enter points on screen (Review tab)</option></select></label>` : ''}
      <div class="row" style="margin-bottom:12px;align-items:flex-end"><label class="f">Sheet language<select id="e-lang"><option value="">English</option><option value="es"${a.lang === 'es' ? ' selected' : ''}>Español (student sheets)</option></select></label>
        <label class="chk" title="${a.items.length > 30 ? 'Large print holds up to 30 questions' : 'Bigger bubbles and numbers, two columns'}"><input type="checkbox" id="e-large"${a.large && a.items.length <= 30 ? ' checked' : ''}${lk || a.items.length > 30 ? ' disabled' : ''}> Large print (up to 30 questions)</label></div>
      <label class="f">Versions<select id="e-ver"${lk ? ' disabled' : ''}><option value="">One version</option><option value="AB"${a.vB ? ' selected' : ''}>Versions A and B (same questions, different order)</option></select></label>
      ${a.vB ? `<div class="row" style="margin-top:8px"><select id="e-vscope"${lk ? ' disabled' : ''} aria-label="How to shuffle"><option value="sec"${a.vScope !== 'all' ? ' selected' : ''}>Shuffle within each section</option><option value="all"${a.vScope === 'all' ? ' selected' : ''}>Shuffle all questions</option></select><button class="btn small" id="e-reshuffle"${lk ? ' disabled' : ''}>Reshuffle B</button></div>
      <p class="note">Version B prints the same questions in a new order with its own key. The instructor key PDF lists the B order so you can rearrange your test document to match. Scores and analysis always use version A numbering.</p>` : ''}
    </div>
    <div class="panel">
      <div class="row between"><h3 style="margin:0">Questions and answer key</h3><span><b>${a.items.length}</b> of 100 · <b>${sc.p}</b> points · <span class="pill">${Lo.name} layout</span></span></div>
      ${lk ? `<div class="lock">${scanned(a)} sheet${scanned(a) > 1 ? 's have' : ' has'} been scanned for this assessment, so the question layout is locked (printed sheets depend on it). You can still change answers, points, weights, partial credit and notes. To change the questions themselves, duplicate the assessment.</div>` : ''}
      ${stale ? `<div class="lock">The key changed after ${stale} sheet${stale > 1 ? 's were' : ' was'} scored. <button class="btn small primary" id="e-regrade">Regrade ${stale} sheet${stale > 1 ? 's' : ''}</button></div>` : ''}
      ${noKey ? `<p class="warnline" style="margin:6px 0">${noKey} question${noKey > 1 ? 's have' : ' has'} no answer yet and won't be scored.</p>` : ''}
      ${lk ? '' : `<div class="row" style="margin:10px 0;align-items:flex-end">
        <label class="f">Number of questions<span class="row" style="gap:6px"><input type="number" id="e-count" min="1" max="100" value="${a.items.length}" style="width:84px"><button class="btn small dark" id="e-setcount">Set</button></span></label>
        <label class="f">Type for new questions<select id="e-addtype">${Object.entries(SS.TYPES).map(([k, t]) => `<option value="${k}"${k === (a.items[a.items.length - 1] || {}).t ? ' selected' : ''}>${t.l}</option>`).join('')}</select></label>
        <span style="flex:1"></span><button class="btn small" id="e-setall">Make every question this type</button></div><div id="e-countconf"></div>`}
      <div class="row" style="margin:6px 0 10px"><input type="text" id="e-key" placeholder="Type or paste the key: BDACA TFTF AC…  or  BDACABDC" style="flex:1 1 280px"><button class="btn small" id="e-keygo">Fill key</button></div>
      <div class="scroll"><table class="q"><thead><tr><th></th><th>#</th><th>Section</th><th title="Standard or skill (optional). Used for the mastery report on the Results tab.">Standard</th><th>Type</th><th>Choices</th><th>Answer</th><th class="num">Points</th><th class="num">Weight</th><th></th></tr></thead><tbody id="qrows">${a.items.map((it, i) => qRow(a, it, i, lk)).join('')}</tbody></table></div>
      ${a.items.length ? '' : '<div class="empty"><b>No questions yet</b>Add questions above.</div>'}
    </div>
    <details class="panel" id="bank"${BANK.open ? ' open' : ''}><summary><b>Question bank</b> <span class="pill">${(S.bank || []).length} saved</span></summary>
      <p class="note">Save questions with their answer, points, partial credit, notes and standard, then add them to any assessment.</p>
      <div class="row"><button class="btn small" id="b-saveall"${a.items.length ? '' : ' disabled'}>Save all ${a.items.length} questions to the bank</button><input type="text" id="b-filter" placeholder="Filter by standard, assessment or note" value="${esc(BANK.f)}" style="flex:1 1 200px" aria-label="Filter the question bank"></div>
      <div class="scroll" style="max-height:300px;overflow:auto;margin-top:8px"><table><thead><tr><th></th><th>Question</th><th>Standard</th><th>Type</th><th>Answer</th><th class="num">Points</th></tr></thead><tbody id="b-rows">${bankRows()}</tbody></table></div>
      <div class="row" style="margin-top:8px"><button class="btn small primary" id="b-add"${lk ? ' disabled title="This assessment has scanned sheets, so questions can\'t be added"' : ''}>Add selected to this assessment</button><button class="btn small" id="b-del">Remove selected from the bank</button></div>
    </details>
   </div>
   <div class="preview">
     <div class="row between" style="margin-bottom:10px"><div class="seg" role="group" aria-label="Preview"><button data-pv="A" aria-pressed="${PV === 'A'}">Student sheet${a.vB ? ' A' : ''}</button>${a.vB ? `<button data-pv="B" aria-pressed="${PV === 'B'}">Sheet B</button>` : ''}<button data-pv="key" aria-pressed="${PV === 'key'}">Instructor key</button></div>
       <div class="row">${a.vB ? `<select id="a-pver" aria-label="Which version to print"><option value="AB"${settings().printVer !== 'A' && settings().printVer !== 'B' ? ' selected' : ''}>Alternate A, B</option><option value="A"${settings().printVer === 'A' ? ' selected' : ''}>A only</option><option value="B"${settings().printVer === 'B' ? ' selected' : ''}>B only</option></select>` : ''}<label class="f" style="flex-direction:row;align-items:center">Copies <input type="number" id="a-copies" value="${settings().copies || 1}" min="1" max="200" style="width:72px"></label></div></div>
     <div class="sheet" id="a-preview"></div>
     <div class="row" style="margin-top:10px"><button class="btn primary" id="p-print">Print student sheets</button><button class="btn" id="p-pdf">Student PDF</button><button class="btn" id="p-key">Instructor key PDF</button><button class="btn small" id="p-keyprint">Print key</button></div>
     <p class="note">The QR code holds only the assessment code, layout and version. Answers, notes and partial credit appear only on the instructor key.</p>
   </div>
  </div>`;
  renderPreview();
}
// Question bank: saved questions (answer, points, standard...) that can be added to any assessment.
const BANK = { open: false, f: '' };
function bankRows() { const f = BANK.f.trim().toLowerCase(), list = (S.bank || []).filter(b => !f || [b.label, b.std, b.note].join(' ').toLowerCase().includes(f)).sort((x, y) => (x.std || '~').localeCompare(y.std || '~', undefined, { numeric: true }) || x.label.localeCompare(y.label, undefined, { numeric: true }));
  return list.map(b => `<tr><td><input type="checkbox" class="bpick" data-b="${b.id}" aria-label="Select ${esc(b.label)}"></td><td>${esc(b.label)}${b.note ? `<div class="note" style="margin:0">${esc(b.note.slice(0, 80))}</div>` : ''}</td><td>${esc(b.std || '')}</td><td>${SS.TYPES[b.t].short}</td><td>${b.t === 'P' ? '0–' + (b.n - 1) : esc(SS.keyLabel(b))}</td><td class="num">${SS.itemPoints(b)}</td></tr>`).join('') || `<tr><td colspan="6" class="note">${(S.bank || []).length ? 'Nothing matches the filter.' : 'No saved questions yet.'}</td></tr>`; }
const ITEM_KEYS = ['t', 'n', 'key', 'pts', 'w', 'partial', 'pc', 'note', 'std'];
function qRow(a, it, i, lk) {
  const Lo = SS.L(a), mx = SS.maxChoices(it.t, Lo), T = SS.TYPES[it.t], dis = lk ? ' disabled' : '';
  const choiceOpts = it.t === 'T' ? '<option>2</option>' : Array.from({ length: mx - T.min + 1 }, (_, j) => T.min + j).map(v => `<option value="${v}"${v === it.n ? ' selected' : ''}>${it.t === 'P' ? '0–' + (v - 1) + ' pts' : v}</option>`).join('');
  const ans = it.t === 'P' ? '<span class="pill">Teacher scores 0–' + (it.n - 1) + '</span>' : `<div class="chs">${SS.labels(it).map((L, k) => `<button class="ch" data-k="${k}" aria-pressed="${(it.key || []).includes(k)}" aria-label="Question ${i + 1} answer ${L}">${L}</button>`).join('')}</div>`;
  const open = DET.has(it.id);
  let row = `<tr data-i="${i}"${lk ? '' : ' draggable="true"'}><td class="h" title="${lk ? '' : 'Drag to reorder'}">${lk ? '' : '⠿'}</td><td><b>${i + 1}</b></td>
   <td><select class="sec" aria-label="Section"><option value="">None</option>${(a.sections || []).map(s => `<option value="${s.id}"${s.id === it.sec ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></td>
   <td><input class="std" type="text" maxlength="24" value="${esc(it.std || '')}" placeholder="e.g. RL.8.1" aria-label="Standard for question ${i + 1}" style="width:96px"></td>
   <td><select class="t"${dis} aria-label="Type">${Object.entries(SS.TYPES).map(([k, t]) => `<option value="${k}"${k === it.t ? ' selected' : ''}>${t.short}</option>`).join('')}</select></td>
   <td><select class="n"${dis || (it.t === 'T' ? ' disabled' : '')} aria-label="Choices">${choiceOpts}</select></td>
   <td>${ans}</td>
   <td class="num">${it.t === 'P' ? it.n - 1 : `<input class="pts" type="number" min="0" max="100" step="0.5" value="${it.pts}" aria-label="Points">`}</td>
   <td class="num"><input class="w" type="number" min="0" max="10" step="0.25" value="${SS.weight(it)}" aria-label="Weight"></td>
   <td class="acts"><button class="btn icon" data-act="det" title="Partial credit and notes" aria-expanded="${open}">${open ? '▴' : '▾'}${(it.note || Object.keys(it.pc || {}).length || it.partial) ? '•' : ''}</button>${lk ? '' : `<button class="btn icon" data-act="up" title="Move up" aria-label="Move up">↑</button><button class="btn icon" data-act="down" title="Move down" aria-label="Move down">↓</button><button class="btn icon" data-act="dup" title="Duplicate" aria-label="Duplicate">⧉</button><button class="btn icon" data-act="del" title="Delete" aria-label="Delete">×</button>`}</td></tr>`;
  if (open) {
    let pc = '';
    if (it.t === 'S') pc = `<label class="chk"><input type="checkbox" class="partial"${it.partial ? ' checked' : ''}> Partial credit: each correct pick earns its share, each wrong pick subtracts one share</label>`;
    else if (it.t !== 'P') pc = `<div class="pc"><span style="font-weight:600;font-size:13px">Partial credit for other answers (%):</span>${SS.labels(it).map((L, k) => (it.key || []).includes(k) ? '' : `<label>${L}<input type="number" class="pcv" data-k="${k}" min="0" max="100" step="5" value="${(it.pc || {})[k] || ''}" placeholder="0"></label>`).join('')}</div>`;
    row += `<tr class="det" data-i="${i}"><td></td><td colspan="9">${pc}<label class="f" style="margin-top:8px">Explanation or grading notes (instructor key only)<textarea class="note" maxlength="600">${esc(it.note || '')}</textarea></label></td></tr>`;
  }
  return row;
}
let pvT; function renderPreview() { clearTimeout(pvT); pvT = setTimeout(() => { const a = getA(S.cur); if (PV === 'B' && !a.vB) PV = 'A'; if ($('#a-preview')) $('#a-preview').innerHTML = SS.sheetSVG(SS.versionView(a, PV === 'B' ? 'B' : 'A'), { key: PV === 'key' }); }, 60); }
const printVer = a => a.vB ? (settings().printVer || 'AB') : 'A';
function rerow(a, i) { const tr = document.querySelector(`#qrows tr[data-i="${i}"]:not(.det)`); const det = document.querySelector(`#qrows tr.det[data-i="${i}"]`); if (det) det.remove(); if (tr) tr.outerHTML = qRow(a, a.items[i], i, locked(a)); renderPreview(); }
function clampLayout(a) {
  const Lo = SS.L(a); let changed = 0;
  a.items.forEach(it => { const mx = SS.maxChoices(it.t, Lo); if (it.n > mx) { it.n = mx; it.key = (it.key || []).filter(k => k < mx); if (it.t === 'P') it.pts = mx - 1; changed++; } });
  if (changed) toast(`${Lo.name} layout allows fewer choices; ${changed} question${changed > 1 ? 's were' : ' was'} trimmed`);
}
const V = $('#v-edit');
V.addEventListener('input', e => { const a = getA(S.cur), t = e.target;
  if (t.id === 'b-filter') { BANK.f = t.value; $('#b-rows').innerHTML = bankRows(); return; }
  if (t.id === 'e-name') { a.name = t.value || 'Untitled'; touch(a); renderPreview(); const o = $('#a-pick').selectedOptions[0]; if (o) o.textContent = `${a.name} (${a.id})`; return; }
  if (t.id === 'e-instr') { a.instructions = t.value; touch(a); renderPreview(); return; }
  if (t.dataset.sec) { const s = a.sections.find(x => x.id === t.dataset.sec); s.name = t.value; touch(a); renderPreview(); return; }
  const tr = t.closest('tr[data-i]'); if (!tr) return; const i = +tr.dataset.i, it = a.items[i];
  if (t.classList.contains('pts')) { it.pts = Math.max(0, +t.value || 0); touch(a); }
  if (t.classList.contains('w')) { it.w = Math.max(0, +t.value); touch(a); }
  if (t.classList.contains('note')) { it.note = t.value; touch(a); }
  if (t.classList.contains('std')) { it.std = t.value.trim().slice(0, 24); touch(a); }
  if (t.classList.contains('pcv')) { it.pc = it.pc || {}; const v = Math.max(0, Math.min(100, +t.value || 0)); if (v) it.pc[t.dataset.k] = v; else delete it.pc[t.dataset.k]; touch(a); }
});
V.addEventListener('change', e => { const a = getA(S.cur), t = e.target;
  if (t.id === 'a-pick') { S.cur = t.value; DET.clear(); save(); renderEdit(); return; }
  if (t.id === 'a-tpl') { const tp = S.templates.find(x => x.id === t.value); if (!tp) return; const c = JSON.parse(JSON.stringify(tp)); c.id = uid(); c.name = tp.name; c.created = c.updated = now(); delete c.tplOf; S.assessments.push(c); S.cur = c.id; save(); renderEdit(); toast('New assessment created from the template'); return; }
  if (t.id === 'a-copies') { settings().copies = Math.max(1, Math.min(200, +t.value || 1)); save(); return; }
  if (t.id === 'a-pver') { settings().printVer = t.value; save(); return; }
  if (t.id === 'e-sa') { snapshot(a); a.saMode = t.value; touch(a); renderPreview(); return; }
  if (t.id === 'e-lang') { if (t.value) a.lang = t.value; else delete a.lang; touch(a); renderPreview(); return; }
  if (t.id === 'e-large') { snapshot(a); if (t.checked) a.large = true; else delete a.large; clampLayout(a); touch(a); renderEdit(); return; }
  if (t.id === 'e-ver') { snapshot(a); if (t.value) { a.vScope = a.vScope || 'sec'; a.vB = SS.shuffleOrder(a, a.vScope); PV = 'B'; } else { delete a.vB; PV = 'A'; } touch(a); renderEdit(); return; }
  if (t.id === 'e-vscope') { snapshot(a); a.vScope = t.value; a.vB = SS.shuffleOrder(a, a.vScope); touch(a); renderEdit(); return; }
  if (t.classList.contains('partial')) { const i = +t.closest('tr').dataset.i; snapshot(a); a.items[i].partial = t.checked; touch(a); return; }
  const tr = t.closest('tr[data-i]:not(.det)'); if (!tr) return; const i = +tr.dataset.i, it = a.items[i];
  snapshot(a);
  if (t.classList.contains('sec')) { it.sec = t.value; touch(a); renderPreview(); return; }
  if (t.classList.contains('t')) { const Lo = SS.L(a); it.t = t.value; const T = SS.TYPES[it.t]; it.n = it.t === 'T' ? 2 : Math.min(SS.maxChoices(it.t, Lo), Math.max(T.min, it.n)); it.key = []; it.pc = {}; if (it.t === 'P') it.pts = it.n - 1; }
  if (t.classList.contains('n')) { it.n = +t.value; it.key = (it.key || []).filter(k => k < it.n); Object.keys(it.pc || {}).forEach(k => { if (+k >= it.n) delete it.pc[k]; }); if (it.t === 'P') it.pts = it.n - 1; }
  touch(a); rerow(a, i);
});
V.addEventListener('click', async e => { const a = getA(S.cur), t = e.target.closest('button'); if (!t) return;
  if (t.dataset.pv) { PV = t.dataset.pv; document.querySelectorAll('[data-pv]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pv === PV)); renderPreview(); return; }
  if (t.classList.contains('ch')) { const i = +t.closest('tr').dataset.i, it = a.items[i], k = +t.dataset.k; snapshot(a);
    it.key = it.t === 'S' ? (it.key.includes(k) ? it.key.filter(x => x !== k) : [...it.key, k].sort((x, y) => x - y)) : (it.key[0] === k ? [] : [k]); if (it.pc) delete it.pc[k];
    touch(a); if (scanned(a)) renderEdit(); else { rerow(a, i); refreshEditHeader(); } return; }
  const tr = t.closest('tr[data-i]');
  if (tr && t.dataset.act) { const i = +tr.dataset.i, it = a.items[i];
    if (t.dataset.act === 'det') { DET.has(it.id) ? DET.delete(it.id) : DET.add(it.id); rerow(a, i); return; }
    snapshot(a);
    if (t.dataset.act === 'up' && i > 0) [a.items[i - 1], a.items[i]] = [a.items[i], a.items[i - 1]];
    if (t.dataset.act === 'down' && i < a.items.length - 1) [a.items[i + 1], a.items[i]] = [a.items[i], a.items[i + 1]];
    if (t.dataset.act === 'dup') { if (a.items.length >= 100) { toast('An assessment holds at most 100 questions'); UNDO.pop(); return; } const c = JSON.parse(JSON.stringify(it)); c.id = uid(5); a.items.splice(i + 1, 0, c); clampLayout(a); }
    if (t.dataset.act === 'del') { a.items.splice(i, 1); }
    touch(a); renderEdit(); return; }
  switch (t.id) {
    case 'a-new': { const c = { id: uid(), name: 'New assessment', instructions: '', sections: [], items: Array.from({ length: 20 }, () => newItem()), created: now(), updated: now() }; S.assessments.push(c); S.cur = c.id; UNDO = []; save(); renderEdit(); $('#e-name').select(); break; }
    case 'a-undo': undo(); break;
    case 'a-share': if (window.ACCT) ACCT.shareCopy(a); break;
    case 'a-common': if (window.ACCT) { a.common = true; touch(a); ACCT.shareCopy(a, { common: true }); } break;
    case 'a-import': if (window.ACCT) ACCT.importCopy(); break;
    case 'a-dup': { const c = JSON.parse(JSON.stringify(a)); c.id = uid(); c.name = (a.name + ' (copy)').slice(0, 56); c.created = c.updated = now(); c.items.forEach(it => it.id = uid(5)); S.assessments.push(c); S.cur = c.id; save(); renderEdit(); toast('Duplicated. The copy has its own sheet code.'); break; }
    case 'a-savetpl': { const c = JSON.parse(JSON.stringify(a)); c.id = 'T' + uid(5); c.updated = now(); const ex = S.templates.findIndex(x => x.name === a.name); if (ex >= 0) S.templates[ex] = c; else S.templates.push(c); save(); renderEdit(); toast(`Saved "${a.name}" as a template`); break; }
    case 'a-del': if (S.assessments.length < 2) { toast('Keep at least one assessment'); break; }
      $('#a-conf').innerHTML = `<div class="lock">Delete "${esc(a.name)}" and its ${scanned(a)} score${scanned(a) === 1 ? '' : 's'}? A backup is made first. <button class="btn small primary" id="a-delyes">Delete</button> <button class="btn small" id="a-delno">Cancel</button></div>`; break;
    case 'a-delno': $('#a-conf').innerHTML = ''; break;
    case 'a-delyes': await api.backup('before-delete'); S.deleted.a[a.id] = now(); delete S.results[a.id]; S.assessments = S.assessments.filter(x => x.id !== a.id); S.cur = S.assessments[0].id; save(); renderEdit(); toast('Deleted. A backup was saved in Settings.'); break;
    case 'e-secadd': snapshot(a); a.sections = a.sections || []; a.sections.push({ id: uid(4), name: 'Section ' + String.fromCharCode(65 + a.sections.length) }); touch(a); renderEdit(); break;
    case 'e-setcount': case 'e-countyes': { const want = Math.max(1, Math.min(100, Math.round(+$('#e-count').value || 1))), cur = a.items.length; $('#e-count').value = want;
      if (want === cur) break;
      if (want < cur && t.id !== 'e-countyes') { const losing = a.items.slice(want), keyed = losing.filter(it => (it.key || []).length || it.note).length;
        if (keyed) { $('#e-countconf').innerHTML = `<div class="lock">Going to ${want} removes questions ${want + 1}–${cur}; ${keyed} of them ${keyed > 1 ? 'have' : 'has'} answers or notes. <button class="btn small primary" id="e-countyes">Remove them</button> <button class="btn small" id="e-countno">Keep them</button></div>`; break; } }
      snapshot(a); if (want > cur) { const ty = $('#e-addtype').value, last = a.items[cur - 1]; for (let j = cur; j < want; j++) a.items.push(newItem(ty, last && last.t === ty ? last.n : SS.TYPES[ty].def, last ? last.sec : '')); } else a.items.length = want;
      clampLayout(a); touch(a); renderEdit(); toast(want > cur ? `Now ${want} questions (${want - cur} added)` : `Now ${want} questions. Undo brings the others back.`); break; }
    case 'e-countno': $('#e-countconf').innerHTML = ''; $('#e-count').value = a.items.length; break;
    case 'e-setall': { const ty = $('#e-addtype').value; snapshot(a); const Lo = SS.L(a); a.items.forEach(it => { if (it.t !== ty) { it.t = ty; it.n = ty === 'T' ? 2 : Math.min(SS.maxChoices(ty, Lo), SS.TYPES[ty].def); it.key = []; it.pc = {}; if (ty === 'P') it.pts = it.n - 1; } }); touch(a); renderEdit(); break; }
    case 'e-keygo': { const raw = $('#e-key').value.trim().toUpperCase(); if (!raw) break; snapshot(a);
      // Letters fill one question each; spaces and commas are optional separators. A select-all question takes a whole group, e.g. "AC".
      const toks = raw.split(/[\s,;]+/).filter(Boolean); let ti = 0, ci = 0, bad = 0, n = 0;
      for (const it of a.items) { if (it.t === 'P') continue; if (ti >= toks.length) break; const lab = SS.labels(it); let chars;
        if (it.t === 'S') { chars = toks[ti].slice(ci).split(''); ti++; ci = 0; } else { chars = [toks[ti][ci]]; ci++; if (ci >= toks[ti].length) { ti++; ci = 0; } }
        const ks = [...new Set(chars.map(c => lab.indexOf(c)))]; if (!ks.length || ks.some(k => k < 0)) { bad++; continue; } it.key = ks.sort((x, y) => x - y); n++; }
      touch(a); renderEdit(); toast(bad ? `Filled ${n}; ${bad} entr${bad > 1 ? 'ies' : 'y'} didn't fit that question's choices` : `Key filled for ${n} questions (short-answer items skipped)`); break; }
    case 'e-regrade': regrade(a); break;
    case 'b-saveall': { S.bank = S.bank || []; let added = 0, upd = 0;
      a.items.forEach((it, i) => { const src = a.id + ':' + it.id, b = S.bank.find(x => x.src === src), e = JSON.parse(JSON.stringify(Object.fromEntries(ITEM_KEYS.map(k => [k, it[k]]))));
        Object.assign(e, { src, label: `${a.name} #${i + 1}`, updated: now() }); if (b) { Object.assign(b, e); upd++; } else { S.bank.push(Object.assign({ id: 'B' + uid(6) }, e)); added++; } });
      BANK.open = true; save(); renderEdit(); toast(`${added} question${added === 1 ? '' : 's'} added to the bank${upd ? `, ${upd} updated` : ''}`); break; }
    case 'b-add': { const ids = [...V.querySelectorAll('.bpick:checked')].map(c => c.dataset.b); if (!ids.length) { toast('Tick the questions to add'); break; }
      if (a.items.length + ids.length > 100) { toast('An assessment holds at most 100 questions'); break; } snapshot(a);
      ids.forEach(id => { const b = S.bank.find(x => x.id === id); if (b) a.items.push(Object.assign(newItem(b.t, b.n), JSON.parse(JSON.stringify(Object.fromEntries(ITEM_KEYS.map(k => [k, b[k]])))), { id: uid(5), sec: '' })); });
      clampLayout(a); touch(a); renderEdit(); toast(`Added ${ids.length} question${ids.length === 1 ? '' : 's'} at the end`); break; }
    case 'b-del': { const ids = new Set([...V.querySelectorAll('.bpick:checked')].map(c => c.dataset.b)); if (!ids.size) { toast('Tick the questions to remove'); break; }
      ids.forEach(id => { S.deleted.b = S.deleted.b || {}; S.deleted.b[id] = now(); }); S.bank = S.bank.filter(b => !ids.has(b.id)); save(); renderEdit(); toast(`Removed ${ids.size} from the bank`); break; }
    case 'e-reshuffle': snapshot(a); a.vB = SS.shuffleOrder(a, a.vScope); touch(a); PV = 'B'; renderEdit(); toast('Version B reshuffled'); break;
    case 'p-print': { const ok = await api.print(SS.studentDoc(a, settings().copies || 1, printVer(a))); if (ok && !WEB) toast('Sent to the printer'); break; }
    case 'p-pdf': { const f = await api.savePDF(SS.studentDoc(a, settings().copies || 1, printVer(a)), `${fname(a)} - student sheets.pdf`); if (f) toast(WEB ? PDFHINT : 'Student PDF saved'); break; }
    case 'p-key': { const f = await api.savePDF(SS.instructorDoc(a), `${fname(a)} - INSTRUCTOR KEY.pdf`); if (f) toast(WEB ? PDFHINT : 'Instructor key PDF saved'); break; }
    case 'p-keyprint': await api.print(SS.instructorDoc(a)); break;
  }
});
V.addEventListener('toggle', e => { if (e.target.id === 'bank') BANK.open = e.target.open; }, true);
V.addEventListener('click', e => { const t = e.target.closest('[data-secdel]'); if (!t) return; const a = getA(S.cur); snapshot(a); a.sections = a.sections.filter(s => s.id !== t.dataset.secdel); a.items.forEach(it => { if (it.sec === t.dataset.secdel) it.sec = ''; }); touch(a); renderEdit(); });
function refreshEditHeader() { const a = getA(S.cur); const noKey = a.items.filter(it => it.t !== 'P' && !(it.key || []).length).length; const w = V.querySelector('p.warnline'); if (!noKey && w) w.remove(); else if (noKey && w) w.textContent = `${noKey} question${noKey > 1 ? 's have' : ' has'} no answer yet and won't be scored.`; }
// drag to reorder
V.addEventListener('dragstart', e => { const tr = e.target.closest && e.target.closest('tr[draggable]'); if (!tr) return; dragFrom = +tr.dataset.i; tr.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
V.addEventListener('dragover', e => { const tr = e.target.closest && e.target.closest('#qrows tr[data-i]'); if (dragFrom == null || !tr) return; e.preventDefault(); document.querySelectorAll('#qrows tr.over').forEach(x => x.classList.remove('over')); tr.classList.add('over'); });
V.addEventListener('drop', e => { const tr = e.target.closest && e.target.closest('#qrows tr[data-i]'); if (dragFrom == null || !tr) return; e.preventDefault(); const a = getA(S.cur), to = +tr.dataset.i; if (to !== dragFrom) { snapshot(a); const [m] = a.items.splice(dragFrom, 1); a.items.splice(to, 0, m); touch(a); } dragFrom = null; renderEdit(); });
V.addEventListener('dragend', () => { dragFrom = null; document.querySelectorAll('#qrows tr.drag,#qrows tr.over').forEach(x => x.classList.remove('drag', 'over')); });
const fname = a => a.name.replace(/[^\w\- ]+/g, '').trim() || a.id;

/* ============ scanning ============ */
let seq = 0;
// Student ID: read from the bubbles only (the handwritten boxes are for people, not the scanner).
function idCheck(sh, d, loc) {
  const crop = SS.idCrop(loc), rostered = (S.rosters || []).some(r => r.ids.length);
  if (!sh.id) { sh.issues.push({ kind: 'id', msg: 'The bubbled student ID could not be read.', digits: d.digits || [null, null, null, null, null, null], crop }); return; }
  if (rostered && !onRoster(sh.id)) sh.issues.push({ kind: 'roster', msg: `ID ${sh.id} isn't on any class roster.`, val: sh.id, crop });
}
function onRoster(id) { const rs = S.rosters || []; return !rs.length || rs.some(r => r.ids.includes(id)); }
const viewOf = sh => { const a = getA(sh.assign); return a ? SS.versionView(a, sh.ver === 'B' ? 'B' : 'A') : null; };
// locs: one or more located frames of the same sheet (camera bursts are averaged, then cross-checked).
function grade(sh, locs, a, ver) {
  if (!Array.isArray(locs)) locs = [locs]; const loc = locs[0];
  sh.assign = a.id; sh.issues = []; sh.ver = a.vB ? (ver === 'B' ? 'B' : 'A') : '';
  const view = SS.versionView(a, sh.ver), scs = locs.map(l => SS.scoreBubbles(l, view)), sc = SS.fuseScores(scs), d = SS.decide(sc, view, settings().sens);
  sh.resp = d.resp; sh.id = d.id;   // resp is in this sheet's own question order until commit
  // reliability: a sheet that cannot be lined up shows many problems at once, or needed the maximum nudge
  // glare is a lighting problem, not a sign the sheet is misaligned, so it doesn't count here
  const itemIssues = d.issues.filter(x => x.is !== 'blank' && x.is !== 'glare').length, offs = Object.values(loc.offs || {}).concat([loc.idOff || [0, 0]]);
  sh.unreliable = itemIssues > Math.max(5, view.items.length * .3) || (!d.id && d.issues.filter(x => x.is !== 'glare').length > Math.max(5, view.items.length * .4)) || offs.some(o => Math.abs(o[0]) > 1.6 || Math.abs(o[1]) > 1.6);
  // frames that disagree on an answer: send that question to review instead of trusting the average
  const per = scs.length > 1 ? scs.map(x => SS.decide(x, view, settings().sens)) : [];
  if (per.length) view.items.forEach((_, i) => { if (d.resp[i] == null) return; const seen = new Set(per.map(p => p.resp[i] == null ? 'x' : p.resp[i].join(','))); if (seen.size > 1 && !d.issues.some(x => x.i === i)) { d.issues.push({ i, is: 'unclear', sug: d.resp[i] }); sh.resp[i] = null; } });
  if (per.length && d.id && per.some(p => p.id && p.id !== d.id)) { sh.id = null; d.digits = d.id.split('').map(Number); }
  idCheck(sh, d, loc);
  const MSG = { multi: 'More than one bubble is filled', unclear: 'Two marks look alike (possible erasure)', light: 'A mark is too light to trust', blank: 'Nothing is bubbled', glare: 'Glare covers this question in the picture' };
  d.issues.sort((x, y) => x.i - y.i).forEach(x => { if (x.is === 'blank' && !settings().flagBlank && view.items[x.i].t !== 'P') { sh.resp[x.i] = []; return; }
    sh.issues.push({ kind: 'item', i: x.i, is: x.is, msg: MSG[x.is] + (view.items[x.i].t === 'P' ? ' (short-answer points)' : ''), sug: x.sug, pick: [...x.sug], crop: SS.itemCrop(loc, view, x.i) }); });
  sh.preview = annotate(loc, view, sh);
}
// The sheet as the scanner saw it, with what it read: green rings = answers taken, orange = sent to review.
function annotate(loc, view, sh) {
  try { const ppm = 2.4, c = SS.cropCanvas(loc.img, loc.H, 0, 0, SS.PW, SS.PH, ppm), x = c.getContext('2d'), Lo = SS.L(view);
    const ring = (mx, my, r, col) => { x.strokeStyle = col; x.lineWidth = 2.2; x.beginPath(); x.arc(mx * ppm, my * ppm, r * ppm, 0, 7); x.stroke(); };
    const flagged = new Set(sh.issues.filter(i => i.kind === 'item').map(i => i.i));
    view.items.forEach((it, i) => { const o = SS.offFor(loc, view, i);
      if (flagged.has(i)) { const [bx, by] = SS.bub(Lo, i, 0), [ex] = SS.bub(Lo, i, it.n - 1); x.strokeStyle = '#e08a00'; x.lineWidth = 2.5; x.strokeRect((bx - Lo.r - .8 + o[0]) * ppm, (by - Lo.r - .8 + o[1]) * ppm, (ex - bx + 2 * Lo.r + 1.6) * ppm, (2 * Lo.r + 1.6) * ppm); return; }
      (sh.resp[i] || []).forEach(k => { const [bx, by] = SS.bub(Lo, i, k); ring(bx + o[0], by + o[1], Lo.r + .5, '#1f9d55'); }); });
    if (sh.id) { const o = loc.idOff || [0, 0]; sh.id.split('').forEach((dg, col) => { const [bx, by] = SS.idb(col, +dg); ring(bx + o[0], by + o[1], 2.6, '#1f9d55'); }); }
    return c.toDataURL('image/jpeg', .75); } catch (e) { return null; }
}
function thumb(img) { const c = document.createElement('canvas'), s = Math.min(1, 700 / Math.max(img.width, img.height)); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  const t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d').putImageData(img, 0, 0); c.getContext('2d').drawImage(t, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); }
// frames: [{img, q}] of one sheet. Returns the sheet record, or {fail} for live camera frames that should be retried.
function processFrames(frames, src, opt = {}) {
  const locs = frames.map(f => SS.locate(f.img, f.q)).filter(l => l.ok); const first = frames[0];
  if (!locs.length) { const loc0 = SS.locate(first.img, first.q); if (opt.live) return { fail: loc0.error };
    // Nothing that looks like an answer sheet (no QR code, no corner squares): skip it instead of filling Review with junk.
    if (!first.q && !SS.findQR(first.img)) { const sh = { n: nextN(), src, issues: [], notSheet: true, discarded: true, thumb: thumb(first.img) }; tally.x++; LOG.unshift(sh); renderLog(); return sh; } const sh = { n: nextN(), src, issues: [{ kind: 'manual', msg: loc0.error + ' Enter this sheet by hand, or discard it and rescan.', thumb: thumb(first.img), aid: S.cur, ver: 'A', id: '', ans: [] }] }; addSheet(sh); return sh; }
  const loc = locs[0], same = locs.filter(l => l.code && loc.code && l.code.id === loc.code.id && l.code.ver === loc.code.ver); const use = loc.code ? same : [loc];
  const sh = { n: nextN(), src, issues: [] }; const a = loc.code && getA(loc.code.id);
  if (a && loc.code.layout !== SS.layoutKey(a)) { sh.issues.push({ kind: 'manual', msg: 'This sheet was printed before the number of questions changed, so its layout no longer matches. Enter it by hand.', thumb: SS.pageCrop(loc), aid: a.id, ver: loc.code.ver || 'A', id: '', ans: [] }); }
  else if (a && loc.code.ver === 'B' && !a.vB) { sh.issues.push({ kind: 'manual', msg: 'This is a version B sheet, but version B has since been turned off for this assessment. Enter it by hand.', thumb: SS.pageCrop(loc), aid: a.id, ver: 'A', id: '', ans: [] }); }
  else if (!a) { sh._loc = loc; sh.issues.push({ kind: 'assign', msg: loc.code ? `Sheet code ${loc.code.id} isn't one of the assessments on this computer. Choose which assessment this is.` : 'The QR code could not be read. Choose which assessment this is.', aid: S.cur, ver: (loc.code && loc.code.ver) || 'A', crop: SS.pageCrop(loc) }); }
  else { grade(sh, use, a, loc.code.ver);
    // a hidden corner is placed from the QR code; the marks printed beside the answer rows must then confirm the alignment
    if (opt.live && use.some(l => l.markers < 4) && !(loc.code.track && use.every(l => l.trk && l.trk.size >= SS.trackRows(a).length * .8))) return { fail: 'Only 3 corner squares are in view and the marks beside the answer rows could not confirm the alignment. Show all four corners.' };
    if (opt.live && (opt.glareTry || 0) < 3 && sh.issues.some(x => x.is === 'glare')) return { fail: 'Glare is washing out part of the sheet. Tilt the sheet or the camera, or move the lamp.', glare: true };
    if (sh.unreliable) { if (opt.live) return { fail: 'The sheet could not be lined up reliably.' };
      sh.issues = [{ kind: 'manual', msg: (loc.srcPpm || loc.ppm) < 2.6 ? 'This photo was taken too far away to read the bubbles reliably. Retake it closer (the sheet should fill most of the picture), or enter it by hand.' : 'This sheet could not be lined up reliably (folded, cut off, or blurry). Rescan it, or enter it by hand.', thumb: SS.pageCrop(loc), aid: a.id, ver: sh.ver || 'A', id: sh.id || '', ans: (sh.resp || []).map(r => r || []) }]; } }
  if ((loc.srcPpm || loc.ppm) < 2.6 && opt.live) sh.lowres = true;
  addSheet(sh); showLast(sh); return sh;
}
const processImage = (img, src, opt = {}) => processFrames([{ img, q: opt.qr }], src, opt);
function showLast(sh) { const box = $('#last'); if (!box) return; if (!sh.preview) { box.hidden = true; return; } box.hidden = false; box.querySelector('img').src = sh.preview;
  box.querySelector('.cap').textContent = sh.rejected ? (sh.dupSame ? `ID ${sh.id} was already scanned. Ignored.` : `ID ${sh.id} already has a score, so this repeat was not counted.`) : sh.done ? `ID ${sh.id}: ${sh.score.s} / ${sh.score.p}. Green rings show what was read.` : `Sent to Review: ${sh.issues.length} item${sh.issues.length > 1 ? 's' : ''} (orange boxes) need a look.`; }
function nextN() { seq = Math.max(seq, ...Q.map(x => x.n), 0) + 1; return seq; }
function addSheet(sh) { LOG.unshift(sh); if (!sh.issues.length) commit(sh); else { Q.push(sh); tally.rv++; persistQ(); } renderLog(); renderBadge(); if (CURVIEW === 'review') renderReview(); }
function commit(sh) {
  const a = getA(sh.assign); if (!a) { toast('That assessment was deleted'); return; }
  const base = SS.toBase(viewOf(sh), sh.resp);
  const sc = SS.score(a, base); const R = S.results[a.id] || (S.results[a.id] = {}); const prev = R[sh.id];
  // Repeat submissions: a second sheet for an ID that already has a score is not counted (unless the teacher chooses otherwise).
  if (prev && !sh.allowReplace) { const pol = settings().dupPolicy || 'reject', same = JSON.stringify(prev.resp || null) === JSON.stringify(base);
    if (same || pol === 'reject') { sh.rejected = true; sh.dupSame = same; sh.score = { s: prev.s, p: prev.p }; sh._loc = null; sh.issues = []; const qi = Q.indexOf(sh); if (qi >= 0) { Q.splice(qi, 1); tally.rv--; } tally.x++; persistQ();
      toast(same ? `ID ${sh.id} was already scanned (same sheet). Ignored.` : `ID ${sh.id} already has a score (${prev.s} / ${prev.p}). This repeat was not counted.`); return 'dup'; }
    if (pol === 'ask') { sh.issues.push({ kind: 'dup', msg: `ID ${sh.id} already has a score of ${prev.s} / ${prev.p} from ${new Date(prev.t).toLocaleDateString()}. This sheet scores ${sc.s} / ${sc.p}.` }); if (Q.indexOf(sh) < 0) { Q.push(sh); tally.rv++; } persistQ(); return 'ask'; } }
  const hist = prev ? [...(prev.history || []), { s: prev.s, p: prev.p, t: prev.t, src: prev.src }].slice(-10) : [];
  R[sh.id] = { s: sc.s, p: sc.p, sec: sc.sec, t: now(), resp: base, ver: sh.ver || '', src: sh.src, kh: keyHash(a), history: hist };
  delete S.deleted.r[a.id + '/' + sh.id]; save();
  sh.done = true; sh.score = sc; sh._loc = null; sh.issues = []; tally.ok++; const qi = Q.indexOf(sh); if (qi >= 0) { Q.splice(qi, 1); tally.rv--; } persistQ();
  if (prev) toast(`ID ${sh.id} was scanned before; the new score replaces it (history kept)`);
}
function discard(sh) { const qi = Q.indexOf(sh); if (qi >= 0) { Q.splice(qi, 1); tally.rv--; } sh.discarded = true; sh.issues = []; sh._loc = null; tally.x++; persistQ(); renderLog(); renderBadge(); renderReview(); }
// Unfinished reviews are saved so closing the app loses nothing. Image data for unknown sheets is dropped; those become hand-entry.
let pqT; function persistQ(soon) { clearTimeout(pqT); pqT = setTimeout(() => api.saveQueue(Q.map(sh => { const c = Object.assign({}, sh); delete c._loc; c.issues = sh.issues.map(is => is.kind === 'assign' ? { kind: 'manual', msg: 'Choose the assessment and enter this sheet by hand.', thumb: is.crop, aid: is.aid, ver: is.ver || 'A', id: '', ans: [] } : is); return c; })), soon ? 300 : 0); }
async function regrade(a) { await api.backup('before-regrade'); let n = 0; const kh = keyHash(a); for (const [, r] of Object.entries(resultsOf(a))) { if (!r.resp) continue; const sc = SS.score(a, r.resp); if (sc.s !== r.s || sc.p !== r.p) { r.history = [...(r.history || []), { s: r.s, p: r.p, t: r.t, src: 'before regrade' }].slice(-10); } r.s = sc.s; r.p = sc.p; r.sec = sc.sec; r.kh = kh; r.t = now(); n++; } save(); renderEdit(); toast(`Regraded ${n} sheet${n === 1 ? '' : 's'} with the current key`); }

/* camera */
const CAM = { stream: null, state: 'unknown', msg: '', devices: [], timer: null, armed: true, miss: 0, busy: false, wanted: false, res: '' };
const video = $('#video'), ov = $('#overlay'), work = document.createElement('canvas');
function setStatus(t, cls, t2) { const s = $('#status'); s.textContent = t; s.className = 'status' + (cls ? ' ' + cls : ''); if (t2 != null) $('#status2').textContent = t2;
  const c = $('#camsay'); if (c) { c.hidden = !CAM.stream; c.textContent = t; c.className = 'camsay' + (cls ? ' ' + cls : ''); } }   // the message also sits on the camera picture, where a teacher holding a phone is looking
function chip() { const c = $('#devchip'); const map = { ok: ['ok', `Camera ready${CAM.res ? ' · ' + CAM.res : ''}`], live: ['ok', 'Camera on'], none: ['bad', 'No camera'], disconnected: ['bad', 'Camera disconnected'], blocked: ['bad', 'Camera blocked'], lowres: ['warn', 'Camera: low resolution'], unknown: ['', WEB ? 'Camera: tap Start on Scan' : 'Checking camera…'] };
  const [cls, txt] = map[CAM.state] || map.unknown; c.className = 'devchip ' + cls; c.querySelector('span').textContent = txt; $('#set-badge').textContent = ['none', 'disconnected', 'blocked'].includes(CAM.state) ? '!' : ''; banners(); if (CURVIEW === 'settings') renderSettings(); }
async function listDevices() { try { CAM.devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { CAM.devices = []; } fillPick(); return CAM.devices; }
function preferred() { const c = settings().cam || {}; return CAM.devices.find(d => d.deviceId === c.id) || CAM.devices.find(d => c.label && d.label === c.label) || null; }
function fillPick() { const p = preferred(); $('#cam-pick').innerHTML = CAM.devices.length ? CAM.devices.map((d, i) => `<option value="${esc(d.deviceId)}"${p && p.deviceId === d.deviceId ? ' selected' : ''}>${esc(d.label || 'Camera ' + (i + 1))}</option>`).join('') : '<option value="">No camera found</option>'; }
function camError(e) { const n = e && e.name; if (n === 'NotReadableError' || n === 'TrackStartError') return 'The camera is in use by another app (Zoom, Teams, or the Camera app). Close that app, then try again.';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Windows is blocking camera access for desktop apps. Turn on camera access in Windows privacy settings.';
  if (n === 'OverconstrainedError' || n === 'NotFoundError') return 'The selected camera is not available. Choose another camera.'; return String(e && e.message || e); }
async function openCam(deviceId) {
  const tryOpen = c => navigator.mediaDevices.getUserMedia({ video: c, audio: false });
  try { const st = await tryOpen({ deviceId: deviceId ? { exact: deviceId } : undefined, facingMode: deviceId ? undefined : { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }); const tr = st.getVideoTracks()[0]; try { const cap = tr.getCapabilities ? tr.getCapabilities() : {}; if (cap.focusMode && cap.focusMode.includes('continuous')) await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {} return st; }
  catch (e) { if (e.name === 'OverconstrainedError') return tryOpen({ deviceId: deviceId ? { exact: deviceId } : undefined }); throw e; }
}
async function startCam(silent) {
  await listDevices(); if (!CAM.devices.length && !WEB) { CAM.state = 'none'; chip(); if (!silent) setStatus('No camera found', 'bad', 'Connect the document camera by USB. It will be picked up automatically.'); return false; }
  const dev = preferred() || CAM.devices[0] || { deviceId: '' }; const id = $('#cam-pick').value || dev.deviceId;
  try { CAM.stream = await openCam(id); } catch (e) { CAM.state = 'blocked'; CAM.msg = camError(e); chip(); setStatus('Camera could not start', 'bad', CAM.msg); api.log('warn', 'camera: ' + e.name + ' ' + e.message); return false; }
  const tr = CAM.stream.getVideoTracks()[0], st = tr.getSettings(); await listDevices();
  const d = CAM.devices.find(x => x.deviceId === st.deviceId) || dev; settings().cam = { id: d.deviceId, label: d.label }; save(); fillPick();
  CAM.res = `${st.width}×${st.height}`; CAM.state = (st.width * st.height < 1280 * 720) ? 'lowres' : 'live';
  tr.addEventListener('ended', () => { if (CAM.wanted) { CAM.state = 'disconnected'; chip(); stopCam(true); setStatus('Camera disconnected', 'bad', 'Plug the camera back in; scanning resumes on its own.'); } });
  video.srcObject = CAM.stream; video.hidden = false; $('#cam-idle').hidden = true; await video.play().catch(() => {});
  $('#cam-toggle').textContent = 'Stop camera'; $('#cam-snap').disabled = false; CAM.armed = true; CAM.miss = 0; CAM.wanted = true; chip();
  setStatus('Ready for a sheet', '', CAM.state === 'lowres' ? `Low camera resolution (${CAM.res}). Fill more of the view with the sheet, or use a higher-resolution camera.` : 'Slide a sheet under the camera. Keep all four corner squares in view.');
  try { actx = actx || new AudioContext(); actx.resume(); } catch (e) {}   // iPhone/iPad only allow sound after a tap
  tick(); return true;
}
function stopCam(keepWanted) { if (CAM.stream) CAM.stream.getTracks().forEach(t => t.stop()); CAM.stream = null; clearTimeout(CAM.timer); if (!keepWanted) CAM.wanted = false;
  video.hidden = true; $('#cam-idle').hidden = false; $('#camsay').hidden = true; $('#cam-toggle').textContent = 'Start camera'; $('#cam-snap').disabled = true; ov.getContext('2d').clearRect(0, 0, ov.width, ov.height);
  if (!keepWanted) { if (CAM.state === 'live' || CAM.state === 'lowres') CAM.state = 'ok'; chip(); setStatus('Camera off', '', 'Or upload scanned sheets below.'); } }
navigator.mediaDevices && navigator.mediaDevices.addEventListener('devicechange', async () => {
  const before = CAM.devices.map(d => d.deviceId).join(); await listDevices(); if (before === CAM.devices.map(d => d.deviceId).join()) return;
  const want = settings().cam || {}; const back = CAM.devices.find(d => d.deviceId === want.id || (want.label && d.label === want.label));
  if (CAM.stream && !CAM.stream.getVideoTracks().some(t => t.readyState === 'live')) { stopCam(true); CAM.state = 'disconnected'; }
  if (!CAM.stream && CAM.wanted && back) { toast('Camera reconnected'); await startCam(true); return; }
  if (!CAM.stream && !CAM.wanted) { CAM.state = CAM.devices.length ? 'ok' : WEB ? 'unknown' : 'none'; }
  if (CAM.stream && !CAM.devices.some(d => d.deviceId === (CAM.stream.getVideoTracks()[0].getSettings().deviceId))) { stopCam(true); CAM.state = 'disconnected'; }
  chip();
});
$('#cam-toggle').addEventListener('click', () => CAM.stream ? stopCam() : startCam());
$('#cam-pick').addEventListener('change', async () => { const d = CAM.devices.find(x => x.deviceId === $('#cam-pick').value); if (d) { settings().cam = { id: d.deviceId, label: d.label }; save(); } if (CAM.stream) { stopCam(); startCam(); } });
$('#cam-flip').addEventListener('change', e => { settings().mirror = e.target.checked; save(); });
$('#cam-auto').addEventListener('change', e => { settings().autoscan = e.target.checked; save(); });
// maxSide: a reduced copy for the per-tick checks (copying a full 4K frame five times a second is slow on phones)
function grab(maxSide) { const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null; const k = maxSide ? Math.min(1, maxSide / Math.max(vw, vh)) : 1, w = Math.round(vw * k), h = Math.round(vh * k); work.width = w; work.height = h; const c = work.getContext('2d', { willReadFrequently: true }); c.save(); if ($('#cam-flip').checked) { c.translate(w, 0); c.scale(-1, 1); } c.drawImage(video, 0, 0, w, h); c.restore(); return c.getImageData(0, 0, w, h); }
function drawOv(q, w, h, col) { const r = ov.getBoundingClientRect(); ov.width = r.width; ov.height = r.height; const c = ov.getContext('2d'); c.clearRect(0, 0, ov.width, ov.height); if (!q) { c.strokeStyle = 'rgba(255,255,255,.45)'; c.setLineDash([10, 8]); c.lineWidth = 2; const hh = ov.height * .9, ww = hh * 215.9 / 279.4; c.strokeRect((ov.width - ww) / 2, ov.height * .05, ww, hh); return; }
  const s = Math.min(ov.width / w, ov.height / h), ox = (ov.width - w * s) / 2, oy = (ov.height - h * s) / 2, fl = $('#cam-flip').checked;
  const poly = (pts, lw, fill) => { if (fl) pts = pts.map(p => [w - p[0], p[1]]); c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](ox + p[0] * s, oy + p[1] * s)); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } c.lineWidth = lw; c.stroke(); };
  c.strokeStyle = col; c.lineJoin = 'round';
  if (q.location) { poly(SS.qrCorners(q.location), 4); return; }
  if (q.corners) { const P = q.corners, ord = [P[0], P[1], P[3], P[2]], G = '#3fbf75', O = '#e9a23b', found = q.found || [true, true, true, true];
    targetFrame(c, ox, oy, w * s, h * s);
    poly(ord, 2, col === G ? 'rgba(63,191,117,.12)' : 'rgba(233,162,59,.10)');
    const r = Math.max(9, Math.hypot(P[0][0] - P[1][0], P[0][1] - P[1][1]) * s * 7 / 191.9 * .75);   // corner squares are 7 mm
    // green with a check = a corner square confirmed by the QR code; orange = seen but not yet confirmed; dashed = hidden, placed from the QR code
    P.forEach((p, i) => { const x = ox + (fl ? w - p[0] : p[0]) * s, y = oy + p[1] * s, ok = found[i] && q.qr; c.lineWidth = 4; c.strokeStyle = ok ? G : O; c.setLineDash(found[i] ? [] : [6, 5]);
      c.strokeRect(x - r, y - r, 2 * r, 2 * r); c.setLineDash([]);
      if (ok) { c.beginPath(); c.moveTo(x - r * .45, y); c.lineTo(x - r * .1, y + r * .35); c.lineTo(x + r * .5, y - r * .4); c.lineWidth = 3; c.stroke(); } });
    const n = found.filter(Boolean).length, lab = q.qr ? `Corners ${n}/4  ·  QR ✓` : `Corners ${n}/4  ·  finding the QR code…`; c.font = '600 15px system-ui,sans-serif'; const tw = c.measureText(lab).width;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(10, 10, tw + 20, 28); c.fillStyle = n >= 3 && q.qr ? G : O; c.fillText(lab, 20, 29);
    if (q.prog > 0) { const cx = ox + (fl ? w - (P[0][0] + P[3][0]) / 2 : (P[0][0] + P[3][0]) / 2) * s, cy = oy + (P[0][1] + P[3][1]) / 2 * s, R = 30;
      c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fillStyle = 'rgba(0,0,0,.45)'; c.fill(); c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,.25)'; c.stroke();
      c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(1, q.prog)); c.strokeStyle = G; c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt'; }
    return; }
  poly(q.pts, 5, col === '#3fbf75' ? 'rgba(63,191,117,.14)' : 'rgba(233,162,59,.12)'); if (q.qr && q.pts !== q.qr) poly(q.qr, 2); }
// Target frame: where a letter-size sheet should sit, with ghost boxes at its four corner squares.
function targetFrame(c, ox, oy, W, H) { const k = Math.min(W * .9 / 215.9, H * .92 / 279.4), fw = 215.9 * k, fh = 279.4 * k, x0 = ox + (W - fw) / 2, y0 = oy + (H - fh) / 2;
  c.save(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.setLineDash([10, 8]); c.strokeRect(x0, y0, fw, fh); c.setLineDash([]); c.strokeStyle = 'rgba(255,255,255,.35)';
  SS.MK.forEach(([mx, my]) => c.strokeRect(x0 + (mx - 3.5) * k, y0 + (my - 3.5) * k, 7 * k, 7 * k)); c.restore(); }
// Freeze on capture: hold the captured picture on screen with the result, then go back to the live view.
function freezeOv(img, text, ok) { const r = ov.getBoundingClientRect(); ov.width = r.width; ov.height = r.height; const c = ov.getContext('2d'), s = Math.min(ov.width / img.width, ov.height / img.height), w = img.width * s, h = img.height * s, x = (ov.width - w) / 2, y = (ov.height - h) / 2;
  const t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d').putImageData(img, 0, 0);
  c.save(); if ($('#cam-flip').checked) { c.translate(ov.width, 0); c.scale(-1, 1); } c.drawImage(t, x, y, w, h); c.restore();
  c.lineWidth = 8; c.strokeStyle = ok === true ? '#3fbf75' : ok === false ? '#d9534f' : '#e9a23b'; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
  c.font = '700 22px system-ui,sans-serif'; const tw = c.measureText(text).width; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(ov.width / 2 - tw / 2 - 16, y + h / 2 - 24, tw + 32, 44); c.fillStyle = '#fff'; c.fillText(text, ov.width / 2 - tw / 2, y + h / 2 + 6);
  CAM.freezeUntil = Date.now() + 1100; }
// Sounds: a camera-shutter click on capture, then a rising chirp (scored), a single low tone (needs review) or a double low buzz (repeat / not counted).
let actx; const soundOn = () => settings().sound !== false;
function tone(f, t0, dur, vol = .08, type = 'sine') { const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, actx.currentTime + t0); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + t0 + dur); o.connect(g).connect(actx.destination); o.start(actx.currentTime + t0); o.stop(actx.currentTime + t0 + dur + .02); }
function shutter() { if (!soundOn()) return; try { actx = actx || new AudioContext(); const n = Math.round(actx.sampleRate * .06), b = actx.createBuffer(1, n, actx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = actx.createBufferSource(), g = actx.createGain(); g.gain.value = .35; src.buffer = b; src.connect(g).connect(actx.destination); src.start(); } catch (e) {} }
function beep(kind) { if (kind === true) kind = 'ok'; else if (kind === false) kind = 'review';
  try { navigator.vibrate && navigator.vibrate(kind === 'ok' ? 60 : kind === 'review' ? [80, 60, 80] : [200, 80, 200]); } catch (e) {}
  if (!soundOn()) return; try { actx = actx || new AudioContext();
    if (kind === 'ok') { tone(784, .07, .09); tone(1175, .16, .14); } else if (kind === 'review') tone(523, .07, .3); else { tone(196, .07, .16, .1, 'square'); tone(196, .3, .16, .1, 'square'); } } catch (e) {} }
function flash() { const c = $('#cam'); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
// Live scanning: wait until the sheet is in view, still and sharp, then read 2 frames and combine them.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const HOLD = { prev: null, still: 0, sharpMax: 0, noQR: 0, kind: '', full: 0, q: null };
async function burstRead(img0, q0) {
  const frames = [{ img: img0, q: q0 }];
  for (let k = 0; k < 1; k++) { await sleep(130); const im = grab(); if (!im) break; const c = SS.cornersLive(im, q0), q = c && SS.qrFromCorners(im, c.pts); if (q) frames.push({ img: im, q }); }
  shutter();
  const sh = processFrames(frames, 'Camera', { live: true, glareTry: CAM.glareTry });
  if (sh.fail) { CAM.glareTry = sh.glare ? (CAM.glareTry || 0) + 1 : 0; setStatus(sh.glare ? 'Glare on the sheet' : 'Hold the sheet flat and still', 'bad', sh.fail + (sh.glare ? '' : ' Keep the corner squares in view.')); return false; }
  CAM.glareTry = 0;
  CAM.armed = false;
  // the sheet that was just read, nudged or picked up again: ignore quietly
  if (sh.rejected && sh.dupSame && CAM.last && CAM.last.id === sh.id && Date.now() - CAM.last.t < 30000) { setStatus(`ID ${sh.id} already read`, 'ok', 'Slide in the next sheet.'); CAM.last.t = Date.now(); if (LOG[0] === sh) { LOG.shift(); tally.x--; renderLog(); } return true; }
  CAM.last = { id: sh.id, t: Date.now() }; flash(); beep(sh.rejected ? 'dup' : sh.issues.length ? 'review' : 'ok');
  freezeOv(img0, sh.rejected ? `ID ${sh.id}: not counted` : sh.issues.length ? `Needs review (${sh.issues.length})` : `ID ${sh.id}  ·  ${sh.score.s} / ${sh.score.p}`, sh.rejected ? false : sh.issues.length ? null : true);
  if (sh.rejected) setStatus(sh.dupSame ? `ID ${sh.id} already scanned` : `ID ${sh.id}: repeat not counted`, 'bad', sh.dupSame ? 'This exact sheet was already read. Slide in the next one.' : `This student already has ${sh.score.s} / ${sh.score.p}. Change "Repeat sheets" in Settings to replace scores instead.`);
  else if (sh.issues.length) setStatus(`Needs review (${sh.issues.length})`, 'bad', 'Saved to Review. Remove this sheet and slide in the next one.');
  else setStatus(`ID ${sh.id}: ${sh.score.s} / ${sh.score.p}`, 'ok', 'Scored. Remove this sheet and slide in the next one.' + (sh.lowres ? ' Tip: the sheet looks small; move the camera closer for more reliable reading.' : ''));
  return true;
}
// Each tick: find the QR code and the four black corner squares, outline the page from the corners, coach the teacher,
// and capture only when all four corners are in view and the sheet is big enough, still and sharp.
const MINPPM = 2.2;   // below about 2.2 camera pixels per mm bubbles are too small to read safely (720p benchmark: 2.2-2.5 px/mm read with no silent errors; 2.6 shut out 720p document cameras entirely)
function guide(msg, why) { setStatus(msg, '', why); }
const STILL = 3;   // ticks (~0.6 s) the sheet must hold still; the countdown ring fills over them
function tick() { clearTimeout(CAM.timer); if (!CAM.stream) return; CAM.timer = setTimeout(async () => { if (CAM.busy || !$('#cam-auto').checked || Date.now() < (CAM.freezeUntil || 0)) { tick(); return; } CAM.busy = true;
  try { const img = grab(1280); if (img) { const sc = img.width / video.videoWidth;   // detection runs on the reduced frame; sc converts to full-frame pixels
    // 1) the four black corner squares (fast, on a reduced frame); 2) the QR code read through them, straightened.
    // An empty desk finds no corners, so nothing slower runs. If a corner is hidden (or the corners found don't lead to a QR code), look for the QR code on a reduced frame now and then.
    // The last QR code found is reused while the corners still match it, so a slow find on one tick isn't lost on the next.
    const c0 = SS.cornersLive(img, null); let q = (c0 && SS.qrFromCorners(img, c0.pts)) || HOLD.q;
    // every third tick without a QR code, search a full-resolution frame (a small QR code is unreadable on the reduced one)
    if (!q && ++HOLD.full % 3 === 0) { const full = grab(1920), k = img.width / full.width, fq = full && SS.qrSmall(full, 1920);
      if (fq) { q = fq; for (const n of Object.keys(q.location)) q.location[n] = { x: q.location[n].x * k, y: q.location[n].y * k }; } }
    const cq = q && SS.cornersLive(img, q), cn = cq || c0; HOLD.q = cq ? q : null; if (!cq) q = null;
    if (!cn) { drawOv(null); CAM.miss++; HOLD.prev = null; HOLD.still = 0; if (CAM.miss >= 1 && !CAM.armed) { CAM.armed = true; HOLD.sharpMax = 0; }
      if (CAM.armed && CAM.miss >= 3) guide(q ? 'Show all four corner squares' : 'Point the camera at an answer sheet', 'Keep the whole sheet in view: at least three of the black corner squares, and the QR code.'); }
    else { CAM.miss = 0; const P = cn.pts, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), width = (d(P[0], P[1]) + d(P[2], P[3])) / 2;
      const move = HOLD.prev ? P.reduce((t, p, i) => t + d(p, HOLD.prev[i]), 0) / 4 / width : 1; HOLD.prev = P;
      HOLD.still = move < .006 ? HOLD.still + 1 : 0;
      if (!CAM.armed && move > .08 && move < 1) { CAM.armed = true; HOLD.sharpMax = 0; }   // a new sheet slid in over the old one
      const sharp = q ? SS.sharpness(img, q) : 0; if (q) HOLD.sharpMax = Math.max(HOLD.sharpMax * .97, sharp);
      // 3 of 4 corners are enough once the QR code is read (the hidden one is placed from it, and the row marks confirm it at read time)
      const enough = cn.have === 4 || (cn.have === 3 && !!q && !cn.noqr), small = width / sc / 191.9 < MINPPM, steady = HOLD.still >= STILL, focused = q && sharp >= HOLD.sharpMax * .8 && sharp > 4;
      const good = enough && !small && steady && focused && !cn.noqr, ready = enough && !small && q && !cn.noqr;
      drawOv({ corners: P, found: cn.found, qr: !!q && !cn.noqr, prog: CAM.armed && ready ? Math.min(HOLD.still, STILL) / STILL * (focused || HOLD.still < STILL ? 1 : .9) : 0 }, img.width, img.height, !CAM.armed || ready ? '#3fbf75' : '#e9a23b');
      if (CAM.armed) {
        if (!enough) guide(`Show the corner squares (${cn.have} of 4 found)`, 'Move the sheet or the camera so at least three black corner squares, and the QR code, are in the picture.');
        else if (small) guide('Move closer', 'The sheet is too small in the picture to read the bubbles. Fill more of the view with it.');
        else if (!q || cn.noqr) guide('Move closer', 'The corners are found; the QR code is still too small or blurry to read.');
        else if (!steady) guide('Hold still…', 'Let go of the sheet so it lies flat.');
        else if (!focused) guide('Focusing…', 'Waiting for a sharp picture.');
        else { setStatus('Reading…', '', ''); const full = grab(), k = full.width / img.width;
          const fq = SS.qrFromCorners(full, P.map(p => [p[0] * k, p[1] * k])) || SS.qrSmall(full, 1920) || { data: q.data, location: Object.fromEntries(Object.entries(q.location).map(([n, p]) => [n, { x: p.x * k, y: p.y * k }])) };
          await burstRead(full, fq); HOLD.still = 0; } } } } }
  catch (e) { api.log('error', 'tick ' + (e.stack || e)); }
  CAM.busy = false; tick(); }, 200); }
$('#cam-snap').addEventListener('click', async () => { const img = grab(); if (!img) return; const q = SS.findQR(img);
  if (q) { await burstRead(img, q); return; } shutter(); const sh = processFrames([{ img, q: null }], 'Camera (manual capture)');
  if (sh.notSheet) { beep('dup'); setStatus("That isn't a Sheet Scanner answer sheet", 'bad', 'No QR code or corner squares were found.'); return; } flash(); beep(sh.rejected ? 'dup' : sh.issues.length ? 'review' : 'ok'); setStatus(sh.done ? `ID ${sh.id}: ${sh.score.s} / ${sh.score.p}` : 'Saved to Review', sh.done ? 'ok' : 'bad', ''); });

/* files */
const drop = $('#drop'); ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => handleFiles([...e.dataTransfer.files])); $('#files').addEventListener('change', e => { handleFiles([...e.target.files]); e.target.value = ''; });
function canvasImg(src, w, h) { const s = Math.min(1, 2600 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); }
async function handleFiles(files) { if (!files.length) return; const pr = $('#prog'); pr.hidden = false; const bar = pr.firstElementChild; const pages = []; setStatus('Reading files…', '', '');
  for (const f of files) { if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { try { const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise; for (let p = 1; p <= pdf.numPages; p++) pages.push({ pdf, p, name: f.name }); } catch (e) { api.log('error', 'pdf ' + e); toast(`${f.name} could not be opened`); } }
    else if (f.type.startsWith('image/')) pages.push({ file: f, name: f.name }); }
  let done = 0, ok = 0, rv = 0, skip = 0;
  for (const pg of pages) { try { let img;
      if (pg.pdf) { const page = await pg.pdf.getPage(pg.p), vp0 = page.getViewport({ scale: 1 }), sc = Math.min(2.4, 2200 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale: sc }); const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: x, viewport: vp }).promise; img = x.getImageData(0, 0, c.width, c.height); }
      else { const b = await createImageBitmap(pg.file); img = canvasImg(b, b.width, b.height); }
      const sh = processImage(img, pg.pdf ? `${pg.name}, page ${pg.p}` : pg.name); sh.notSheet || sh.rejected ? skip++ : sh.done ? ok++ : rv++; }
    catch (e) { api.log('error', 'read page ' + (e.stack || e)); toast(`Could not read ${pg.name}`); }
    done++; bar.style.width = (100 * done / pages.length) + '%'; setStatus(`Reading ${done} of ${pages.length}…`, '', ''); await new Promise(r => setTimeout(r, 0)); }
  setStatus(`${pages.length} page${pages.length === 1 ? '' : 's'} read`, ok && !rv ? 'ok' : rv ? 'bad' : '', `${ok} scored, ${rv} sent to Review.` + (skip ? ` ${skip} skipped (not an answer sheet, or a repeat).` : '')); setTimeout(() => { pr.hidden = true; bar.style.width = 0; }, 1200); }
// Class-set progress: how many of a class list have a score for the assessment being scanned.
function renderClassSet() { const box = $('#classset'); if (!box) return; const rs = S.rosters || []; if (!rs.length) { box.innerHTML = ''; return; }
  const last = LOG.find(sh => sh.assign && getA(sh.assign)), a = getA(last ? last.assign : S.cur), ro = rs.find(r => r.id === settings().scanRoster);
  const R = resultsOf(a), have = ro ? ro.ids.filter(id => R[id]) : [], miss = ro ? ro.ids.filter(id => !R[id]).sort() : [];
  box.innerHTML = `<label class="f" style="flex-direction:row;align-items:center;gap:8px">Class set <select id="cs-pick" aria-label="Class to track"><option value="">Choose a class…</option>${rs.map(r => `<option value="${r.id}"${ro && r.id === ro.id ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
    ${ro ? `<div style="margin-top:6px"><b>${have.length} of ${ro.ids.length}</b> scanned for ${esc(a.name)}</div><div class="bar" style="margin:4px 0"><i style="width:${ro.ids.length ? 100 * have.length / ro.ids.length : 0}%"></i></div>${miss.length ? `<details><summary class="note">${miss.length} missing</summary><div class="note">${miss.map(esc).join(', ')}</div></details>` : '<span class="note">Everyone is in.</span>'}` : ''}`; }
$('#classset').addEventListener('change', e => { if (e.target.id === 'cs-pick') { settings().scanRoster = e.target.value; save(); renderClassSet(); } });
// Copier folder (desktop): new PDFs and images in the folder are read automatically, then moved to "Read by Sheet Scanner".
let watchChain = Promise.resolve();
function watchNote() { const n = $('#watchnote'); if (!n) return; const d = settings().watchDir; n.hidden = !d || !api.watchStart; if (d) n.textContent = `Also reading new scans from ${d}`; }
if (api.onWatchFile) api.onWatchFile(f => { watchChain = watchChain.then(async () => { const type = /\.pdf$/i.test(f.name) ? 'application/pdf' : /\.png$/i.test(f.name) ? 'image/png' : 'image/jpeg';
  try { await handleFiles([new File([f.data], f.name, { type })]); await api.watchDone(f.name); } catch (e) { api.log('error', 'watch ' + e); } }); });
function renderLog() { renderClassSet(); $('#t-ok').textContent = tally.ok; $('#t-rv').textContent = tally.rv; $('#t-x').textContent = tally.x; $('#log-empty').hidden = LOG.length > 0;
  $('#log').innerHTML = LOG.slice(0, 200).map(sh => { const a = getA(sh.assign); const st = sh.discarded || sh.rejected ? 'x' : sh.done ? '' : 'rv';
    const right = sh.notSheet ? 'Not an answer sheet' : sh.rejected ? (sh.dupSame ? 'Already scanned' : 'Repeat, not counted') : sh.discarded ? 'Discarded' : sh.done ? `${sh.score.s} / ${sh.score.p}` : `<button class="btn small" data-go="1">Review</button>`;
    return `<li><span class="dot ${st}"></span><div><b>${sh.id ? 'ID ' + esc(sh.id) : 'Sheet ' + sh.n}</b><small>${esc(a ? a.name : 'Assessment unknown')} · ${esc(sh.src)}</small></div><span class="sc">${right}</span></li>`; }).join(''); }
$('#log').addEventListener('click', e => { if (e.target.dataset.go) show('review'); });

/* ============ review ============ */
// One issue is "current": letter/number keys pick, Enter confirms, Backspace leaves blank, arrows move.
let CUR = null; const SHOWN = 12;
function allIssues() { const out = []; Q.forEach(sh => sh.issues.forEach((is, j) => out.push({ sh, is, j }))); return out; }
function curIssue() { const all = allIssues(); if (!all.length) return null; let c = CUR && all.find(x => x.sh.n === CUR.n && x.j === CUR.j); if (!c) { c = all.find(x => CUR && x.sh.n === CUR.n) || all[0]; } CUR = { n: c.sh.n, j: c.j }; return c; }
function choiceBtns(it, pick, sug, big) { return SS.labels(it).map((L, k) => `<button class="ch${big ? ' big' : ''}${sug && sug.includes(k) ? ' sug' : ''}" data-k="${k}" aria-pressed="${pick.includes(k)}">${L}</button>`).join(''); }
function pendingSA() { const out = []; S.assessments.forEach(a => { if (a.saMode !== 'screen') return; const pIdx = a.items.map((it, i) => it.t === 'P' ? i : -1).filter(i => i >= 0); if (!pIdx.length) return;
  const rows = Object.entries(resultsOf(a)).filter(([, r]) => r.resp && pIdx.some(i => r.resp[i] == null)).sort((x, y) => x[0].localeCompare(y[0])); const done = Object.keys(resultsOf(a)).length - rows.length; if (rows.length) out.push({ a, pIdx, rows, done }); }); return out; }
function renderBadgeAll() { const sa = pendingSA().reduce((n, g) => n + g.rows.length, 0); $('#rv-badge').textContent = (Q.length + sa) || ''; }
function renderReview() {
  const el = $('#rv-list'); renderBadgeAll(); const sa = pendingSA();
  const saHTML = sa.map(g => `<div class="panel" style="margin-bottom:16px"><div class="row between"><h3 style="margin:0">Short answers to score: ${esc(g.a.name)}</h3><span class="pill">${g.rows.length} to go · ${g.done} done</span></div>
    <p class="note">Read each student's written answer, then tap the points. Scores update as you go.</p>
    <div class="scroll"><table class="sa"><thead><tr><th>Student ID</th>${g.pIdx.map(i => `<th>Question ${i + 1} (0–${g.a.items[i].n - 1})</th>`).join('')}</tr></thead><tbody>${g.rows.slice(0, 40).map(([id, r]) => `<tr data-a="${g.a.id}" data-id="${esc(id)}"><td><b>${esc(id)}</b>${r.ver ? ` <span class="pill">${esc(r.ver)}</span>` : ''}</td>${g.pIdx.map(i => `<td><div class="chs" data-i="${i}">${Array.from({ length: g.a.items[i].n }, (_, v) => `<button class="ch" data-pts="${v}" aria-pressed="${!!(r.resp[i] && r.resp[i][0] === v)}" aria-label="Question ${i + 1}: ${v} points">${v}</button>`).join('')}</div></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`).join('');
  if (!Q.length) { el.innerHTML = saHTML + (sa.length ? '' : '<div class="empty panel"><b>Nothing to review</b>Every scanned sheet was read cleanly. Sheets with unclear marks or IDs wait here.</div>'); return; }
  const all = allIssues(), cur = curIssue();
  const blanks = all.filter(x => x.is.kind === 'item' && x.is.is === 'blank').length, lights = all.filter(x => x.is.kind === 'item' && x.is.is === 'light').length;
  const bar = `<div class="panel" style="margin-bottom:16px"><div class="row between"><div><b>${Q.length} sheet${Q.length > 1 ? 's' : ''}, ${all.length} issue${all.length > 1 ? 's' : ''}</b><div class="note" style="margin:2px 0 0">Keys: letter or number picks an answer · Enter confirms · Backspace leaves blank · ↑ ↓ move between issues</div></div>
    <div class="row">${blanks ? `<button class="btn small" data-batch="blank">Leave all ${blanks} blank answers blank</button>` : ''}${lights ? `<button class="btn small" data-batch="light">Accept all ${lights} light marks as shown</button>` : ''}</div></div></div>`;
  el.innerHTML = saHTML + bar + Q.slice(0, SHOWN).map(sh => { const a = getA(sh.assign); return `<div class="card" data-s="${sh.n}"><div class="row between"><div><b style="font-size:18px">${sh.id ? 'ID ' + esc(sh.id) : 'Sheet ' + sh.n}</b>${sh.ver ? ` <span class="pill">Version ${esc(sh.ver)}</span>` : ''}<div class="meta">${esc(a ? a.name : 'Assessment not known yet')} · ${esc(sh.src)} · ${sh.issues.length} issue${sh.issues.length > 1 ? 's' : ''}</div></div><button class="btn small" data-act="discard">Discard sheet</button></div>${sh.issues.map((is, j) => issueHTML(sh, is, j, cur && cur.sh === sh && cur.j === j)).join('')}</div>`; }).join('') + (Q.length > SHOWN ? `<p class="note" style="text-align:center">${Q.length - SHOWN} more sheet${Q.length - SHOWN > 1 ? 's' : ''} appear as you finish these.</p>` : '');
  const ce = el.querySelector('.issue.cur'); if (ce) { const inp = ce.querySelector('.idin'); if (inp && document.activeElement !== inp) inp.focus({ preventScroll: true }); }
}
function issueHTML(sh, is, j, isCur) { const head = `<div class="issue${isCur ? ' cur' : ''}" data-j="${j}">`; const view = viewOf(sh);
  if (is.kind === 'item') { const it = view.items[is.i]; const lab = SS.labels(it); const baseNo = view._order ? ` (A #${view._order[is.i] + 1})` : '';
    return `${head}<h4>Question ${is.i + 1}${baseNo}: ${esc(is.msg)}</h4><img src="${is.crop}" alt="Scan of question ${is.i + 1}" style="width:min(100%,360px)"><div class="row"><div class="chs">${choiceBtns(it, is.pick, is.sug, true)}</div><button class="btn small" data-act="blank">Leave blank</button><button class="btn small dark" data-act="ok">Confirm ${is.pick.length ? is.pick.map(k => lab[k]).join('') + (it.t === 'P' ? ' pts' : '') : 'blank'}</button></div>${it.t === 'S' ? '<p class="note" style="margin:6px 0 0">Select every bubble you see filled.</p>' : ''}</div>`; }
  if (is.kind === 'id' || is.kind === 'roster') { const val = is.kind === 'roster' ? is.val : (is.digits.every(d => d !== null) ? is.digits.join('') : '');
    return `${head}<h4>${esc(is.msg)}</h4><img src="${is.crop}" alt="Scan of the student ID area" style="width:min(100%,250px)"><div class="row"><input type="text" inputmode="numeric" maxlength="6" class="idin" value="${esc(val)}" placeholder="${is.digits ? is.digits.map(d => d == null ? '?' : d).join('') : ''}" style="width:140px;letter-spacing:.15em;font-weight:700" aria-label="Student ID"><button class="btn small dark" data-act="id">Confirm ID</button></div></div>`; }
  if (is.kind === 'dup') return `${head}<h4>Repeat submission</h4><p style="margin:0 0 10px">${esc(is.msg)}</p><div class="row"><button class="btn small dark" data-act="dupkeep">Keep the first score</button><button class="btn small" data-act="dupnew">Use this new sheet instead</button></div></div>`;
  if (is.kind === 'assign') return `${head}<h4>${esc(is.msg)}</h4><img src="${is.crop}" alt="Scan of the sheet" style="width:min(100%,280px)"><div class="row"><select class="asel">${opts(is.aid)}</select><button class="btn small dark" data-act="assign">Use this assessment</button></div></div>`;
  if (is.kind === 'manual') { const ma = getA(is.aid) || S.assessments[0]; const mv = SS.versionView(ma, is.ver === 'B' ? 'B' : 'A');
    return `${head}<h4>${esc(is.msg)}</h4><img src="${is.thumb}" alt="The scanned image" style="width:min(100%,320px)"><div class="row" style="margin-bottom:8px"><label class="f">Assessment<select class="msel">${opts(ma.id)}</select></label>${ma.vB ? `<label class="f">Version<select class="mver"><option value="A"${is.ver !== 'B' ? ' selected' : ''}>A</option><option value="B"${is.ver === 'B' ? ' selected' : ''}>B</option></select></label>` : ''}<label class="f">Student ID<input type="text" class="mid" inputmode="numeric" maxlength="6" value="${esc(is.id)}" style="width:130px"></label></div>
    <div class="manual">${mv.items.map((it, i) => `<div class="mi" data-i="${i}"><b>${i + 1}</b><div class="chs">${it.t === 'P' && ma.saMode === 'screen' ? '<span class="pill">score on screen later</span>' : choiceBtns(it, is.ans[i] || [], null, false)}</div></div>`).join('')}</div><div class="row" style="margin-top:12px"><button class="btn small dark" data-act="manual">Score this sheet</button></div></div>`; }
  return ''; }
function pickChoice(sh, is, k) { const it = viewOf(sh).items[is.i]; is.pick = it.t === 'S' ? (is.pick.includes(k) ? is.pick.filter(x => x !== k) : [...is.pick, k].sort((x, y) => x - y)) : (is.pick[0] === k ? [] : [k]); }
function confirmIssue(sh, j, how) { const is = sh.issues[j]; if (is.kind !== 'item') return false; sh.resp[is.i] = how === 'blank' ? [] : is.pick; resolve(sh, j); return true; }
$('#rv-list').addEventListener('click', e => {
  const t = e.target.closest('button');
  if (t && t.dataset.batch) { let n = 0; Q.slice().forEach(sh => { for (let j = sh.issues.length - 1; j >= 0; j--) { const is = sh.issues[j]; if (is.kind === 'item' && is.is === t.dataset.batch) { sh.resp[is.i] = t.dataset.batch === 'blank' ? [] : is.pick; sh.issues.splice(j, 1); n++; } } if (!sh.issues.length) commit(sh); });
    persistQ(); renderReview(); renderLog(); toast(`Settled ${n} issue${n === 1 ? '' : 's'}`); return; }
  if (t && t.dataset.pts !== undefined) { const tr = t.closest('tr'), a = getA(tr.dataset.a), r = resultsOf(a)[tr.dataset.id], i = +t.closest('.chs').dataset.i; r.resp[i] = [+t.dataset.pts]; const sc = SS.score(a, r.resp); r.s = sc.s; r.p = sc.p; r.sec = sc.sec; r.t = now(); save();
    t.closest('.chs').querySelectorAll('.ch').forEach(b => b.setAttribute('aria-pressed', b === t)); if (!sc.pending) { toast(`ID ${tr.dataset.id}: ${sc.s} / ${sc.p}`); setTimeout(renderReview, 350); } renderBadgeAll(); return; }
  const card = e.target.closest('.card'); if (!card) return; const sh = Q.find(s => s.n === +card.dataset.s); if (!sh) return;
  const iw = e.target.closest('.issue'); if (iw) CUR = { n: sh.n, j: +iw.dataset.j };
  if (!t) { renderReview(); return; } const act = t.dataset.act;
  if (act === 'discard') { discard(sh); return; }
  if (!iw) return; const j = +iw.dataset.j, is = sh.issues[j];
  if (t.classList.contains('ch')) { const k = +t.dataset.k;
    if (is.kind === 'item') pickChoice(sh, is, k);
    if (is.kind === 'manual') { const ma = getA(is.aid) || S.assessments[0], i = +t.closest('.mi').dataset.i, it = SS.versionView(ma, is.ver === 'B' ? 'B' : 'A').items[i], cur = is.ans[i] || []; is.ans[i] = it.t === 'S' ? (cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k].sort((x, y) => x - y)) : (cur[0] === k ? [] : [k]); is.id = iw.querySelector('.mid').value; }
    persistQ(); renderReview(); return; }
  if (act === 'blank' || act === 'ok') { confirmIssue(sh, j, act); return; }
  if (act === 'dupkeep') { discard(sh); toast('Kept the first score'); return; }
  if (act === 'dupnew') { sh.allowReplace = true; resolve(sh, j); return; }
  if (act === 'id') { const v = iw.querySelector('.idin').value.trim(); if (!/^\d{6}$/.test(v)) { toast('Enter all 6 digits of the student ID'); return; } sh.id = v;
    if (is.kind === 'id' && !onRoster(v)) { is.kind = 'roster'; is.val = v; is.msg = `ID ${v} isn't on any class roster. Confirm again to keep it.`; renderReview(); return; } resolve(sh, j); return; }
  if (act === 'assign') { const na = getA(iw.querySelector('.asel').value); const loc = sh._loc; sh._loc = null; grade(sh, loc, na, is.ver); finish(sh); return; }
  if (act === 'manual') { const ma = getA(iw.querySelector('.msel').value), id = iw.querySelector('.mid').value.trim(); if (!/^\d{6}$/.test(id)) { toast('Enter the 6-digit student ID'); return; }
    sh.assign = ma.id; sh.ver = ma.vB ? (is.ver === 'B' ? 'B' : 'A') : ''; sh.id = id; const mv = viewOf(sh); sh.resp = mv.items.map((it, i) => it.t === 'P' && ma.saMode === 'screen' ? null : (is.ans[i] || [])); sh.issues = []; finish(sh); } });
$('#rv-list').addEventListener('change', e => { const t = e.target; if (!t.classList.contains('msel') && !t.classList.contains('mver')) return; const card = t.closest('.card'), sh = Q.find(s => s.n === +card.dataset.s), is = sh.issues[+t.closest('.issue').dataset.j];
  if (t.classList.contains('msel')) { is.aid = t.value; is.ver = 'A'; } else is.ver = t.value; is.ans = []; is.id = t.closest('.issue').querySelector('.mid').value; persistQ(); renderReview(); });
$('#rv-list').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('idin')) { e.preventDefault(); e.target.closest('.issue').querySelector('[data-act=id]').click(); } });
document.addEventListener('keydown', e => {
  if (CURVIEW !== 'review' || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const c = curIssue(); if (!c) return; const all = allIssues(), idx = all.findIndex(x => x.sh === c.sh && x.j === c.j);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = all[Math.max(0, Math.min(all.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)))]; CUR = { n: n.sh.n, j: n.j }; renderReview(); const ce = $('.issue.cur'); if (ce) ce.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  if (c.is.kind !== 'item') return;
  if (e.key === 'Enter') { e.preventDefault(); confirmIssue(c.sh, c.j, 'ok'); return; }
  if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); confirmIssue(c.sh, c.j, 'blank'); return; }
  const lab = SS.labels(viewOf(c.sh).items[c.is.i]), k = lab.indexOf(e.key.toUpperCase()); if (k >= 0) { e.preventDefault(); pickChoice(c.sh, c.is, k); persistQ(); renderReview(); } });
function resolve(sh, j) { sh.issues.splice(j, 1); finish(sh); }
function finish(sh) { if (!sh.issues.length) { const st = commit(sh); if (!st) toast(`ID ${sh.id} scored ${sh.score.s} / ${sh.score.p}${sh.score.pending ? ' (short answers still to score)' : ''}`); } else persistQ(); renderReview(); renderLog(); renderBadge(); const ce = $('.issue.cur'); if (ce) ce.scrollIntoView({ block: 'center' }); }

/* ============ home ============ */
const ICON = { make: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>', print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>', scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>', results: '<path d="M5 20V10M12 20V4M19 20v-7"/>' };
const ico = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
function renderHome() {
  const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const total = S.assessments.reduce((n, a) => n + scanned(a), 0), sa = pendingSA().reduce((n, g) => n + g.rows.length, 0);
  const week = Date.now() - 7 * 864e5, thisWeek = S.assessments.reduce((n, a) => n + Object.values(resultsOf(a)).filter(r => r.t > week).length, 0);
  const attn = [];
  if (Q.length) attn.push(['rv', `${Q.length} sheet${Q.length > 1 ? 's' : ''} waiting in Review`, 'review', 'Review now']);
  if (sa) attn.push(['rv', `${sa} student${sa > 1 ? 's' : ''} with short answers to score`, 'review', 'Score them']);
  S.assessments.forEach(a => { const nk = a.items.filter(it => it.t !== 'P' && !(it.key || []).length).length; if (nk && nk < a.items.length) attn.push(['rv', `${esc(a.name)}: ${nk} question${nk > 1 ? 's' : ''} without an answer`, 'edit', 'Finish key', a.id]);
    const stale = Object.values(resultsOf(a)).filter(r => r.resp && r.kh !== keyHash(a)).length; if (stale) attn.push(['rv', `${esc(a.name)}: key changed after ${stale} sheet${stale > 1 ? 's were' : ' was'} scored`, 'edit', 'Regrade', a.id]); });
  if (['none', 'blocked', 'disconnected'].includes(CAM.state)) attn.push(['bad', 'Camera not ready: ' + ({ none: 'no camera found', blocked: 'access is blocked', disconnected: 'disconnected' })[CAM.state], 'settings', 'Fix camera']);
  const recent = S.assessments.slice().sort((x, y) => (y.updated || 0) - (x.updated || 0)).slice(0, 5);
  $('#v-home').innerHTML = `
  <div class="hero"><div style="position:relative;z-index:1"><h2>${hello}.</h2><p>Make a bubble-sheet assessment, print it, scan the class set under your document camera, and get scores and question analysis. Student IDs only, no names.</p>
    <div class="row"><button class="btn gold" data-go-view="edit">Make or open an assessment</button><button class="btn" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.5)" data-go-view="scan">Start scanning</button><button class="btn" id="try-sample" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.5)" title="See a full scan without printing anything">Try a sample scan</button></div></div>
    <div class="gl"><div><span>Sheets scored this week</span><b>${thisWeek}</b></div><div><span>Assessments</span><b>${S.assessments.length}</b></div><div><span>Waiting for you</span><b>${Q.length + sa}</b></div></div></div>
  <div class="steps">
    ${[['make', 'edit', 'Make', 'Name it, set the number of questions, mark the right answers.'], ['print', 'edit', 'Print', 'Print a class set. Students bubble their 6-digit ID and answers.'], ['scan', 'scan', 'Scan', 'Slide sheets under the camera, or drop in a copier PDF.'], ['results', 'results', 'Results', 'Scores, question analysis, gradebook file and result slips.']]
      .map(([k, v, t, d], i) => `<div class="step" data-go-view="${v}" role="button" tabindex="0"><div class="n"><span class="ic">${ico(k)}</span>Step ${i + 1}</div><h3>${t}</h3><p>${d}</p><span class="go">${['Open Assessments', 'Open Assessments', 'Open Scan', 'Open Results'][i]} →</span></div>`).join('')}
  </div>
  <div class="split even">
    <div class="panel"><h3>Needs your attention</h3>${attn.length ? `<ul class="attn">${attn.map(([cls, txt, v, btn, aid]) => `<li><span class="row" style="gap:10px;flex-wrap:nowrap"><span class="dot ${cls}"></span><span>${txt}</span></span><button class="btn small" data-go-view="${v}"${aid ? ` data-aid="${aid}"` : ''}>${btn}</button></li>`).join('')}</ul>` : '<p class="note" style="margin:0">All caught up. Nothing is waiting.</p>'}
      <h3 style="margin-top:20px">Recent assessments</h3><ul class="attn">${recent.map(a => `<li><span><b>${esc(a.name)}</b><br><span class="note" style="margin:0">${a.items.length} questions · ${scanned(a)} scored${a.vB ? ' · versions A/B' : ''}</span></span><span class="row"><button class="btn small" data-go-view="edit" data-aid="${a.id}">Open</button><button class="btn small" data-go-view="results" data-aid="${a.id}">Results</button></span></li>`).join('')}</ul></div>
    <div class="panel" style="border-top:5px solid var(--gold)"><h3>New to Sheet Scanner?</h3><p style="margin-top:0">The guide walks through everything with pictures: making the key, printing, setting up a phone or document camera, scanning, review and results. About five minutes.</p>
      <div class="row"><button class="btn primary" data-guide="g-start">Read the how-to guide</button><button class="btn" id="tour-go">Take the 1-minute tour</button><button class="btn" id="qs-go">Printable quick start (PDF)</button></div>
      <h3 style="margin-top:20px">For the best scans</h3><ul style="margin:0;padding-left:20px;line-height:1.6"><li>Keep all four black corner squares in view.</li><li>Let go of the sheet and wait for the beep; don't scan while it's moving.</li><li>Light from above, no shadow from the camera or your hand.</li><li>Dark pencil or any pen. Fill bubbles completely.</li></ul></div>
  </div>`;
}
// Try without printing: draw the sample quiz's sheet filled in by a pretend student (ID 246810, one wrong answer) and read it.
async function trySample() { let a = S.assessments.find(x => x.sample) || S.assessments.find(x => /^Sample quiz/.test(x.name)); if (!a) { a = sample(); S.assessments.push(a); }
  a.sample = true; const Lo = SS.L(a), px = 4, img = new Image(), url = URL.createObjectURL(new Blob([SS.sheetSVG(SS.versionView(a, 'A'))], { type: 'image/svg+xml' }));
  img.src = url; await img.decode(); const c = document.createElement('canvas'); c.width = Math.round(SS.PW * px); c.height = Math.round(SS.PH * px); const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); x.fillStyle = '#333';
  const dot = ([cx, cy], r) => { x.beginPath(); x.arc(cx * px, cy * px, r * px, 0, 7); x.fill(); };
  '246810'.split('').forEach((d, col) => dot(SS.idb(col, +d), SS.ID.r * .9));
  a.items.forEach((it, i) => { const pick = it.t === 'P' ? [it.n - 2] : i === 3 ? [((it.key[0] || 0) + 1) % it.n] : (it.key || []); pick.forEach(k => dot(SS.bub(Lo, i, k), Lo.r * .9)); });
  delete resultsOf(a)['246810']; save(); show('scan'); const sh = processImage(x.getImageData(0, 0, c.width, c.height), 'Sample sheet (practice)');
  toast(sh.done ? `The sample sheet scored ${sh.score.s} / ${sh.score.p}: see "Last sheet read". Its score is under "${a.name}" on the Results tab.` : 'The sample sheet is in Review: settle it there to see how Review works.', 9000); return sh; }
$('#v-home').addEventListener('click', async e => { if (e.target.id === 'try-sample') { trySample(); return; } if (e.target.id === 'tour-go') startTour(); if (e.target.id === 'qs-go') { const f = await api.savePDF(window.GUIDE.quickStartDoc(), 'Sheet Scanner quick start.pdf'); if (f) toast(WEB ? PDFHINT : 'Quick start saved'); } });
$('#v-home').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('step')) e.target.click(); });
/* first-run tour */
const TOUR = [['#brand', 'Welcome to Sheet Scanner', 'This short tour shows where everything is. Home always brings you back here.'],
  ['nav [data-v=edit]', '1. Assessments', 'Make an assessment: set the number of questions, click the correct answers, and print the answer sheets.'],
  ['nav [data-v=scan]', '2. Scan', 'Start the camera and slide sheets under it one at a time, or drop in a PDF from the copier or phone photos.'],
  ['nav [data-v=review]', '3. Review', 'Anything the scanner wasn\'t sure about waits here with a picture. The number shows how many are waiting.'],
  ['nav [data-v=results]', '4. Results', 'Scores, question analysis, a gradebook file and printable result slips.'],
  ['#devchip', 'Camera status', 'Green means your camera is ready. Click it any time to change or fix the camera.'],
  ['#help-btn', 'Help is always here', 'Open the how-to guide from any screen. Each screen also has a short tip at the top.']];
let TI = -1;
function startTour() { if (CURVIEW !== 'home') show('home'); TI = 0; tourStep(); }
function endTour() { TI = -1; document.querySelectorAll('.tour-hi').forEach(x => x.classList.remove('tour-hi')); const c = $('#tour-card'); if (c) c.remove(); settings().tourDone = true; save(); }
function tourStep() { document.querySelectorAll('.tour-hi').forEach(x => x.classList.remove('tour-hi')); let c = $('#tour-card'); if (!c) { c = document.createElement('div'); c.id = 'tour-card'; c.className = 'tour-card'; c.setAttribute('role', 'dialog'); document.body.appendChild(c); }
  const [sel, title, body] = TOUR[TI], el = $(sel); if (el) el.classList.add('tour-hi'); const r = el ? el.getBoundingClientRect() : { left: 20, bottom: 80 };
  c.innerHTML = `<h4>${title}</h4><p>${body}</p><div class="row between"><span class="note" style="margin:0">${TI + 1} of ${TOUR.length}</span><span class="row"><button class="btn small" id="tour-skip">${TI === TOUR.length - 1 ? 'Close' : 'Skip tour'}</button>${TI < TOUR.length - 1 ? '<button class="btn small primary" id="tour-next">Next</button>' : '<button class="btn small primary" data-guide="g-start" id="tour-guide">Open the guide</button>'}</span></div>`;
  c.style.left = Math.max(16, Math.min(window.innerWidth - c.offsetWidth - 16, r.left)) + 'px'; c.style.top = (r.bottom + 14) + 'px';
  c.querySelector('#tour-skip').onclick = endTour; const nx = c.querySelector('#tour-next'); if (nx) nx.onclick = () => { TI++; tourStep(); }; const tg = c.querySelector('#tour-guide'); if (tg) tg.addEventListener('click', () => setTimeout(endTour, 0)); }
document.addEventListener('keydown', e => { if (TI >= 0 && e.key === 'Escape') endTour(); });

/* ============ results ============ */
let RROSTER = '', RSCOPE = 'mine', TRID = '';
const bandCuts = () => settings().bands || AN.DEFAULT_BANDS, mThr = () => settings().mastery || 70;
const hasCommon = a => a.common || Object.keys((S.common || {})[a.id] || {}).length > 0;
function renderResults() {
  const a = getA(S.cur), el = $('#v-results'); const R = resultsOf(a); let rows = Object.entries(R).sort((x, y) => x[0].localeCompare(y[0]));
  const ro = (S.rosters || []).find(r => r.id === RROSTER); if (ro) rows = rows.filter(([id]) => ro.ids.includes(id));
  // Statistics use "analysis rows": this computer's scores, or every teacher's for a common exam (Combined).
  const comb = hasCommon(a) ? AN.combined(S, a, settings().teacherName, S.rosters) : null, all = RSCOPE === 'all' && comb;
  const arows = all ? comb.map(x => [x.id, x.r]) : rows;
  const missing = ro ? ro.ids.filter(id => !R[id]).sort() : [];
  const head = `<div class="row between" style="align-items:flex-end"><div><h2>${esc(a.name)}</h2><p class="sub" style="margin:0">Stored on this computer: student ID, score and bubbled answers. No names.</p></div>
   <div class="row"><label class="f">Assessment<select id="r-pick" style="min-width:240px">${opts(S.cur)}</select></label><label class="f">Class<select id="r-roster"><option value="">All IDs</option>${(S.rosters || []).map(r => `<option value="${r.id}"${r.id === RROSTER ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label></div></div>`;
  if (!rows.length && !missing.length) { el.innerHTML = head + `<div class="empty panel" style="margin-top:16px"><b>No scores yet</b>Print sheets from Assessments, then scan them on the Scan tab.</div>`; return; }
  const pc = arows.map(([, r]) => r.p ? 100 * r.s / r.p : 0), mean = pc.length ? pc.reduce((s, v) => s + v, 0) / pc.length : 0, bins = Array(10).fill(0); pc.forEach(v => bins[Math.min(9, Math.floor(v / 10))]++); const mx = Math.max(1, ...bins);
  const f = v => Math.round(v) + '%'; const med = pc.length ? [...pc].sort((x, y) => x - y)[Math.floor(pc.length / 2)] : 0;
  // item analysis
  const withResp = arows.filter(([, r]) => r.resp);
  const items = itemStats(a, withResp), Qa = AN.quality(a, withResp), mast = AN.mastery(a, withResp, mThr()), bnd = AN.bands(pc, bandCuts());
  const secs = (a.sections || []).map(s => { let ss = 0, pp = 0; arows.forEach(([, r]) => { const b = r.sec && r.sec[s.id]; if (b) { ss += b.s; pp += b.p; } }); return { name: s.name, pct: pp ? 100 * ss / pp : null }; }).filter(s => s.pct !== null);
  el.innerHTML = head + (all ? `<p class="lock" style="margin-top:12px">Showing every teacher's results combined (${arows.length} sheets). The score table, exports and slips below still list only your students.</p>` : '') + `<div class="stats"><div><b>${arows.length}</b><span>Sheets scored</span></div><div><b>${f(mean)}</b><span>Average</span></div><div><b>${f(med)}</b><span>Median</span></div><div><b>${pc.length ? f(Math.max(...pc)) : '–'}</b><span>Highest</span></div><div><b>${pc.length ? f(Math.min(...pc)) : '–'}</b><span>Lowest</span></div>${ro ? `<div><b>${missing.length}</b><span>Missing from ${esc(ro.name)}</span></div>` : ''}</div>
  <div class="panel export"><h3 style="margin:0">Email or save CSV files</h3><p class="note" style="margin-top:0">${ro ? `Only ${esc(ro.name)} is included.` : 'All IDs are included. Pick a class above to send one period.'}</p>
      <div class="csvpick">${Object.entries(CSVS).filter(([, c]) => !c.show || c.show(a)).map(([k, c]) => `<label class="chk" title="${esc(c.note)}"><input type="checkbox" data-csv="${k}"${(settings().csvPick || ['aeries', 'scores', 'items', 'answers']).includes(k) ? ' checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
      <label class="f" style="margin-top:8px">Send to (optional)<input type="email" id="r-mailto" placeholder="you@sbcusd.k12.ca.us" value="${esc(settings().mailTo || '')}" autocomplete="email"></label>
      <div class="row" style="margin-top:8px"><button class="btn primary" data-x="email">Email CSV files</button><button class="btn" data-x="savecsv">Save CSV files</button><button class="btn" data-x="copy">Copy for Google Sheets</button></div><p class="note" style="margin-bottom:0">${esc(CSVS.aeries.note)}</p></div>
  <div class="split even">
   <div>
    <div class="panel"><h3>Score distribution</h3><div class="hist">${bins.map(n => `<div class="${n === mx && n ? 'hi' : ''}" style="height:${100 * n / mx}%">${n ? `<span>${n}</span>` : ''}</div>`).join('')}</div><div class="hl">${bins.map((_, i) => `<span>${i * 10}${i === 9 ? '+' : ''}</span>`).join('')}</div>
      ${secs.length ? `<h3 style="margin-top:20px">By section</h3><table><tbody>${secs.map(s => `<tr><td>${esc(s.name)}</td><td style="width:50%"><div class="bar"><i class="${s.pct < 60 ? 'lo' : ''}" style="width:${s.pct}%"></i></div></td><td class="num">${f(s.pct)}</td></tr>`).join('')}</tbody></table>` : ''}
      <div class="row between" style="margin-top:20px"><h3 style="margin:0">Score bands</h3><button class="btn small" data-x="bandedit">${BANDEDIT ? 'Done' : 'Edit bands'}</button></div>
      ${BANDEDIT ? `<div id="r-bands">${bandCuts().map((b, i) => `<div class="row" style="margin:4px 0"><input type="text" class="bn-n" data-i="${i}" value="${esc(b.n)}" maxlength="20" aria-label="Band ${i + 1} name" style="flex:1"><label class="f" style="flex-direction:row;align-items:center;gap:6px">from <input type="number" class="bn-m" data-i="${i}" value="${b.m}" min="0" max="100" style="width:70px" aria-label="Band ${i + 1} lowest percent">%</label></div>`).join('')}<p class="note">Every score lands in the highest band it reaches.</p></div>` : ''}
      <table><tbody>${bnd.map(b => `<tr><td>${esc(b.n)} <span class="note">(${b.m}%+)</span></td><td style="width:45%"><div class="bar"><i style="width:${pc.length ? 100 * b.count / pc.length : 0}%"></i></div></td><td class="num">${b.count}</td><td class="num">${pc.length ? f(100 * b.count / pc.length) : '–'}</td></tr>`).join('')}</tbody></table>

      <h3 style="margin-top:20px">Student result slips</h3><p class="note" style="margin-top:0">Three slips per page, ID only, numbered the way each student's version was printed.${ro ? ` Only ${esc(ro.name)} is included.` : ''}</p>
      <div class="row"><label class="chk"><input type="checkbox" id="r-slipans"${settings().slipAnswers ? ' checked' : ''}> Show the correct answer for missed questions</label></div>
      <div class="row" style="margin-top:8px"><button class="btn" data-x="slipspdf">Save slips PDF</button><button class="btn" data-x="slipsprint">Print slips</button></div>
</div>
    ${mast.length ? `<div class="panel" id="r-mastery"><div class="row between"><h3 style="margin:0">Standards mastery</h3><label class="f" style="flex-direction:row;align-items:center;gap:6px">Mastery at <input type="number" id="r-mthr" value="${mThr()}" min="1" max="100" style="width:64px">%</label></div>
      <p class="note">Share of credit earned on the questions tagged with each standard (tag questions in the Standard column on the Assessments tab).</p>
      <table><thead><tr><th>Standard</th><th>Questions</th><th></th><th class="num">Class</th><th>Below mastery</th></tr></thead><tbody>${mast.map(m => `<tr><td><b>${esc(m.std)}</b></td><td>${m.items.map(i => i + 1).join(', ')}</td><td style="width:28%">${m.pct == null ? '' : `<div class="bar"><i class="${m.pct < mThr() ? 'lo' : ''}" style="width:${m.pct}%"></i></div>`}</td><td class="num">${m.pct == null ? '–' : f(m.pct)}</td><td>${m.below.length ? `<details><summary>${m.below.length} student${m.below.length === 1 ? '' : 's'}</summary><div class="note" style="margin:4px 0">${m.below.map(esc).join(', ')}</div></details>` : '<span class="note">none</span>'}</td></tr>`).join('')}</tbody></table>
      <div class="row" style="margin-top:8px"><button class="btn small" data-x="reteach">Print reteach groups</button></div></div>` : ''}
    <div class="panel"><h3>Question analysis</h3><p class="note" style="margin-top:0">Share of credit earned per question (under 60% is marked), how well each question separates stronger and weaker students, and how many picked each choice (the key is bold).${Qa.alpha != null ? ` <b>Reliability (KR-20): ${Qa.alpha.toFixed(2)}</b>, ${AN.alphaWord(Qa.alpha)}.` : ` Discrimination and reliability appear once ${AN.MIN_N} or more sheets are scored.`}</p>
      ${Qa.items.some(x => x.flags.length) ? `<p class="warnline" style="margin:4px 0 8px">${Qa.items.filter(x => x.flags.length).length} question${Qa.items.filter(x => x.flags.length).length === 1 ? '' : 's'} flagged. Check the key and wording before counting ${Qa.items.filter(x => x.flags.length).length === 1 ? 'it' : 'them'}.</p>` : ''}
      <div class="scroll" style="max-height:460px;overflow:auto"><table><thead><tr><th>#</th><th>Type</th><th>Correct</th><th></th><th class="num" title="Correlation between this question and the rest of the test. Above 0.3 is good; below 0 means stronger students missed it more.">Discrim.</th><th>Picks</th><th>Flags</th></tr></thead><tbody>${items.map((x, i) => { const q = Qa.items[i]; return `<tr${q.flags.length ? ' class="flag"' : ''}><td><b>${x.i + 1}</b>${a.items[x.i].std ? `<div class="note" style="margin:0">${esc(a.items[x.i].std)}</div>` : ''}</td><td>${SS.TYPES[a.items[x.i].t].short}</td><td class="num">${x.pct === null ? '–' : f(x.pct)}</td><td style="width:18%">${x.pct === null ? '' : `<div class="bar"><i class="${x.pct < 60 ? 'lo' : ''}" style="width:${x.pct}%"></i></div>`}</td><td class="num">${q.disc == null ? '–' : q.disc.toFixed(2)}</td><td style="white-space:nowrap">${q.choices.map(c => c.key ? `<b>${c.label} ${c.count}</b>` : `${c.label} ${c.count}`).join(' · ')}${q.blank ? ` · blank ${q.blank}` : ''}</td><td class="note" style="margin:0">${q.flags.map(esc).join('; ')}</td></tr>`; }).join('')}</tbody></table></div></div>
    ${commonPanel(a, comb)}
    ${trendPanel(a, rows)}
   </div>
   <div class="panel"><div class="scroll"><table><thead><tr><th>Student ID</th><th class="num">Score</th><th class="num">Percent</th><th>Scans</th><th></th></tr></thead><tbody>${rows.map(([id, r]) => `<tr><td><b>${esc(id)}</b>${r.ver ? ` <span class="pill">${esc(r.ver)}</span>` : ''}${r.kh && r.kh !== keyHash(a) ? ' <span class="pill" title="Scored with an earlier key">old key</span>' : ''}${r.resp && SS.score(a, r.resp).pending ? ' <span class="pill" title="Short answers not scored yet">short answers pending</span>' : ''}</td><td class="num">${r.s} / ${r.p}</td><td class="num">${r.p ? Math.round(100 * r.s / r.p) : 0}%</td><td>${(r.history || []).length ? `<details><summary>${(r.history || []).length + 1}</summary>${r.history.map(h => `<div class="note" style="margin:2px 0">${h.s} / ${h.p} · ${new Date(h.t).toLocaleString()}${h.src ? ' · ' + esc(h.src) : ''}</div>`).join('')}</details>` : '1'}</td><td class="num"><button class="btn small" data-del="${esc(id)}">Remove</button></td></tr>`).join('')}
     ${missing.map(id => `<tr><td><b>${esc(id)}</b></td><td colspan="4"><span class="warnline">Not scanned yet</span></td></tr>`).join('')}</tbody></table></div>
     <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn small" data-x="clear">Clear all scores</button></div><div id="r-conf"></div></div>
  </div>`;
}
let BANDEDIT = false;
const pctOf = r => r.p ? 100 * r.s / r.p : 0;
function commonPanel(a, comb) { if (!comb) return '';
  const imp = Object.entries((S.common || {})[a.id] || {}), byP = AN.groupStats(comb, x => x.teacher + (x.period ? ' · ' + x.period : '')), tot = AN.groupStats(comb, () => 'All')[0];
  return `<div class="panel" id="r-common"><h3>Common exam</h3><p class="note" style="margin-top:0">Everyone prints this exam with the same code (${a.id}). Export your results and send the file to whoever combines them, or import the files colleagues send you. Only student IDs and scores are in the file.</p>
    <div class="row" style="align-items:flex-end"><label class="f">Your name in combined reports<input type="text" id="r-tname" maxlength="40" value="${esc(settings().teacherName || '')}" placeholder="e.g. Ms. Rivera"></label><button class="btn small" data-x="cexport">Export my results</button><button class="btn small" data-x="cimport">Import colleagues' results</button></div>
    <div class="seg" style="margin-top:10px" role="group" aria-label="Which results the statistics use"><button data-scope="mine" aria-pressed="${RSCOPE !== 'all'}">My results</button><button data-scope="all" aria-pressed="${RSCOPE === 'all'}">All teachers combined</button></div>
    <table style="margin-top:10px"><thead><tr><th>Teacher · class</th><th class="num">Sheets</th><th class="num">Average</th><th class="num">Median</th></tr></thead><tbody>${byP.map(g => `<tr><td>${esc(g.k)}</td><td class="num">${g.n}</td><td class="num">${Math.round(g.mean)}%</td><td class="num">${Math.round(g.median)}%</td></tr>`).join('')}${tot ? `<tr><td><b>Everyone</b></td><td class="num"><b>${tot.n}</b></td><td class="num"><b>${Math.round(tot.mean)}%</b></td><td class="num"><b>${Math.round(tot.median)}%</b></td></tr>` : ''}</tbody></table>
    ${imp.length ? `<p class="note">Imported: ${imp.map(([t, f]) => `${esc(t)} (${Object.keys(f.rows || {}).length} sheets, ${new Date(f.exported).toLocaleDateString()})${f.kh && f.kh !== keyHash(a) ? ' <span class="pill" title="Their answer key differs from yours; their scores use their key">different key</span>' : ''} <button class="btn small" data-cdel="${esc(t)}">Remove</button>`).join(' · ')}</p>` : '<p class="note">No colleagues\' results imported yet.</p>'}</div>`; }
function trendPanel(a) {
  const ro = (S.rosters || []).find(r => r.id === RROSTER), tr = TRID ? AN.idTrend(S, TRID) : [], st = AN.stdTrend(S, ro ? ro.ids : null).filter(x => x.pts.length > 1);
  const per = (S.rosters || []).length ? AN.groupStats(Object.entries(resultsOf(a)).map(([id, r]) => ({ id, r, ro: ((S.rosters || []).find(x => x.ids.includes(id)) || {}).name || 'Not on a class list' })), x => x.ro) : [];
  const bar = v => `<div class="bar"><i class="${v < 60 ? 'lo' : ''}" style="width:${v}%"></i></div>`;
  return `<div class="panel" id="r-trends"><h3>Trends across tests</h3>
    ${per.length > 1 ? `<h4 style="margin:8px 0 4px">This assessment by class</h4><table><tbody>${per.map(g => `<tr><td>${esc(g.k)}</td><td class="num">${g.n}</td><td style="width:40%">${bar(g.mean)}</td><td class="num">${Math.round(g.mean)}%</td></tr>`).join('')}</tbody></table>` : ''}
    <h4 style="margin:12px 0 4px">One student across tests</h4><div class="row"><input type="text" id="r-trid" inputmode="numeric" maxlength="6" placeholder="Student ID" value="${esc(TRID)}" style="width:130px" aria-label="Student ID to look up"><button class="btn small" data-x="trgo">Show</button></div>
    ${TRID ? (tr.length ? `<table style="margin-top:6px"><tbody>${tr.map(x => `<tr><td>${esc(x.a.name)}</td><td class="note">${new Date(x.t).toLocaleDateString()}</td><td style="width:35%">${bar(x.pct)}</td><td class="num">${Math.round(x.pct)}%</td></tr>`).join('')}</tbody></table>` : `<p class="note">No scores for ${esc(TRID)} yet.</p>`) : ''}
    <h4 style="margin:12px 0 4px">Standards over time${ro ? ' (' + esc(ro.name) + ')' : ''}</h4>
    ${st.length ? `<table><tbody>${st.map(x => `<tr><td><b>${esc(x.std)}</b></td><td>${x.pts.map(p => `<span class="pill" title="${esc(p.a.name)}">${Math.round(p.pct)}%</span>`).join(' → ')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">A standard appears here once two or more scored assessments have questions tagged with it.</p>'}</div>`; }
function reteachDoc(a, mast, ro) { return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(a.name)} reteach groups</title><style>body{font-family:Arial,Helvetica,sans-serif;margin:14mm;font-size:12pt}h1{font-size:16pt;margin:0 0 4px}h2{font-size:13pt;margin:16px 0 4px}p{margin:0 0 6px;color:#444}.ids{columns:4}</style></head><body>
  <h1>${esc(a.name)}: reteach groups</h1><p>Students below ${mThr()}% on each standard${ro ? ' · ' + esc(ro.name) : ''}. Student IDs only.</p>
  ${mast.filter(m => m.below.length).map(m => `<h2>${esc(m.std)} · class ${Math.round(m.pct)}% · questions ${m.items.map(i => i + 1).join(', ')} · ${m.below.length} student${m.below.length === 1 ? '' : 's'}</h2><div class="ids">${m.below.map(id => `<div>${esc(id)}</div>`).join('')}</div>`).join('') || '<p>Every student reached mastery on every standard.</p>'}</body></html>`; }
function itemStats(a, withResp) { return a.items.map((it, i) => { let sum = 0, n = 0; const cnt = {}; withResp.forEach(([, r]) => { if (it.t === 'P' && r.resp[i] == null) return; const resp = r.resp[i] || []; const c = SS.credit(it, resp); if (c === null) return; sum += c; n++; const k = resp.join(','); cnt[k] = (cnt[k] || 0) + 1; });
    const lab = SS.labels(it); const wrong = Object.entries(cnt).filter(([k]) => k !== (it.key || []).join(',') && it.t !== 'P').sort((x, y) => y[1] - x[1])[0];
    return { i, n, pct: n ? 100 * sum / n : null, wrongAns: wrong ? (wrong[0] === '' ? 'blank' : wrong[0].split(',').map(k => lab[+k]).join('')) : '', wrongN: wrong ? wrong[1] : 0, wrong: wrong && wrong[0] !== '' ? wrong[0].split(',').map(k => lab[+k]).join('') + ` (${wrong[1]})` : wrong ? `blank (${wrong[1]})` : '' }; }); }
/* CSV files for email / gradebook. All follow the Class filter on the Results tab. */
const cell = v => { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
function exportRows(a) { const ro = (S.rosters || []).find(r => r.id === RROSTER); return { ro, rows: Object.entries(resultsOf(a)).filter(([id]) => !ro || ro.ids.includes(id)).sort((p, q) => p[0].localeCompare(q[0])) }; }
const ansText = (it, r) => r == null ? '' : it.t === 'P' ? String(r[0] ?? '') : r.length ? r.map(k => SS.labels(it)[k]).join('') : '';
const CSVS = {
  aeries: { name: 'Aeries import', note: 'Two columns, Stu Id and Score. In Aeries: Gradebook > Scores by Assignment > Import Scores from File, map the columns, check "Include Header".',
    make: (a, rows) => csv([['Stu Id', 'Score'], ...rows.map(([id, r]) => [id, r.s])]) },
  scores: { name: 'Scores', note: 'ID, score, points, percent, version, section scores and score band.',
    make: (a, rows) => csv([csvHead(a, '\u0001').split('\u0001'), ...rows.map(([id, r]) => [id, r.s, r.p, r.p ? Math.round(1000 * r.s / r.p) / 10 : 0, ...(a.vB ? [r.ver || ''] : []), ...(a.items.some(it => it.t === 'P') ? [r.resp && SS.score(a, r.resp).pending ? 'yes' : 'no'] : []), ...(a.sections || []).map(sc => r.sec && r.sec[sc.id] ? r.sec[sc.id].s : ''), AN.bandOf(pctOf(r), bandCuts())])]) },
  items: { name: 'Question analysis', note: 'Percent of credit earned on each question and the most common wrong answer.',
    make: (a, rows) => { const st = itemStats(a, rows.filter(([, r]) => r.resp)); return csv([['Question', 'Type', 'Section', 'Points', 'Correct answer', 'Students', 'Percent correct', 'Most common wrong answer', 'Students with that answer'],
      ...st.map(x => { const it = a.items[x.i], sec = (a.sections || []).find(z => z.id === it.sec); return [x.i + 1, SS.TYPES[it.t].short, sec ? sec.name : '', SS.itemPoints(it) * SS.weight(it), SS.keyLabel(it), x.n, x.pct == null ? '' : Math.round(x.pct * 10) / 10, x.wrongAns, x.wrongN || '']; })]); } },
  standards: { name: 'Standards', note: 'Each student\'s percent on every standard tag.', show: a => AN.stdTags(a).size > 0,
    make: (a, rows) => { const m = AN.mastery(a, rows, mThr()); return csv([['Student ID', ...m.map(x => x.std)], ...rows.filter(([, r]) => r.resp).map(([id]) => [id, ...m.map(x => { const v = x.per.find(p => p[0] === id); return v ? Math.round(v[1] * 10) / 10 : ''; })])]); } },
  combined: { name: 'Common exam combined', note: 'Every teacher\'s scores for this common exam, with teacher and class.', show: a => hasCommon(a),
    make: a => csv([['Teacher', 'Class', 'Student ID', 'Score', 'Points', 'Percent', 'Band'], ...AN.combined(S, a, settings().teacherName, S.rosters).map(x => [x.teacher, x.period, x.id, x.r.s, x.r.p, Math.round(pctOf(x.r) * 10) / 10, AN.bandOf(pctOf(x.r), bandCuts())])]) },
  answers: { name: 'Answers by question', note: 'Each student\'s bubbled answer for every question (numbered as on version A). Short answers show points given.',
    make: (a, rows) => csv([['Student ID', ...(a.vB ? ['Version'] : []), 'Score', 'Points', ...a.items.map((_, i) => 'Q' + (i + 1))], ['Answer key', ...(a.vB ? [''] : []), '', '', ...a.items.map(it => it.t === 'P' ? 'max ' + (it.n - 1) : SS.keyLabel(it))],
      ...rows.map(([id, r]) => [id, ...(a.vB ? [r.ver || ''] : []), r.s, r.p, ...a.items.map((it, i) => r.resp ? ansText(it, r.resp[i]) : '')])]) } };
function exportFiles(a, keys) { keys = keys.filter(k => CSVS[k] && (!CSVS[k].show || CSVS[k].show(a))); const { ro, rows } = exportRows(a), tag = ro ? ' - ' + ro.name.replace(/[^\w\- ]+/g, '').trim() : ''; return keys.map(k => ({ name: `${fname(a)}${tag} - ${CSVS[k].name}.csv`, text: CSVS[k].make(a, rows) })); }
const RV = $('#v-results');
RV.addEventListener('change', e => { const t = e.target;
  if (t.id === 'r-mthr') { settings().mastery = Math.max(1, Math.min(100, +t.value || 70)); save(); renderResults(); return; }
  if (t.id === 'r-tname') { settings().teacherName = t.value.trim().slice(0, 40); save(); renderResults(); return; }
  if (t.classList.contains('bn-n') || t.classList.contains('bn-m')) { const b = JSON.parse(JSON.stringify(bandCuts())), i = +t.dataset.i; if (t.classList.contains('bn-n')) b[i].n = t.value.trim() || b[i].n; else b[i].m = Math.max(0, Math.min(100, +t.value || 0)); settings().bands = b; save(); renderResults(); return; } });
RV.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'r-trid') { TRID = e.target.value.trim(); renderResults(); } });
RV.addEventListener('change', e => { if (e.target.dataset.csv) { settings().csvPick = [...RV.querySelectorAll('[data-csv]')].filter(x => x.checked).map(x => x.dataset.csv); save(); } if (e.target.id === 'r-mailto') { settings().mailTo = e.target.value.trim(); save(); } if (e.target.id === 'r-slipans') { settings().slipAnswers = e.target.checked; save(); } if (e.target.id === 'r-pick') { S.cur = e.target.value; save(); renderResults(); } if (e.target.id === 'r-roster') { RROSTER = e.target.value; renderResults(); } });
function tableRows(a, sep) { const R = resultsOf(a); return Object.entries(R).sort((x, y) => x[0].localeCompare(y[0])).map(([id, r]) => [id, r.s, r.p, r.p ? Math.round(1000 * r.s / r.p) / 10 : 0, ...(a.vB ? [r.ver || ''] : []), ...(a.items.some(it => it.t === 'P') ? [r.resp && SS.score(a, r.resp).pending ? 'yes' : 'no'] : []), ...(a.sections || []).map(s => r.sec && r.sec[s.id] ? r.sec[s.id].s : ''), AN.bandOf(pctOf(r), bandCuts())].join(sep)); }
const csvHead = (a, sep) => ['Student ID', 'Score', 'Points Possible', 'Percent', ...(a.vB ? ['Version'] : []), ...(a.items.some(it => it.t === 'P') ? ['Short answers pending'] : []), ...(a.sections || []).map(s => s.name.replace(/[,\t]/g, ' ')), 'Band'].join(sep);
RV.addEventListener('click', async e => { const a = getA(S.cur), t = e.target.closest('button'); if (!t) return;
  if (t.dataset.scope) { RSCOPE = t.dataset.scope; renderResults(); return; }
  if (t.dataset.cdel) { delete (S.common[a.id] || {})[t.dataset.cdel]; save(); renderResults(); toast(`Removed ${t.dataset.cdel}'s results`); return; }
  switch (t.dataset.x) {
    case 'bandedit': BANDEDIT = !BANDEDIT; renderResults(); return;
    case 'trgo': TRID = ($('#r-trid').value || '').trim(); renderResults(); return;
    case 'reteach': { const { ro, rows } = exportRows(a), m = AN.mastery(a, rows, mThr()); await api.print(reteachDoc(a, m, ro)); return; }
    case 'cexport': { const me = settings().teacherName; if (!me) { toast('Type your name first, so colleagues can tell the files apart'); $('#r-tname').focus(); return; }
      const R = resultsOf(a), per = {}; Object.keys(R).forEach(id => { const r = (S.rosters || []).find(x => x.ids.includes(id)); if (r) per[id] = r.name; });
      const rows = Object.fromEntries(Object.entries(R).map(([id, r]) => [id, { s: r.s, p: r.p, resp: r.resp, ver: r.ver, sec: r.sec, t: r.t }]));
      const file = { name: `${fname(a)} - results - ${me.replace(/[^\w\- ]+/g, '').trim() || 'teacher'}.sheetscanner.json`, text: JSON.stringify({ sheetScanner: 'results', v: 1, aid: a.id, name: a.name, kh: keyHash(a), teacher: me, exported: now(), rows, periods: per }) };
      const r = await api.shareFiles([file], { subject: `${a.name}: results from ${me}`, body: `My results for the common exam "${a.name}" (${Object.keys(rows).length} sheets, student IDs only).\nIn Sheet Scanner: Results > Common exam > Import colleagues' results, then pick the attached file.` }); if (r) toast('Results file ready to send'); return; }
    case 'cimport': { const f = await api.openFile([{ name: 'Sheet Scanner results', extensions: ['json'] }]); if (!f) return; let j; try { j = JSON.parse(f.text); } catch (err) { j = null; }
      if (!j || j.sheetScanner !== 'results' || !j.rows) { toast("That file isn't a Sheet Scanner results file"); return; }
      if (!getA(j.aid)) { toast(`That file is for "${j.name}" (code ${j.aid}), which isn't on this computer. Import the common exam first.`, 7000); return; }
      if (j.teacher === settings().teacherName) { toast('That file has your own name on it. Ask the colleague to type their name before exporting.', 7000); return; }
      S.common = S.common || {}; (S.common[j.aid] = S.common[j.aid] || {})[j.teacher] = { exported: j.exported, kh: j.kh, rows: j.rows, periods: j.periods || {} }; S.cur = j.aid; save(); renderResults();
      toast(`Imported ${Object.keys(j.rows).length} sheets from ${j.teacher}${j.kh !== keyHash(getA(j.aid)) ? '. Note: their answer key differs from yours.' : ''}`, 6000); return; } }
  if (t.dataset.del) { $('#r-conf').innerHTML = `<div class="lock">Remove the score for ${esc(t.dataset.del)}? <button class="btn small primary" data-delyes="${esc(t.dataset.del)}">Remove</button> <button class="btn small" data-x="no">Cancel</button></div>`; return; }
  if (t.dataset.delyes) { delete resultsOf(a)[t.dataset.delyes]; S.deleted.r[a.id + '/' + t.dataset.delyes] = now(); save(); renderResults(); return; }
  const x = t.dataset.x; if (!x) return;
  if (x === 'slipspdf' || x === 'slipsprint') { const ro = (S.rosters || []).find(r => r.id === RROSTER); const rows = Object.entries(resultsOf(a)).filter(([id]) => !ro || ro.ids.includes(id)).sort((p, q) => p[0].localeCompare(q[0]));
    if (!rows.length) { toast('No scores to make slips from'); return; } const html = SS.slipsDoc(a, rows, { answers: !!settings().slipAnswers });
    if (x === 'slipspdf') { const f = await api.savePDF(html, `${fname(a)} result slips.pdf`); if (f) toast(WEB ? PDFHINT : `Saved ${rows.length} slips`); } else await api.print(html); return; }
  if (x === 'email' || x === 'savecsv') { const keys = [...RV.querySelectorAll('[data-csv]')].filter(c => c.checked).map(c => c.dataset.csv); if (!keys.length) { toast('Tick at least one file'); return; }
    const { ro, rows } = exportRows(a); if (!rows.length) { toast('No scores to export' + (ro ? ' for ' + ro.name : '')); return; }
    const files = exportFiles(a, keys), to = ($('#r-mailto') || {}).value || '';
    if (x === 'savecsv') { const r = await api.saveFiles(files); if (r) toast(r.folder ? `Saved ${files.length} file${files.length > 1 ? 's' : ''} to ${r.folder}` : `Saved ${files.length} file${files.length > 1 ? 's' : ''}`); return; }
    const avg = rows.length ? Math.round(rows.reduce((t, [, r]) => t + (r.p ? 100 * r.s / r.p : 0), 0) / rows.length) : 0;
    const subject = `${a.name}${ro ? ' - ' + ro.name : ''} results`, body = `${a.name}${ro ? ' (' + ro.name + ')' : ''}: ${rows.length} sheets scored, average ${avg}%.\nAttached: ${files.map(f => f.name).join(', ')}.\nSent from Sheet Scanner. Student IDs only, no names.`;
    try { const r = await api.shareFiles(files, { to, subject, body }); if (!r) return;
      if (r.mode === 'folder') toast('Your email opened. Attach the CSV files from the folder that just opened.', 9000); else if (r.mode === 'download') toast('Files downloaded. Your email opened; attach them from Downloads.', 9000); else toast('Choose your email app to send the files'); }
    catch (err) { api.log('error', 'share ' + err); toast('Could not open the share menu; use Save CSV files instead'); } return; }
  if (x === 'copy') { const txt = [csvHead(a, '\t'), ...tableRows(a, '\t')].join('\n'); try { await navigator.clipboard.writeText(txt); toast('Copied. Paste into cell A1 of a Google Sheet'); } catch (err) { toast('Copy failed; use Save CSV instead'); } }
  if (x === 'clear') $('#r-conf').innerHTML = `<div class="lock">Clear all ${scanned(a)} scores for this assessment? A backup is made first. <button class="btn small primary" data-x="clearyes">Clear</button> <button class="btn small" data-x="no">Cancel</button></div>`;
  if (x === 'clearyes') { await api.backup('before-clear'); Object.keys(resultsOf(a)).forEach(id => S.deleted.r[a.id + '/' + id] = now()); delete S.results[a.id]; save(); renderResults(); }
  if (x === 'no') $('#r-conf').innerHTML = ''; });

/* ============ settings ============ */
let BK = null;
async function renderSettings() {
  const el = $('#v-settings'); const st = settings(); const p = preferred(); const live = CAM.stream && CAM.stream.getVideoTracks()[0];
  const camRows = CAM.devices.map((d, i) => { const inUse = live && live.getSettings().deviceId === d.deviceId; const chosen = p && p.deviceId === d.deviceId;
    return `<li><span class="dot ${inUse ? '' : chosen ? '' : 'x'}"></span><div><b>${esc(d.label || 'Camera ' + (i + 1))}</b><small>${inUse ? `In use · ${CAM.res}` : chosen ? 'Selected · connected' : 'Connected'}</small></div><span>${chosen ? '<span class="pill">Selected</span>' : `<button class="btn small" data-cam="${esc(d.deviceId)}">Use this camera</button>`}</span></li>`; }).join('');
  const lostSel = st.cam && st.cam.label && !p ? `<li><span class="dot bad"></span><div><b>${esc(st.cam.label)}</b><small>Disconnected. Waiting for it to be plugged back in.</small></div><span></span></li>` : '';
  el.innerHTML = `<h2>Settings</h2><p class="sub">Devices, reading, classes, backups and sync.</p>
  <div class="split even"><div>
   ${window.ACCT ? ACCT.panel() : ''}
   <div class="panel"><div class="row between"><h3 style="margin:0">Cameras</h3><button class="btn small" id="s-rescan">Check again</button></div>
     <ul class="devlist">${camRows}${lostSel}</ul>${!CAM.devices.length && !lostSel ? '<p class="warnline">No camera detected.</p>' : ''}
     ${CAM.state === 'blocked' ? `<p class="warnline">${esc(CAM.msg)}</p>` : ''}${CAM.state === 'lowres' ? `<p class="warnline">This camera is running at ${CAM.res}. 1280×720 or higher reads more reliably.</p>` : ''}
     <div class="row" style="margin-top:10px"><button class="btn small" id="s-test">Test camera</button>${WEB ? '' : '<button class="btn small" id="s-privacy">Windows camera privacy settings</button>'}</div>
     <div class="help"><b>If the camera isn't working</b><ol><li>Unplug the document camera, wait five seconds, and plug it into a different USB port. The app notices on its own.</li><li>Close Zoom, Teams, OBS or the Windows Camera app; only one app can use a camera at a time.</li><li>In Windows privacy settings, turn on <i>Camera access</i> and <i>Let desktop apps access your camera</i>.</li><li>If the camera has its own software (e.g. IPEVO Visualizer), close it before scanning.</li><li>Still stuck: upload copier scans on the Scan tab instead.</li></ol></div></div>
   ${api.watchStart ? `<div class="panel"><h3>Copier scan folder</h3><p class="note" style="margin-top:0">Set the copier to scan to a folder, then pick that folder here. While Sheet Scanner is open, new PDFs and photos in it are read automatically and then moved into a "Read by Sheet Scanner" folder inside it.</p>
     <div class="row">${st.watchDir ? `<span class="pill" title="${esc(st.watchDir)}">${esc(st.watchDir.length > 48 ? '…' + st.watchDir.slice(-46) : st.watchDir)}</span><button class="btn small" id="s-watchoff">Stop</button>` : ''}<button class="btn small" id="s-watch">${st.watchDir ? 'Change folder' : 'Choose folder'}</button></div></div>` : ''}
   ${WEB ? '' : `<div class="panel"><h3>Updates</h3><label class="chk"><input type="checkbox" id="s-upd"${st.updCheck !== false ? ' checked' : ''}> Check for a new version when this computer is online</label><p class="note">Sheet Scanner works fully offline; this only reads the list of releases on GitHub. Updates keep all your assessments and scores.</p>
     <div class="row">${UPD ? `<b>Version ${esc(UPD.v)} is available.</b>${UPD.exe ? `<button class="btn small primary" id="s-updgo">Download and install</button>` : ''}<a href="${esc(UPD.url)}" target="_blank" rel="noopener">Release page</a>` : `<span class="note">${UPDCHECKED ? `You have the newest version (${esc(INFO.version || '')}).` : ''}</span>`}<button class="btn small" id="s-updnow">Check now</button></div></div>`}
   <div class="panel"><h3>Reading</h3>
     <label class="f">Mark sensitivity: <span id="s-sensv">${sensLabel(st.sens)}</span><input type="range" id="s-sens" min="-3" max="3" step="1" value="${st.sens}"></label>
     <p class="note">Raise it if light pencil marks are being sent to Review; lower it if erasures are counted as answers.</p>
     <label class="chk" style="margin-top:8px"><input type="checkbox" id="s-blank"${st.flagBlank ? ' checked' : ''}> Send blank answers to Review (otherwise they're scored as wrong)</label>
     <label class="f" style="margin-top:10px">Repeat sheets (a student ID scanned again for the same assessment)<select id="s-dup"><option value="reject"${(st.dupPolicy || 'reject') === 'reject' ? ' selected' : ''}>Keep the first score; don't count the repeat</option><option value="ask"${st.dupPolicy === 'ask' ? ' selected' : ''}>Ask me in Review</option><option value="replace"${st.dupPolicy === 'replace' ? ' selected' : ''}>Replace with the newest sheet</option></select></label>
     <label class="chk" style="margin-top:10px"><input type="checkbox" id="s-sound"${st.sound !== false ? ' checked' : ''}> Play a shutter sound and a tone after each sheet (phones also vibrate)</label></div>
   <div class="panel"><div class="row between"><h3 style="margin:0">Class rosters</h3><button class="btn small" id="s-ronew">New roster</button></div>
     <p class="note">Student IDs only. Scanned IDs that aren't on any roster go to Review, and Results can list who hasn't turned in a sheet.</p>
     ${(S.rosters || []).map(r => `<div class="issue" data-ro="${r.id}"><div class="row"><input type="text" class="roname" value="${esc(r.name)}" maxlength="40" style="flex:1"><span class="pill">${r.ids.length} IDs</span><button class="btn small" data-roimp="1">Import CSV</button><button class="btn small" data-rodel="1">Delete</button></div><textarea class="roids" placeholder="Paste 6-digit student IDs, one per line or separated by commas">${esc(r.ids.join('\n'))}</textarea></div>`).join('') || '<p class="note">No rosters yet.</p>'}</div>
  </div><div>
   <div class="panel"><div class="row between"><h3 style="margin:0">Backups</h3><button class="btn small primary" id="s-bk">Back up now</button></div>
     <p class="note">A backup is made every day you use the app and before deleting, clearing, regrading, importing or restoring. The 40 newest are kept.</p>
     <div id="s-bklist" class="scroll" style="max-height:300px;overflow:auto"><p class="note">Loading…</p></div>
     <div class="row" style="margin-top:10px"><button class="btn small" id="s-bkexp">Save a backup file…</button><button class="btn small" id="s-bkimp">Restore from a file…</button></div><div id="s-bkconf"></div></div>
   ${WEB ? `<div class="panel"><h3>Moving data between devices</h3><p class="note" style="margin-top:0">On a phone or tablet your assessments and scores are kept inside this app on this device. To move them to another device or the Windows app, use <b>Save a backup file</b> above and open it there with <b>Restore from a file</b>. Saving a backup file now and then also protects you if the app is removed.</p></div>` : `<div class="panel"><h3>Sync between computers</h3>
     ${SYNC ? `<p class="okline">Syncing through: ${esc(SYNC)}</p><div class="row"><button class="btn small" id="s-syncnow">Sync now</button><button class="btn small" id="s-syncch">Change folder</button><button class="btn small" id="s-syncoff">Stop syncing</button></div>` : `<p class="note" style="margin-top:0">Pick a folder that both computers can reach, like a Google Drive for desktop or OneDrive folder. Each computer writes its own file there and merges the others', so assessments, keys and scores stay in step.</p><button class="btn small dark" id="s-syncch">Choose shared folder…</button>`}</div>`}
   <div class="panel"><h3>About</h3><p class="note" style="margin-top:0">Sheet Scanner ${esc(INFO.version || '')} · ${WEB ? esc(INFO.dataDir || '') : 'Data folder: ' + esc(INFO.dataDir || '')}</p>${WEB ? '' : '<div class="row"><button class="btn small" id="s-data">Open data folder</button><button class="btn small" id="s-logs">Open log folder</button></div>'}</div>
  </div></div>`;
  loadBackups();
}
const sensLabel = v => ({ '-3': 'much stricter', '-2': 'stricter', '-1': 'slightly stricter', '0': 'normal', '1': 'slightly more sensitive', '2': 'more sensitive', '3': 'most sensitive' })[String(v)];
async function loadBackups() { const box = $('#s-bklist'); if (!box) return; BK = await api.backups();
  box.innerHTML = BK.length ? `<table><thead><tr><th>When</th><th>Why</th><th class="num">Contents</th><th></th></tr></thead><tbody>${BK.map(b => `<tr><td>${esc(b.date)}</td><td>${esc(b.reason.replace(/-/g, ' '))}</td><td class="num">${b.counts ? `${b.counts.assessments} assessments, ${b.counts.scores} scores` : '?'}</td><td class="num"><button class="btn small" data-restore="${esc(b.name)}">Restore</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">No backups yet.</p>'; }
const SV = $('#v-settings');
SV.addEventListener('input', e => { const t = e.target; if (t.id === 's-sens') { settings().sens = +t.value; $('#s-sensv').textContent = sensLabel(t.value); save(); }
  const ro = t.closest('[data-ro]'); if (ro) { const r = S.rosters.find(x => x.id === ro.dataset.ro); if (t.classList.contains('roname')) r.name = t.value; if (t.classList.contains('roids')) { r.ids = [...new Set((t.value.match(/\b\d{6}\b/g) || []))]; ro.querySelector('.pill').textContent = r.ids.length + ' IDs'; } r.updated = now(); save(); } });
SV.addEventListener('change', e => { if (e.target.id === 's-upd') { settings().updCheck = e.target.checked; save(); if (e.target.checked) checkUpdate(); } if (e.target.id === 's-blank') { settings().flagBlank = e.target.checked; save(); } if (e.target.id === 's-dup') { settings().dupPolicy = e.target.value; save(); } if (e.target.id === 's-sound') { settings().sound = e.target.checked; save(); if (e.target.checked) { shutter(); beep('ok'); } } });
SV.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.cam) { const d = CAM.devices.find(x => x.deviceId === t.dataset.cam); settings().cam = { id: d.deviceId, label: d.label }; save(); fillPick(); if (CAM.stream) { stopCam(); await startCam(); } else await probe(); renderSettings(); return; }
  if (t.dataset.restore) { $('#s-bkconf').innerHTML = `<div class="lock">Restore the backup from ${esc(t.dataset.restore.slice(7, 17))}? Your current data is backed up first. <button class="btn small primary" data-restoreyes="${esc(t.dataset.restore)}">Restore</button> <button class="btn small" id="s-bkno">Cancel</button></div>`; return; }
  if (t.dataset.restoreyes) { try { S = await api.restore(t.dataset.restoreyes); defaults(); toast('Backup restored'); renderSettings(); } catch (err) { toast('That backup could not be restored'); } return; }
  const ro = t.closest('[data-ro]');
  if (ro && t.dataset.rodel) { S.deleted.ro[ro.dataset.ro] = now(); S.rosters = S.rosters.filter(r => r.id !== ro.dataset.ro); save(); renderSettings(); return; }
  if (ro && t.dataset.roimp) { const f = await api.openFile([{ name: 'CSV or text', extensions: ['csv', 'txt'] }]); if (!f) return; const r = S.rosters.find(x => x.id === ro.dataset.ro); const ids = f.text.match(/\b\d{6}\b/g) || []; r.ids = [...new Set([...r.ids, ...ids])]; r.updated = now(); save(); renderSettings(); toast(`Imported ${new Set(ids).size} IDs from ${f.name}`); return; }
  switch (t.id) {
    case 's-rescan': await listDevices(); await probe(); renderSettings(); break;
    case 's-watch': { const d = await api.watchChoose(); if (!d) break; if (await api.watchStart(d)) { settings().watchDir = d; save(); watchNote(); renderSettings(); toast('Watching the copier folder. New scans are read automatically.'); } else toast('That folder could not be opened'); break; }
    case 's-updnow': await checkUpdate(true); break;
    case 's-updgo': { if (!UPD || !UPD.exe) break; await api.backup('before-update'); t.disabled = true; t.textContent = 'Downloading…'; toast(`Downloading Sheet Scanner ${UPD.v} (${Math.round(UPD.exe.size / 1048576)} MB). The installer opens when it's done and Sheet Scanner closes.`, 9000);
      const r = await api.updateInstall(UPD.exe.url, UPD.exe.name, UPD.exe.size); if (!r || !r.ok) { t.disabled = false; t.textContent = 'Download and install'; toast((r && r.error) || 'The download failed. Try again, or use the release page.', 8000); } break; }
    case 's-watchoff': await api.watchStop(); delete settings().watchDir; save(); watchNote(); renderSettings(); toast('Stopped watching the copier folder'); break;
    case 's-test': show('scan'); if (!CAM.stream) startCam(); break;
    case 's-privacy': api.openCameraPrivacy(); break;
    case 's-ronew': S.rosters = S.rosters || []; S.rosters.push({ id: uid(5), name: 'Period ' + (S.rosters.length + 1), ids: [], updated: now() }); save(); renderSettings(); break;
    case 's-bk': await save(true); await saving; await api.backup('manual'); toast('Backup saved'); loadBackups(); break;
    case 's-bkno': $('#s-bkconf').innerHTML = ''; break;
    case 's-bkexp': { await saving; const f = await api.exportBackup(); if (f) toast('Backup file saved'); break; }
    case 's-bkimp': { try { const s = await api.importBackup(); if (s) { S = s; defaults(); toast('Restored from the file'); renderSettings(); } } catch (err) { toast('That file is not a Sheet Scanner backup'); } break; }
    case 's-syncch': { try { await saving; const r = await api.chooseSync(); if (r) { S = r.state; SYNC = r.syncFolder; defaults(); toast('Sync is on'); renderSettings(); } } catch (err) { toast('That folder could not be used for sync'); } break; }
    case 's-syncoff': await api.syncOff(); SYNC = null; toast('Sync is off. Your data stays on this computer.'); renderSettings(); break;
    case 's-syncnow': { await saving; const s = await api.syncNow(); if (s) { S = s; defaults(); toast('Synced'); render(CURVIEW); } break; }
    case 's-data': api.openData(); break;
    case 's-logs': api.openLogs(); break;
  } });

/* optional update check (desktop): compares this version with the latest GitHub release when online */
let UPD = null, UPDCHECKED = false; const RELEASES = 'https://api.github.com/repos/nickjcherms-debug/Sheet-scanner/releases?per_page=5';   // the list (not /latest) answers 200 even before the first release
const newer = (x, y) => { const p = v => String(v).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0); const a = p(x), b = p(y); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return false; };
// Only the Windows app checks (the web and Android versions update through GitHub Pages).
async function checkUpdate(asked) { if (WEB || (!asked && settings().updCheck === false) || !navigator.onLine || !INFO.version) { if (asked) toast('This computer is offline'); return; }
  try { const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } }); if (!r.ok) return; UPDCHECKED = true; const j = (await r.json()).find(x => !x.draft && !x.prerelease); if (!j) { if (asked) renderSettings(); return; }
    const exe = (j.assets || []).find(x => /^Sheet[ .]Scanner[ .]Setup[ .].*\.exe$/i.test(x.name));
    if (j.tag_name && newer(j.tag_name, INFO.version)) { UPD = { v: j.tag_name.replace(/^v/, ''), url: j.html_url, exe: exe && INFO.platform === 'win32' ? { url: exe.browser_download_url, name: exe.name, size: exe.size } : null }; toast(`Sheet Scanner ${UPD.v} is available. See Settings > Updates.`, 8000); if (CURVIEW === 'settings') renderSettings(); } else if (asked) renderSettings(); } catch (e) { if (asked) toast('Could not reach GitHub to check for updates'); } }
/* startup device check: open the preferred camera briefly to confirm it works */
async function probe() {
  if (!navigator.mediaDevices) { CAM.state = 'none'; chip(); return; }
  if (WEB) { await listDevices(); CAM.state = 'unknown'; chip(); return; }   // phones ask for camera permission only when Start camera is tapped
  await listDevices(); if (!CAM.devices.length) { CAM.state = 'none'; chip(); return; }
  if (CAM.stream) { chip(); return; }
  const dev = preferred() || CAM.devices[0];
  try { const s = await openCam(dev.deviceId); const st = s.getVideoTracks()[0].getSettings(); CAM.res = `${st.width}×${st.height}`; s.getTracks().forEach(t => t.stop()); await listDevices();
    const d = CAM.devices.find(x => x.deviceId === st.deviceId) || dev; if (!settings().cam || !settings().cam.id) { settings().cam = { id: d.deviceId, label: d.label }; save(); } fillPick();
    CAM.state = (st.width * st.height < 1280 * 720) ? 'lowres' : 'ok'; }
  catch (e) { CAM.state = 'blocked'; CAM.msg = camError(e); api.log('warn', 'probe: ' + e.name); }
  chip();
}

/* ============ boot ============ */
api.onExternal(s => { S = s; defaults(); if (CURVIEW !== 'edit') render(CURVIEW); else toast('Updated from the other computer'); });
api.onMenu(async m => { if (m === 'backup') { await saving; await api.backup('manual'); toast('Backup saved'); } });
(async () => {
  INFO = await api.info(); setTimeout(checkUpdate, 15000);
  const res = await api.load(); S = res.state; SYNC = res.syncFolder; defaults();
  if (res.recovered) toast(res.recovered);
  try { const q = await api.loadQueue(); q.filter(sh => sh && Array.isArray(sh.issues) && sh.issues.length).forEach(sh => { Q.push(sh); LOG.push(sh); }); tally.rv = Q.length; if (Q.length && !res.recovered) toast(`${Q.length} sheet${Q.length > 1 ? 's' : ''} from last time still need review`); } catch (e) { api.log('warn', 'queue load ' + e); }
  $('#cam-flip').checked = !!settings().mirror; $('#cam-auto').checked = settings().autoscan !== false;
  if (settings().watchDir && api.watchStart) api.watchStart(settings().watchDir).then(ok => { if (!ok) toast('The copier scan folder could not be opened. Check Settings.'); watchNote(); });
  show('home'); renderLog(); renderBadge(); probe(); if (!settings().tourDone && !window.__NO_TOUR) setTimeout(startTour, 700);
  if (window.ACCT) ACCT.init({ get S() { return S; }, save, settings, toast, uid, now, esc, renderEdit, renderHome, api });
  window.__T = { ACCT: window.ACCT, exportFiles, CSVS, settings, trySample, AN,  get S() { return S; }, Q, LOG, processImage, SS, keyHash, show, regrade, endTour };
})();
})();
