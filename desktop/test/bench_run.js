// Run the reader over a benchmark set and report accuracy. Usage: xvfb-run -a node test/bench_run.js [set] [label]
const { launch } = require('./helpers'); const fs = require('fs'), os = require('os'), path = require('path');
const SET = path.join(__dirname, 'bench', process.argv[2] || 'set'), LABEL = process.argv[3] || 'run';
(async () => {
  const truth = JSON.parse(fs.readFileSync(path.join(SET, 'truth.json'))); const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'bench', 'assessment.json')));
  const { app, w } = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'br-'))); if (process.env.NOTRACK) await w.evaluate(() => { window.__NOTRACK_FLAG = true; });
  const rows = [];
  for (const t of truth) {
    const b64 = fs.readFileSync(path.join(SET, t.file)).toString('base64');
    const r = await w.evaluate(async ({ b64, a, file }) => {
      const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode();
      const cam = /cam|motion/.test(file), s = cam ? 1 : Math.min(1, 2600 / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
      const img = x.getImageData(0, 0, c.width, c.height); const t0 = performance.now();
      window.__NOTRACK = !!window.__NOTRACK_FLAG; const res = window.__BENCH ? window.__BENCH(img, a) : (() => { const loc = __T.SS.locate(img); if (!loc.ok) return { ok: false, err: loc.error };
        const sc = __T.SS.scoreBubbles(loc, a), d = __T.SS.decide(sc, a, 0); return { ok: true, id: d.id, resp: d.resp, issues: d.issues.map(x => ({ i: x.i, is: x.is })) }; })();
      res.ms = Math.round(performance.now() - t0); return res; }, { b64, a, file: t.file });
    let silent = 0, flagged = 0, right = 0, silentApp = 0, idState;
    if (r.ok) {
      t.ans.forEach((k, i) => { const v = r.resp[i]; const iss = (r.issues || []).find(x => x.i === i); if (v == null && iss && iss.is === 'blank' && k != null) silentApp++; if (v == null) { flagged++; return; } const same = k == null ? v.length === 0 : (v.length === 1 && v[0] === k); same ? right++ : silent++; });
      idState = r.id == null ? 'flagged' : r.id === t.id ? 'ok' : 'WRONG';
    }
    rows.push({ ...t, ok: r.ok, err: r.err, silent, silentApp, flagged, right, idState, ms: r.ms });
  }
  await app.close();
  const agg = (list) => { const n = list.length, loc = list.filter(r => r.ok); const items = loc.length * 40;
    return { sheets: n, located: loc.length, silentErr: loc.reduce((s, r) => s + r.silent, 0), silentNoBlankReview: loc.reduce((s, r) => s + r.silentApp, 0), flaggedPerSheet: +(loc.reduce((s, r) => s + r.flagged, 0) / Math.max(1, loc.length)).toFixed(2),
      autoRightPct: +(100 * loc.reduce((s, r) => s + r.right, 0) / Math.max(1, items)).toFixed(1), cleanSheets: loc.filter(r => !r.flagged && r.idState === 'ok').length, idOk: loc.filter(r => r.idState === 'ok').length, idWrong: loc.filter(r => r.idState === 'WRONG').length, msAvg: Math.round(loc.reduce((s, r) => s + r.ms, 0) / Math.max(1, loc.length)) }; };
  const out = { label: LABEL, all: agg(rows), byMode: {}, byInk: {} };
  for (const m of [...new Set(rows.map(r => r.mode))]) out.byMode[m] = agg(rows.filter(r => r.mode === m));
  for (const k of [...new Set(rows.map(r => r.ink))]) out.byInk[k] = agg(rows.filter(r => r.ink === k));
  fs.writeFileSync(path.join(SET, `result-${LABEL}.json`), JSON.stringify({ out, rows }, null, 1));
  const fmt = (k, v) => `${k.padEnd(13)} sheets ${String(v.sheets).padStart(3)}  located ${String(v.located).padStart(3)}  clean ${String(v.cleanSheets).padStart(3)}  auto-right ${String(v.autoRightPct).padStart(5)}%  flagged/sheet ${String(v.flaggedPerSheet).padStart(5)}  SILENT ERR ${String(v.silentErr).padStart(3)} (+${v.silentNoBlankReview} if blanks not reviewed)  ID ok ${v.idOk} wrong ${v.idWrong}  ${v.msAvg}ms`;
  console.log(`== ${LABEL}`); console.log(fmt('ALL', out.all)); for (const [k, v] of Object.entries(out.byMode)) console.log(fmt(k, v)); for (const [k, v] of Object.entries(out.byInk)) console.log(fmt(k, v));
})().catch(e => { console.error(e); process.exit(1); });
