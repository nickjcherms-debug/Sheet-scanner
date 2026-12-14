/* Results analysis: question quality, reliability, standards mastery, score bands, trends, combined common-exam rows.
   Pure functions over an assessment and its result rows ([id, r] with r.resp in version-A order). */
(function () {
'use strict';
const SS = window.SS;
const mean = v => v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
const vari = v => { const m = mean(v); return v.length > 1 ? v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1) : 0; };
function corr(x, y) { const mx = mean(x), my = mean(y); let sxy = 0, sx = 0, sy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; } return sx && sy ? sxy / Math.sqrt(sx * sy) : null; }
const pct = r => r.p ? 100 * r.s / r.p : 0;
const MIN_N = 10;   // fewer students than this and discrimination/reliability are noise, so they aren't shown

// Per question: share of credit (p), discrimination (correlation of the question with the rest of the test),
// how many picked each choice, and plain-language flags. Plus Cronbach's alpha (equals KR-20 for right/wrong items).
function quality(a, rows) {
  rows = rows.filter(([, r]) => r.resp);
  const pts = a.items.map(it => SS.itemPoints(it) * SS.weight(it));
  const cr = rows.map(([, r]) => a.items.map((it, i) => it.t === 'P' && r.resp[i] == null ? null : SS.credit(it, r.resp[i])));
  const tot = cr.map(c => c.reduce((s, f, i) => s + (f == null ? 0 : f * pts[i]), 0));
  const items = a.items.map((it, i) => {
    const idx = cr.map((c, j) => c[i] == null ? -1 : j).filter(j => j >= 0), f = idx.map(j => cr[j][i]);
    const out = { i, n: idx.length, p: idx.length ? mean(f) : null, disc: null, choices: [], blank: 0, flags: [] };
    if (it.t !== 'P' && (it.key || []).length) {
      const lab = SS.labels(it); out.choices = lab.map((L, k) => ({ label: L, count: 0, key: it.key.includes(k) }));
      idx.forEach(j => { const r = rows[j][1].resp[i] || []; if (!r.length) out.blank++; r.forEach(k => { const c = out.choices[k]; if (c) { c.count++; c.rest = (c.rest || 0) + tot[j] - (cr[j][i] || 0) * pts[i]; } }); });
      out.choices.forEach(c => { c.rest = c.count ? c.rest / c.count : null; });
    }
    if (idx.length >= MIN_N) out.disc = corr(f, idx.map(j => tot[j] - (cr[j][i] || 0) * pts[i]));
    if (out.p != null) {
      // a miskey shows up as a wrong choice picked by students who do better on the rest of the test than those picking the key
      const keyRest = Math.max(-1, ...out.choices.filter(c => c.key && c.count).map(c => c.rest)), top = out.choices.filter(c => !c.key && c.count >= 3 && c.rest > keyRest).sort((x, y) => y.rest - x.rest)[0];
      if (top && out.disc != null && out.disc < 0) out.flags.push('Check the key: stronger students chose ' + top.label);
      else if (out.disc != null && out.disc < 0) out.flags.push('Strong students missed it more often');
      else if (out.disc != null && out.disc < .15 && out.p < .95) out.flags.push('Doesn\'t separate strong and weak');
      if (out.p >= .95 && idx.length >= MIN_N) out.flags.push('Very easy');
      if (out.p < .3 && idx.length >= MIN_N) out.flags.push('Very hard');
    }
    return out; });
  const use = a.items.map((it, i) => i).filter(i => pts[i] > 0 && cr.length && cr.every(c => c[i] != null));
  let alpha = null; if (rows.length >= MIN_N && use.length > 1) { const tv = vari(cr.map(c => use.reduce((s, i) => s + c[i] * pts[i], 0))); if (tv > 0) alpha = use.length / (use.length - 1) * (1 - use.reduce((s, i) => s + vari(cr.map(c => c[i] * pts[i])), 0) / tv); }
  return { items, alpha, n: rows.length };
}
const alphaWord = x => x == null ? '' : x >= .8 ? 'good' : x >= .7 ? 'acceptable for a classroom test' : x >= .5 ? 'low: scores are noisy' : 'very low: check the key and questions';

// Standards: credit earned on the questions tagged with each standard, for the class and for each student.
function stdTags(a) { const m = new Map(); a.items.forEach((it, i) => { const s = (it.std || '').trim(); if (s) { if (!m.has(s)) m.set(s, []); m.get(s).push(i); } }); return m; }
function mastery(a, rows, thr) {
  const out = []; rows = rows.filter(([, r]) => r.resp);
  for (const [std, idx] of stdTags(a)) { let S = 0, P = 0; const per = [];
    rows.forEach(([id, r]) => { let s = 0, p = 0; idx.forEach(i => { const it = a.items[i], f = it.t === 'P' && r.resp[i] == null ? null : SS.credit(it, r.resp[i]); if (f == null) return; const w = SS.itemPoints(it) * SS.weight(it); s += f * w; p += w; }); if (p) { per.push([id, 100 * s / p]); S += s; P += p; } });
    out.push({ std, items: idx, pct: P ? 100 * S / P : null, per, below: per.filter(([, v]) => v < thr).map(([id]) => id).sort() }); }
  return out.sort((x, y) => x.std.localeCompare(y.std, undefined, { numeric: true }));
}

// Score bands: cuts are [{ n: name, m: minimum percent }]; every percent lands in the highest band it reaches.
const DEFAULT_BANDS = [{ n: 'Exceeds', m: 85 }, { n: 'Meets', m: 70 }, { n: 'Nearly met', m: 50 }, { n: 'Not met', m: 0 }];
function bandOf(v, cuts) { const c = [...cuts].sort((x, y) => y.m - x.m); return (c.find(b => v >= b.m) || c[c.length - 1]).n; }
function bands(pcts, cuts) { const c = [...cuts].sort((x, y) => y.m - x.m); return c.map(b => ({ n: b.n, m: b.m, count: pcts.filter(v => bandOf(v, c) === b.n).length })); }

// Trends: one student ID across every assessment, and each standard across assessments (optionally one class).
function idTrend(S, id) { return S.assessments.filter(a => (S.results[a.id] || {})[id]).map(a => { const r = S.results[a.id][id]; return { a, t: r.t, pct: pct(r) }; }).sort((x, y) => x.t - y.t); }
function stdTrend(S, ids) {
  const m = new Map();
  S.assessments.forEach(a => { const rows = Object.entries(S.results[a.id] || {}).filter(([id]) => !ids || ids.includes(id)); if (!rows.length) return; const t = Math.min(...rows.map(([, r]) => r.t));
    mastery(a, rows, 0).forEach(x => { if (x.pct == null) return; if (!m.has(x.std)) m.set(x.std, []); m.get(x.std).push({ a, t, pct: x.pct }); }); });
  return [...m.entries()].map(([std, pts]) => ({ std, pts: pts.sort((x, y) => x.t - y.t) })).sort((x, y) => x.std.localeCompare(y.std, undefined, { numeric: true }));
}

// Common exams: this computer's rows plus every imported results file, each row tagged with teacher and class period.
function combined(S, a, myName, rosters) {
  const per = id => { const r = (rosters || []).find(x => x.ids.includes(id)); return r ? r.name : ''; };
  const out = Object.entries(S.results[a.id] || {}).map(([id, r]) => ({ id, r, teacher: myName || 'Me', period: per(id) }));
  Object.entries((S.common || {})[a.id] || {}).forEach(([teacher, f]) => { if (teacher === myName) return; Object.entries(f.rows || {}).forEach(([id, r]) => out.push({ id, r, teacher, period: (f.periods || {})[id] || '' })); });
  return out;
}
function groupStats(list, key) { const g = new Map(); list.forEach(x => { const k = key(x); if (!g.has(k)) g.set(k, []); g.get(k).push(pct(x.r)); });
  return [...g.entries()].map(([k, v]) => { const s = [...v].sort((x, y) => x - y); return { k, n: v.length, mean: mean(v), median: s[Math.floor(s.length / 2)] }; }).sort((x, y) => x.k.localeCompare(y.k, undefined, { numeric: true })); }

window.AN = { quality, alphaWord, stdTags, mastery, DEFAULT_BANDS, bandOf, bands, idTrend, stdTrend, combined, groupStats, pct, MIN_N, _corr: corr };
})();
