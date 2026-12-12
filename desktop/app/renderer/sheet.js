/* Answer-sheet layouts, SVG generation, scoring. Shared by the editor, printing and the reader. */
(function () {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PW = 215.9, PH = 279.4;
const MK = [[12, 12], [203.9, 12], [12, 267.4], [203.9, 267.4]], MSZ = 7;
const QR = { x: 166, y: 7, s: 26 };
// Timing dots: a small square beside every answer row and ID row, on both page edges (new sheets, QR prefix SG3).
const TRK = { xL: 12, xR: 206.5, size: 2.2 };
const ID = { x: 27, dx: 6.2, y: 54, dy: 5.4, cols: 6, r: 2.1 };
const LAYOUTS = {
  S: { key: 'S', name: 'Standard (up to 50)', max: 50, rows: 17, cols: [19, 81, 143], y: 116, dy: 8.5, bx: 11, bdx: 5.1, r: 2.1, maxCh: 10, maxPts: 8, num: 3.4, lab: 2.5, samp: 1.5 },
  D: { key: 'D', name: 'Dense (51 to 100)', max: 100, rows: 25, cols: [16, 62, 108, 154], y: 113, dy: 6, bx: 9.2, bdx: 4.6, r: 1.85, maxCh: 6, maxPts: 5, num: 2.8, lab: 2.2, samp: 1.3 },
  G: { key: 'G', name: 'Large print (up to 30)', max: 30, rows: 15, cols: [22, 112], y: 118, dy: 9.8, bx: 13, bdx: 7.2, r: 2.9, maxCh: 10, maxPts: 8, num: 4.6, lab: 3.3, samp: 1.8 }
};
const TYPES = {
  M: { l: 'Multiple choice', short: 'MC', min: 2, max: 10, def: 4 },
  T: { l: 'True / False', short: 'T/F', min: 2, max: 2, def: 2 },
  S: { l: 'Select all that apply', short: 'Select all', min: 2, max: 10, def: 5 },
  J: { l: 'Matching', short: 'Match', min: 2, max: 10, def: 6 },
  P: { l: 'Short answer (teacher points)', short: 'Short ans.', min: 2, max: 10, def: 4 }
};
const layoutKey = a => a.items.length > 50 ? 'D' : a.large && a.items.length <= 30 ? 'G' : 'S';
const L = a => LAYOUTS[layoutKey(a)];
const itemPos = (Lo, i) => ({ x0: Lo.cols[Math.floor(i / Lo.rows)], y: Lo.y + (i % Lo.rows) * Lo.dy });
const bub = (Lo, i, k) => { const p = itemPos(Lo, i); return [p.x0 + Lo.bx + k * Lo.bdx, p.y]; };
const idb = (c, d) => [ID.x + c * ID.dx, ID.y + d * ID.dy];
function maxChoices(t, Lo) { return t === 'T' ? 2 : t === 'P' ? Lo.maxPts + 1 : Math.min(TYPES[t].max, Lo.maxCh); }
function labels(it) { if (it.t === 'T') return ['T', 'F']; if (it.t === 'P') return Array.from({ length: it.n }, (_, i) => String(i)); return 'ABCDEFGHIJ'.slice(0, it.n).split(''); }
function itemPoints(it) { return it.t === 'P' ? it.n - 1 : (+it.pts || 0); }
function weight(it) { const w = +it.w; return isFinite(w) && w >= 0 ? (it.w === undefined || it.w === '' ? 1 : w) : 1; }
// Fraction of credit for a response (array of chosen indices). null = not scored (no key).
function credit(it, r) {
  r = r || [];
  if (it.t === 'P') return r.length === 1 ? r[0] / (it.n - 1) : 0;
  const k = it.key || []; if (!k.length) return null;
  if (it.t === 'S') { const hit = r.filter(x => k.includes(x)).length, wrong = r.length - hit; return it.partial ? Math.max(0, (hit - wrong) / k.length) : (hit === k.length && !wrong ? 1 : 0); }
  if (r.length !== 1) return 0;
  if (r[0] === k[0]) return 1;
  return Math.max(0, Math.min(100, (it.pc && it.pc[r[0]]) || 0)) / 100;
}
// resp is in the assessment's own (version A) order. A short-answer entry of null means "not graded yet".
function score(a, resp) {
  let s = 0, p = 0, pending = 0; const bySec = {};
  a.items.forEach((it, i) => { if (it.t === 'P' && resp[i] == null) pending++; const f = credit(it, resp[i]); if (f === null) return; const pts = itemPoints(it) * weight(it); s += f * pts; p += pts;
    const b = bySec[it.sec || ''] || (bySec[it.sec || ''] = { s: 0, p: 0 }); b.s += f * pts; b.p += pts; });
  const r2 = v => Math.round(v * 100) / 100;
  Object.values(bySec).forEach(b => { b.s = r2(b.s); b.p = r2(b.p); });
  return { s: r2(s), p: r2(p), sec: bySec, pending };
}
// Version B shows the same questions in a shuffled order; a.vB[j] = index (in A order) of the question printed at position j.
function versionView(a, v) {
  if (v === 'B' && a.vB && a.vB.length === a.items.length) return Object.assign({}, a, { items: a.vB.map(i => a.items[i]), _ver: 'B', _order: a.vB });
  return Object.assign({}, a, { _ver: a.vB ? 'A' : '', _order: null });
}
// Map answers read from a version's sheet back into A order.
function toBase(view, resp) { if (!view._order) return resp.slice(); const out = []; view._order.forEach((bi, j) => { out[bi] = resp[j]; }); return out; }
function shuffleOrder(a, scope) {
  const n = a.items.length, idx = [...Array(n).keys()], rnd = () => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 4294967296; };
  const shuf = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  if (scope === 'all') return shuf(idx);
  const groups = []; idx.forEach(i => { const g = groups[groups.length - 1]; if (g && a.items[g[0]].sec === a.items[i].sec) g.push(i); else groups.push([i]); });
  return groups.flatMap(g => shuf(g));
}
function wrap(text, max) { const out = []; String(text || '').split(/\n/).forEach(par => { let line = ''; par.split(/\s+/).forEach(w => { if (!w) return; if ((line + ' ' + w).trim().length > max) { if (line) out.push(line); line = w; } else line = (line + ' ' + w).trim(); }); if (line) out.push(line); }); return out; }
function qrPath(text, x, y, size) {
  const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = size / n; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${(x + c * m).toFixed(3)} ${(y + r * m).toFixed(3)}h${m.toFixed(3)}v${m.toFixed(3)}h${(-m).toFixed(3)}z`;
  return `<path d="${d}" fill="#000" shape-rendering="crispEdges"/>`;
}
function sectionRanges(a) {
  const out = []; a.items.forEach((it, i) => { const sec = (a.sections || []).find(s => s.id === it.sec); const name = sec ? sec.name : ''; const last = out[out.length - 1];
    if (last && last.name === name) last.to = i + 1; else out.push({ name, from: i + 1, to: i + 1 }); });
  return out.filter(r => r.name);
}
// opts.key: draw the correct answers (instructor copy)
// Student sheets can print in Spanish (a.lang 'es'); the layout is identical, so reading is unaffected.
const ES = { 'Period': 'Periodo', 'Date': 'Fecha', 'Do not write your name on this sheet.': 'No escribas tu nombre en esta hoja.', 'Student ID': 'Número de estudiante', 'Code': 'Código', 'Version': 'Versión',
  'Instructions': 'Instrucciones', 'Sections': 'Secciones', 'Marking': 'Cómo marcar', 'Right': 'Bien', 'Wrong': 'Mal', 'pts': 'pts', 'questions': 'preguntas',
  'Fill each bubble completely with a dark pencil or pen. Erase changes cleanly.': 'Rellena cada círculo por completo con lápiz o pluma oscura. Borra bien los cambios.',
  'Write your 6-digit ID in the boxes and fill one bubble under each digit.': 'Escribe tu número de 6 dígitos en las casillas y rellena un círculo debajo de cada dígito.',
  'Items marked * : fill ALL answers that apply.': 'Preguntas con * : rellena TODAS las respuestas correctas.',
  'Items marked # are scored by your teacher: leave them empty.': 'Las preguntas con # las califica tu maestro: déjalas en blanco.',
  'teacher scored': 'lo califica el maestro', 'Do not fold or write near the corner squares': 'No dobles la hoja ni escribas cerca de los cuadros de las esquinas' };
function sheetSVG(a, opts = {}) {
  const Lo = L(a), o = [], F = 'font-family="Arial,Helvetica,sans-serif"', T = t => (a.lang === 'es' && !opts.key && ES[t]) || t;
  const labs = it => a.lang === 'es' && !opts.key && it.t === 'T' ? ['V', 'F'] : labels(it);   // Verdadero / Falso
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}mm" height="${PH}mm" ${F}><rect width="${PW}" height="${PH}" fill="#fff"/>`);
  MK.forEach(([x, y]) => o.push(`<rect x="${x - MSZ / 2}" y="${y - MSZ / 2}" width="${MSZ}" height="${MSZ}" fill="#000"/>`));
  o.push(`<text x="20" y="19" font-size="${a.name.length > 40 ? 5 : 6}" font-weight="700">${esc(a.name.slice(0, 56))}</text>`);
  if (opts.key) o.push(`<text x="20" y="29" font-size="4" font-weight="700" fill="#b3261e">INSTRUCTOR ANSWER KEY. DO NOT DISTRIBUTE.</text>`);
  else {
    // No name field: sheets identify students by ID only.
    o.push(`<text x="20" y="29" font-size="3.6">${T('Period')}</text><line x1="${a.lang === 'es' && !opts.key ? 37 : 33}" y1="29.5" x2="48" y2="29.5" stroke="#000" stroke-width=".25"/>`);
    o.push(`<text x="54" y="29" font-size="3.6">${T('Date')}</text><line x1="${a.lang === 'es' && !opts.key ? 65 : 63}" y1="29.5" x2="88" y2="29.5" stroke="#000" stroke-width=".25"/>`);
    o.push(`<text x="94" y="29" font-size="2.9" fill="#555">${T('Do not write your name on this sheet.')}</text>`);
  }
  o.push(qrPath(`SG3:${a.id}:${Lo.key}${a._ver ? ':' + a._ver : ''}`, QR.x, QR.y, QR.s));
  trackRows(a).forEach(y => [TRK.xL, TRK.xR].forEach(x => o.push(`<rect x="${(x - TRK.size / 2).toFixed(2)}" y="${(y - TRK.size / 2).toFixed(2)}" width="${TRK.size}" height="${TRK.size}" fill="#000"/>`)));
  o.push(`<text x="${QR.x + QR.s / 2}" y="${QR.y + QR.s + 3.6}" font-size="2.8" text-anchor="middle" fill="#444">${T('Code')} ${a.id}</text>`);
  if (a._ver) o.push(`<rect x="146" y="10" width="15" height="15" rx="1.5" fill="none" stroke="#000" stroke-width=".5"/><text x="153.5" y="21.6" font-size="11" font-weight="700" text-anchor="middle">${a._ver}</text><text x="153.5" y="28.5" font-size="2.6" text-anchor="middle" fill="#444">${T('Version')}</text>`);
  o.push(`<text x="20" y="40.5" font-size="3.6" font-weight="700">${T('Student ID')}</text>`);
  for (let c = 0; c < 6; c++) { const x = ID.x + c * ID.dx; o.push(`<rect x="${x - 2.7}" y="43" width="5.4" height="6.5" fill="none" stroke="#000" stroke-width=".3"/>`);
    for (let d = 0; d < 10; d++) { const [cx, cy] = idb(c, d); o.push(`<circle cx="${cx}" cy="${cy}" r="${ID.r}" fill="none" stroke="#555" stroke-width=".25"/><text x="${cx}" y="${cy + .9}" font-size="2.5" text-anchor="middle" fill="#9a9a9a">${d}</text>`); } }
  // instructions box
  o.push(`<rect x="72" y="40" width="128" height="64" rx="1.5" fill="none" stroke="#bbb" stroke-width=".3"/>`);
  let y = 46; const line = (t, sz, bold, fill) => { o.push(`<text x="76" y="${y}" font-size="${sz}"${bold ? ' font-weight="700"' : ''}${fill ? ` fill="${fill}"` : ''}>${esc(t)}</text>`); y += sz * 1.45; };
  const instr = wrap(a.instructions, 82).slice(0, 4);
  if (instr.length) { line(T('Instructions'), 3.2, true); instr.forEach(t => line(t, 2.9)); y += 1; }
  const secs = sectionRanges(a);
  if (secs.length) { line(T('Sections'), 3.2, true); const txt = secs.map(s => `${s.name} (${s.from}${s.to > s.from ? '–' + s.to : ''})`).join('   ·   '); wrap(txt, 82).slice(0, 3).forEach(t => line(t, 2.9)); y += 1; }
  const rules = ['Fill each bubble completely with a dark pencil or pen. Erase changes cleanly.', 'Write your 6-digit ID in the boxes and fill one bubble under each digit.'];
  if (a.items.some(it => it.t === 'S')) rules.push('Items marked * : fill ALL answers that apply.');
  if (a.items.some(it => it.t === 'P')) rules.push('Items marked # are scored by your teacher: leave them empty.');
  line(T('Marking'), 3.2, true); rules.forEach(t => line(T(t), 2.8));
  const ey = Math.min(101, y + 1.5);
  o.push(`<text x="76" y="${ey + 1}" font-size="2.8" font-weight="700">${T('Right')}</text><circle cx="89" cy="${ey}" r="2" fill="#111"/><text x="98" y="${ey + 1}" font-size="2.8" font-weight="700">${T('Wrong')}</text>`);
  [[115, '<path d="M-1.2 0l.9 1 1.6-2" stroke="#111" stroke-width=".5" fill="none"/>'], [121, '<path d="M-1 -1l2 2M1 -1l-2 2" stroke="#111" stroke-width=".5"/>'], [127, '<circle r=".7" fill="#111"/>'], [133, '<path d="M0 -2a2 2 0 0 0 0 4z" fill="#111"/>']]
    .forEach(([x, g]) => o.push(`<g transform="translate(${x} ${ey})"><circle r="2" fill="none" stroke="#555" stroke-width=".25"/>${g}</g>`));
  // items
  a.items.forEach((it, i) => { const p = itemPos(Lo, i); const mark = it.t === 'S' ? '*' : it.t === 'P' ? '#' : '';
    o.push(`<text x="${p.x0 + Lo.bx - 2.9}" y="${p.y + Lo.num * .35}" font-size="${Lo.num}" font-weight="700" text-anchor="end">${i + 1}${mark}</text>`);
    if (it.t === 'P' && a.saMode === 'screen') { const [cx] = bub(Lo, i, 0); o.push(`<text x="${cx - Lo.r}" y="${p.y + Lo.lab * .36}" font-size="${Lo.lab}" fill="#777">${T('teacher scored')} (${it.n - 1} pts)</text>`); return; }
    labs(it).forEach((lab, k) => { const [cx, cy] = bub(Lo, i, k); const on = opts.key && it.t !== 'P' && (it.key || []).includes(k);
      o.push(`<circle cx="${cx}" cy="${cy}" r="${Lo.r}" fill="${on ? '#1a1a1a' : 'none'}" stroke="#555" stroke-width=".25"/><text x="${cx}" y="${cy + Lo.lab * .36}" font-size="${Lo.lab}" text-anchor="middle" fill="${on ? '#fff' : '#9a9a9a'}">${lab}</text>`); });
    if (it.t === 'P') { const [cx] = bub(Lo, i, it.n - 1); o.push(`<text x="${cx + Lo.r + .8}" y="${p.y + Lo.lab * .36}" font-size="${Lo.lab * .9}" fill="#777">pts</text>`); } });
  o.push(`<text x="${PW / 2}" y="269" font-size="2.6" text-anchor="middle" fill="#777">${a.items.length} ${T('questions')} · ${T('Do not fold or write near the corner squares')}</text></svg>`);
  return o.join('');
}
// y positions (mm) of every row that gets timing dots: the 10 ID rows and each used answer row
function trackRows(a) { const Lo = L(a), rows = new Set(); for (let d = 0; d < 10; d++) rows.add(+(ID.y + d * ID.dy).toFixed(2)); const used = Math.min(Lo.rows, a.items.length); for (let r = 0; r < used; r++) rows.add(+(Lo.y + r * Lo.dy).toFixed(2)); return [...rows].sort((x, y) => x - y); }
const docHead = (title, extraCss = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:letter;margin:0}html,body{margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#111}.page{width:215.9mm;height:279.4mm;overflow:hidden;page-break-after:always;break-after:page;position:relative}.page:last-child{page-break-after:auto;break-after:auto}.page>svg{display:block;width:215.9mm;height:279.4mm}${extraCss}</style></head><body>`;
// ver: 'A', 'B' or 'AB' (alternate A, B, A, B… so neighbours get different versions)
function studentDoc(a, copies, ver) {
  const n = Math.max(1, copies | 0), vA = sheetSVG(versionView(a, 'A')), vB = a.vB ? sheetSVG(versionView(a, 'B')) : vA;
  const pages = Array.from({ length: n }, (_, i) => ver === 'B' ? vB : ver === 'AB' ? (i % 2 ? vB : vA) : vA);
  return docHead(a.name) + pages.map(svg => `<div class="page">${svg}</div>`).join('') + '</body></html>';
}
function keyLabel(it) {
  if (it.t === 'P') return `0–${it.n - 1} pts (teacher scored)`;
  const lab = labels(it); if (!(it.key || []).length) return '(no key)';
  let s = it.key.map(k => lab[k]).join(it.t === 'S' ? ', ' : '');
  const pc = Object.entries(it.pc || {}).filter(([, v]) => +v > 0); if (pc.length && it.t !== 'S') s += ` (partial: ${pc.map(([k, v]) => `${lab[k]} ${v}%`).join(', ')})`;
  if (it.t === 'S' && it.partial) s += ' (partial credit)';
  return s;
}
function instructorDoc(a) {
  const rows = a.items.map((it, i) => { const sec = (a.sections || []).find(s => s.id === it.sec);
    return `<tr><td class="n">${i + 1}</td><td>${esc(sec ? sec.name : '')}</td><td>${TYPES[it.t].short}</td><td class="k">${esc(keyLabel(it))}</td><td class="n">${itemPoints(it)}${weight(it) !== 1 ? ' × ' + weight(it) : ''}</td><td>${esc(it.note || '')}</td></tr>`; }).join('');
  const sc = score(a, a.items.map(it => it.t === 'P' ? [it.n - 1] : it.key));
  const css = `.kp{padding:14mm 14mm 12mm;box-sizing:border-box;height:auto;min-height:0;overflow:visible}h1{font-size:18pt;margin:0 0 2mm}.meta{color:#555;font-size:9.5pt;margin-bottom:5mm}table{border-collapse:collapse;width:100%;font-size:9.5pt}th{text-align:left;border-bottom:1.2pt solid #111;padding:3px 5px;font-size:8.5pt;color:#444}td{border-bottom:.5pt solid #ccc;padding:3px 5px;vertical-align:top}td.n{text-align:right;white-space:nowrap}td.k{font-weight:700;white-space:nowrap}tr{break-inside:avoid}`;
  let bPages = '';
  if (a.vB && a.vB.length === a.items.length) {
    const vb = versionView(a, 'B');
    const map = vb.items.map((it, j) => `<tr><td class="n">${j + 1}</td><td class="n">${a.vB[j] + 1}</td><td>${TYPES[it.t].short}</td><td class="k">${esc(keyLabel(it))}</td></tr>`).join('');
    bPages = `<div class="page">${sheetSVG(vb, { key: true })}</div><div class="page kp"><h1>${esc(a.name)}: version B</h1><div class="meta">Version B has the same questions as version A in a different order. Rearrange your test document to match this order. Scores and question analysis are reported in version A numbering.</div><table><thead><tr><th>B #</th><th>Same as A #</th><th>Type</th><th>Answer</th></tr></thead><tbody>${map}</tbody></table></div>`;
  }
  const va = versionView(a, 'A');
  return docHead(a.name + ' answer key', css) + `<div class="page">${sheetSVG(va, { key: true })}</div><div class="page kp"><h1>${esc(a.name)}: answer key${a.vB ? ' (version A)' : ''}</h1><div class="meta">Code ${a.id} · ${a.items.length} questions · ${sc.p} points possible · Instructor copy, do not distribute</div>${a.instructions ? `<p style="font-size:10pt;margin:0 0 4mm"><b>Instructions given to students:</b> ${esc(a.instructions)}</p>` : ''}<table><thead><tr><th>#</th><th>Section</th><th>Type</th><th>Answer</th><th>Points</th><th>Explanation / grading notes</th></tr></thead><tbody>${rows}</tbody></table></div>${bPages}</body></html>`;
}
// Result slips to hand back: three per page, student ID only, numbered in the student's own version.
function slipsDoc(a, rows, opts = {}) {
  const css = `.sp{padding:9mm 12mm;box-sizing:border-box}.slip{height:85mm;box-sizing:border-box;border-bottom:.6pt dashed #888;padding:5mm 2mm 4mm;overflow:hidden;font-size:10pt;line-height:1.35}.slip:last-child{border-bottom:0}.top{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.2pt solid #111;padding-bottom:2mm;margin-bottom:2.5mm}.top b{font-size:13pt}.big{font-size:20pt;font-weight:700}.miss{margin-top:2mm}.miss span{display:inline-block;margin:0 4mm 1.2mm 0;white-space:nowrap}.sec{color:#444;font-size:9pt;margin-top:1.5mm}.ok{color:#1f7a4a;font-weight:700}`;
  const secName = id => { const s = (a.sections || []).find(x => x.id === id); return s ? s.name : ''; };
  const slips = rows.map(([id, r]) => {
    const view = versionView(a, r.ver === 'B' ? 'B' : 'A'), order = view._order, resp = r.resp || [];
    const missed = []; view.items.forEach((it, j) => { const bi = order ? order[j] : j, rr = resp[bi]; const c = credit(it, rr); if (c === null || c >= 1) return; const lab = labels(it);
      if (it.t === 'P') { missed.push(`<span><b>${j + 1}</b> ${rr == null ? 'not graded yet' : rr[0] + '/' + (it.n - 1) + ' pts'}</span>`); return; }
      const yours = rr && rr.length ? rr.map(k => lab[k]).join('') : 'blank';
      missed.push(`<span><b>${j + 1}</b> you: ${esc(yours)}${opts.answers ? ` · answer: ${esc(it.key.map(k => lab[k]).join(''))}` : ''}${c > 0 ? ` (${Math.round(c * 100)}%)` : ''}</span>`); });
    const secs = Object.entries(r.sec || {}).filter(([k]) => k && secName(k)).map(([k, b]) => `${esc(secName(k))} ${b.s}/${b.p}`).join(' · ');
    return `<div class="slip"><div class="top"><b>${esc(a.name)}</b><span>Student ID <b>${esc(id)}</b>${r.ver ? ' · Version ' + esc(r.ver) : ''}</span></div>
      <div><span class="big">${r.s} / ${r.p}</span> &nbsp; ${r.p ? Math.round(100 * r.s / r.p) : 0}%</div>${secs ? `<div class="sec">${secs}</div>` : ''}
      <div class="miss">${missed.length ? `<b>Questions to look at again:</b><br>${missed.join('')}` : '<span class="ok">Every question correct.</span>'}</div></div>`; });
  const pages = []; for (let i = 0; i < slips.length; i += 3) pages.push(`<div class="page sp">${slips.slice(i, i + 3).join('')}</div>`);
  return docHead(a.name + ' result slips', css) + pages.join('') + '</body></html>';
}
window.SS = Object.assign(window.SS || {}, { esc, PW, PH, MK, MSZ, QR, ID, LAYOUTS, TYPES, layoutKey, L, itemPos, bub, idb, maxChoices, labels, itemPoints, weight, credit, score, sheetSVG, studentDoc, instructorDoc, keyLabel, versionView, toBase, shuffleOrder, slipsDoc, TRK, trackRows });
})();
