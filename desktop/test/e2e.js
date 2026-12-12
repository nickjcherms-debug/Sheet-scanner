// End-to-end tests for the desktop app. Run: xvfb-run -a node test/e2e.js
const { _electron: electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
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
  const bytes = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 1))), a);
  fs.writeFileSync(pdf, Buffer.from(bytes));
  execFileSync('pdftoppm', ['-r', '150', '-png', '-singlefile', pdf, path.join(OUT, name + '-blank')]);
  const fills = await w.evaluate(({ a, resp, id }) => { const SS = __T.SS, Lo = SS.L(a), f = [];
    String(id).split('').forEach((d, c) => { const [x, y] = SS.idb(c, +d); f.push([x, y, 60, 1.95]); });
    resp.forEach((r, i) => (r || []).forEach(k => { const [x, y] = SS.bub(Lo, i, k); f.push([x, y, 60, Lo.r * .93]); })); return f; }, { a, resp, id });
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

(async () => {
  const D1 = fs.mkdtempSync(path.join(os.tmpdir(), 'ss1-'));
  console.log('1. First launch, offline, sample assessment');
  let { app, w } = await launch(D1);
  await w.waitForTimeout(1500);
  const a0 = await cur(w); ok(a0.items.length === 20 && a0.sections.length === 3, 'sample assessment with 3 sections loads');
  ok(w.net.length === 0, 'no network requests (offline): ' + w.net.join(','));

  console.log('2. Standard sheet: print to PDF, fill, scan back');
  const resp0 = a0.items.map(it => it.t === 'P' ? [3] : it.key.slice()); resp0[2] = [1]; resp0[0] = [2]; // q3 wrong, q1 partial 50%
  const exp0 = await w.evaluate(({ a, r }) => __T.SS.score(a, r), { a: a0, r: resp0 });
  const f0 = await sheetFile(w, a0, resp0, '482913', 'std');
  const r0 = await upload(w, f0);
  ok(r0.done && r0.id === '482913', `standard sheet scored without review (issues: ${JSON.stringify(r0.issues)})`);
  ok(r0.score && r0.score.s === exp0.s && r0.score.p === exp0.p, `score ${r0.score && r0.score.s}/${r0.score && r0.score.p} = expected ${exp0.s}/${exp0.p} (incl. partial credit and teacher points)`);

  console.log('3. Build a 100-question assessment through the editor');
  await w.click('nav button[data-v=edit]'); await w.click('#a-new');
  await w.fill('#e-name', 'Semester Final 100'); await w.fill('#e-instr', 'Choose the best answer. Items marked * have more than one answer.');
  await w.click('#e-secadd'); await w.click('#e-secadd');
  await w.fill('#e-count', '100'); await w.click('#e-setcount'); await w.waitForTimeout(300);
  let a1 = await cur(w); ok(a1.items.length === 100, '100 questions created');
  ok(await w.isVisible('text=Dense (51 to 100) layout'), 'dense layout chosen automatically');
  const setType = async (i, t) => { await w.selectOption(`#qrows tr[data-i="${i}"]:not(.det) select.t`, t); };
  for (const [i, t] of [[20, 'T'], [21, 'T'], [49, 'S'], [50, 'S'], [97, 'P'], [98, 'J'], [99, 'J']]) await setType(i, t);
  await w.selectOption('#qrows tr[data-i="98"]:not(.det) select.n', '6');
  await w.selectOption('#qrows tr[data-i="60"]:not(.det) select.sec', { index: 2 });
  a1 = await cur(w);
  const toks = a1.items.filter(it => it.t !== 'P').map((it, j) => it.t === 'T' ? 'TF'[j % 2] : it.t === 'S' ? 'AC' : 'ABCD'[j % 4]);
  await w.fill('#e-key', toks.join(' ')); await w.click('#e-keygo'); await w.waitForTimeout(300);
  a1 = await cur(w);
  ok(a1.items.filter(it => it.t !== 'P' && !it.key.length).length === 0, 'answer key filled for all 99 keyed questions');
  // reorder, duplicate, delete, undo
  const id0 = a1.items[0].id; await w.click('#qrows tr[data-i="0"]:not(.det) [data-act=down]'); a1 = await cur(w); ok(a1.items[1].id === id0, 'move down reorders');
  await w.click('#a-undo'); a1 = await cur(w); ok(a1.items[0].id === id0, 'undo restores order');
  await w.click('#qrows tr[data-i="5"]:not(.det) [data-act=del]'); a1 = await cur(w); ok(a1.items.length === 99, 'delete removes a question');
  await w.click('#qrows tr[data-i="5"]:not(.det) [data-act=dup]'); a1 = await cur(w); ok(a1.items.length === 100, 'duplicate adds it back');
  // notes + partial credit
  await w.click('#qrows tr[data-i="1"]:not(.det) [data-act=det]'); await w.fill('#qrows tr.det[data-i="1"] textarea.note', 'Common error: confuses B with C.');
  const pcIn = await w.$('#qrows tr.det[data-i="1"] input.pcv'); await pcIn.fill('25'); await w.waitForTimeout(500);
  a1 = await cur(w); console.log('   dbg',JSON.stringify(a1.items[1])); ok(a1.items[1].note.startsWith('Common error') && Object.values(a1.items[1].pc)[0] === 25, 'grading note and partial credit saved');
  ok(a1.items[98].n === 6, 'matching question limited to 6 choices on dense layout');

  console.log('4. PDFs: student and instructor versions');
  const keyPdf = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.instructorDoc(a))), a1);
  fs.writeFileSync(path.join(OUT, 'key.pdf'), Buffer.from(keyPdf));
  const info = execFileSync('pdfinfo', [path.join(OUT, 'key.pdf')]).toString(); const pages = +/Pages:\s+(\d+)/.exec(info)[1];
  ok(pages >= 3, `instructor key PDF has ${pages} pages (filled key sheet + answer table)`);
  const keyText = execFileSync('pdftotext', [path.join(OUT, 'key.pdf'), '-']).toString();
  ok(/Common error: confuses B with C/.test(keyText) && /INSTRUCTOR/.test(keyText), 'instructor PDF contains notes and the key marking');
  const stuBytes = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 3))), a1);
  fs.writeFileSync(path.join(OUT, 'student3.pdf'), Buffer.from(stuBytes));
  const stuText = execFileSync('pdftotext', [path.join(OUT, 'student3.pdf'), '-']).toString(); const stuPages = +/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [path.join(OUT, 'student3.pdf')]).toString())[1];
  ok(stuPages === 3 && /letter/i.test(execFileSync('pdfinfo', [path.join(OUT, 'student3.pdf')]).toString()), '3 copies = 3 Letter pages');
  ok(!/Common error|INSTRUCTOR/.test(stuText), 'student PDF has no key, notes or instructor text');

  console.log('5. Scan a filled 100-question sheet (rotated, noisy)');
  const resp1 = a1.items.map(it => it.t === 'P' ? [2] : it.key.slice()); resp1[10] = [(a1.items[10].key[0] + 1) % 4]; resp1[49] = [0]; resp1[70] = [];
  const exp1 = await w.evaluate(({ a, r }) => __T.SS.score(a, r), { a: a1, r: resp1 });
  const f1 = await sheetFile(w, a1, resp1, '700145', 'dense', { rot: 181.5, ext: '.png' });
  const r1 = await upload(w, f1);
  ok(r1.id === '700145', 'dense sheet ID read');
  ok(r1.issues.length === 1 && r1.issues[0].i === 70, `only the blank question 71 goes to review (got ${JSON.stringify(r1.issues)})`);
  await w.click('nav button[data-v=review]'); await w.click('.card [data-act=blank]'); await w.waitForTimeout(300);
  const res1 = await w.evaluate(id => __T.S.results[__T.S.cur][id], '700145');
  ok(res1 && res1.s === exp1.s && res1.p === exp1.p, `dense score ${res1 && res1.s}/${res1 && res1.p} = expected ${exp1.s}/${exp1.p}`);
  ok(res1 && res1.resp && res1.resp.length === 100, 'bubbled answers stored for regrading');

  console.log('6. Locking, key change and regrade');
  await w.click('nav button[data-v=edit]'); ok(await w.isVisible('.lock'), 'question layout locked after a sheet is scanned');
  const k11 = a1.items[10].key[0], newK = resp1[10][0];
  await w.click(`#qrows tr[data-i="10"]:not(.det) .ch[data-k="${newK}"]`); await w.waitForTimeout(200);
  ok(await w.isVisible('#e-regrade'), 'regrade offered after the key changes');
  await w.click('#e-regrade'); await w.waitForTimeout(500);
  const res1b = await w.evaluate(id => __T.S.results[__T.S.cur][id], '700145');
  ok(res1b.s === r0Round(exp1.s + 1), `regrade adds the point back: ${res1b.s}`);
  function r0Round(v) { return Math.round(v * 100) / 100; }

  console.log('7. Roster check and missing list');
  await w.click('nav button[data-v=settings]'); await w.click('#s-ronew'); await w.fill('.roids', '700145\n111111\n222222'); await w.waitForTimeout(400);
  const f2 = await sheetFile(w, a1, resp1.map((r, i) => i === 70 ? [0] : r), '555555', 'dense2', { ext: '.png' });
  const r2 = await upload(w, f2); ok(r2.issues.some(i => i.kind === 'roster'), 'ID not on roster is sent to review');
  await w.click('nav button[data-v=results]'); await w.selectOption('#r-roster', { index: 1 }); await w.waitForTimeout(200);
  ok((await w.locator('text=Not scanned yet').count()) === 2, 'results list the 2 roster IDs not scanned yet');
  ok(await w.isVisible('text=Question analysis'), 'question analysis shown');
  await w.click('nav button[data-v=review]'); await w.click('.card [data-act=discard]');
  const errs1 = w.errs.slice(); await w.screenshot({ path: path.join(OUT, 'results.png') });
  await app.close();

  console.log('8. Restart: assessments, keys, notes, scores persist');
  ({ app, w } = await launch(D1));
  const st = await w.evaluate(() => JSON.parse(JSON.stringify(__T.S)));
  const a1r = st.assessments.find(x => x.name === 'Semester Final 100');
  ok(a1r && a1r.items.length === 100 && a1r.items[1].note.startsWith('Common error') && a1r.items[10].key[0] === newK, 'answer key, notes and structure persisted');
  ok(st.results[a1r.id] && st.results[a1r.id]['700145'].s === res1b.s, 'scores persisted');
  ok(st.rosters.length === 1 && st.rosters[0].ids.length === 3, 'roster persisted');

  console.log('9. Backup and restore');
  await w.click('nav button[data-v=settings]'); await w.click('#s-bk'); await w.waitForTimeout(800);
  const nb = await w.locator('[data-restore]').count(); ok(nb >= 1, `backup listed (${nb})`);
  await w.evaluate(() => { const S = __T.S; const id = S.assessments.find(a => a.name === 'Semester Final 100').id; S.assessments = S.assessments.filter(a => a.id !== id); delete S.results[id]; });
  await w.evaluate(() => window.api.save(__T.S));
  await w.click('nav button[data-v=edit]'); await w.click('nav button[data-v=settings]'); await w.waitForTimeout(500);
  const manualBk = await w.$$eval('[data-restore]', bs => bs.map(b => b.dataset.restore).find(n => /manual/.test(n)));
  await w.click(`[data-restore="${manualBk}"]`); await w.click('[data-restoreyes]'); await w.waitForTimeout(800);
  ok(await w.evaluate(() => __T.S.assessments.some(a => a.name === 'Semester Final 100')), 'restored backup brings back the deleted assessment');
  await app.close();

  console.log('10. Recovery from a damaged data file');
  const prevIds = JSON.parse(fs.readFileSync(path.join(D1, 'data.prev.json'), 'utf8')).assessments.map(a => a.id).sort().join();
  fs.writeFileSync(path.join(D1, 'data.json'), '{"assessments": [ this is broken');
  ({ app, w } = await launch(D1));
  ok(await w.evaluate(() => __T.S.assessments.map(a => a.id).sort().join()) === prevIds, 'damaged data file: app starts and loads the previous save');
  ok(/damaged/.test(await w.textContent('#toast')), 'user is told the data was recovered');
  fs.rmSync(path.join(D1, 'data.prev.json')); fs.writeFileSync(path.join(D1, 'data.json'), 'garbage');
  await app.close(); ({ app, w } = await launch(D1));
  const newest = fs.readdirSync(path.join(D1, 'backups')).filter(f => f.startsWith('backup_')).sort().pop();
  const bkIds = JSON.parse(fs.readFileSync(path.join(D1, 'backups', newest), 'utf8')).assessments.map(a => a.id).sort().join();
  ok(await w.evaluate(() => __T.S.assessments.map(a => a.id).sort().join()) === bkIds, 'with both files damaged, the newest backup (' + newest + ') is used');
  await app.close();

  console.log('11. Sync between two computers through a shared folder');
  const SH = fs.mkdtempSync(path.join(os.tmpdir(), 'share-')), DA = fs.mkdtempSync(path.join(os.tmpdir(), 'ssA-')), DB = fs.mkdtempSync(path.join(os.tmpdir(), 'ssB-'));
  for (const d of [DA, DB]) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ syncFolder: SH }));
  ({ app, w } = await launch(DA)); await w.click('#a-new'); await w.fill('#e-name', 'Synced Quiz'); await w.waitForTimeout(800); await app.close();
  ({ app, w } = await launch(DB));
  ok(await w.evaluate(() => __T.S.assessments.some(a => a.name === 'Synced Quiz')), 'assessment made on computer A appears on computer B');
  await app.close();

  console.log('12. Document camera (simulated USB camera feed)');
  const camImg = await (async () => { const { app: a2, w: w2 } = await launch(DA); await w2.evaluate(() => __T.S); const aa = await cur(w2); const r = aa.items.map(it => it.t === 'P' ? [1] : (it.key.length ? it.key.slice() : [0]));
    const f = await sheetFile(w2, aa, r, '314159', 'cam', { camera: true, ext: '.png' }); await a2.close(); return f; })();
  const y4m = path.join(OUT, 'cam.y4m'); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', camImg, '-t', '4', '-pix_fmt', 'yuv420p', y4m]);
  ({ app, w } = await launch(DA, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + y4m]));
  await w.waitForTimeout(2500);
  const chipTxt = await w.textContent('#devchip'); ok(/Camera ready|low resolution/.test(chipTxt), 'camera detected at startup: ' + chipTxt.trim());
  await w.click('nav button[data-v=settings]'); ok((await w.locator('.devlist li').count()) >= 1, 'camera listed in Settings');
  await w.click('nav button[data-v=scan]'); await w.click('#cam-toggle'); await w.waitForTimeout(6000);
  const camRes = await w.evaluate(() => __T.LOG.map(s => ({ id: s.id, done: !!s.done, n: (s.issues || []).length })));
  ok(camRes.length === 1 && camRes[0].id === '314159', `camera auto-scan read the sheet once: ${JSON.stringify(camRes)}`);
  await w.screenshot({ path: path.join(OUT, 'camera.png') });
  await app.close();

  console.log('\nConsole errors during run:', errs1);
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
