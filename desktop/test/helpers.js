// End-to-end tests for the desktop app. Run: xvfb-run -a node test/e2e.js
const { _electron: electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
module.exports = {};
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m); } else { fail++; console.log('  FAIL', m); } };
async function launch(data, extra = []) {
  const app = await electron.launch({ args: ['.', '--no-sandbox', ...extra], cwd: ROOT, env: { ...process.env, SHEET_SCANNER_DATA: data }, executablePath: require('electron') });
  const w = require('./poll')(await app.firstWindow()); w.errs = []; w.net = [];
  w.on('pageerror', e => w.errs.push(e.message)); w.on('console', m => { if (m.type() === 'error') w.errs.push(m.text()); });
  w.on('request', r => { if (!/^(file|data|blob|devtools):/.test(r.url())) w.net.push(r.url()); });
  await w.waitForFunction(() => window.__T && window.__T.S, null, { timeout: 20000 }); await w.waitForTimeout(800); await w.evaluate(() => { __T.endTour(); __T.show('edit'); }); return { app, w };
}
const cur = w => w.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments.find(a => a.id === __T.S.cur))));
async function sheetFile(w, a, resp, id, name, opts = {}) {
  const pdf = path.join(OUT, name + '-blank.pdf');
  const bytes = await w.evaluate(async ({ a, v }) => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 1, v))), { a, v: opts.ver || 'A' });
  fs.writeFileSync(pdf, Buffer.from(bytes));
  execFileSync('pdftoppm', ['-r', '150', '-png', '-singlefile', pdf, path.join(OUT, name + '-blank')]);
  const fills = await w.evaluate(({ a, resp, id, v }) => { const SS = __T.SS, Lo = SS.L(a), f = []; a = SS.versionView(a, v);
    String(id).split('').forEach((d, c) => { const [x, y] = SS.idb(c, +d); f.push([x, y, 60, 1.95]); });
    resp.forEach((r, i) => (r || []).forEach(k => { const [x, y] = SS.bub(Lo, i, k); f.push([x, y, 60, Lo.r * .93]); })); return f; }, { a, resp, id, v: opts.ver || 'A' });
  (opts.extra || []).forEach(x => fills.push(x));
  const spec = path.join(OUT, name + '.json'); fs.writeFileSync(spec, JSON.stringify({ fills, rot: opts.rot || 0, camera: !!opts.camera }));
  const out = path.join(OUT, name + (opts.ext || '.pdf'));
  execFileSync('python3', [path.join(__dirname, 'fill.py'), path.join(OUT, name + '-blank.png'), out, spec]);
  return out;
}
async function upload(w, file) {
  const before = await w.evaluate(() => __T.LOG.length);
  await w.click('nav button[data-v=scan]'); await w.setInputFiles('#files', file);
  await w.waitForFunction(n => __T.LOG.length > n && !/Reading/.test(document.querySelector('#status').textContent), before, { timeout: 60000 });
  return w.evaluate(() => { const s = __T.LOG[0]; return { id: s.id, done: !!s.done, score: s.score, issues: (s.issues || []).map(i => ({ kind: i.kind, i: i.i, msg: i.msg })) }; });
}


module.exports = { launch, cur, sheetFile, upload, ok, OUT, ROOT, summary: () => ({ pass, fail }) };
