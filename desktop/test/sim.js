// Simulated grading session: one teacher, 30 students, one copier PDF. Logs timings and friction.
const { _electron: electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(__dirname, 'sim'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-'));
  const app = await electron.launch({ args: ['.', '--no-sandbox'], cwd: ROOT, env: { ...process.env, SHEET_SCANNER_DATA: data }, executablePath: require('electron') });
  const w = await app.firstWindow(); await w.waitForFunction(() => window.__T && window.__T.S); await w.waitForTimeout(800); await w.evaluate(() => { __T.endTour(); __T.show('edit'); });
  const t0 = Date.now(); const log = m => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
  // Teacher builds a 25-question unit quiz: 20 MC, 3 T/F, 2 short answer
  await w.click('#a-new'); await w.fill('#e-name', 'Unit 4 Quiz: Learning'); await w.fill('#e-instr', 'Choose the best answer for each question.');
  await w.fill('#e-count', '25'); await w.click('#e-setcount');
  for (const i of [20, 21, 22]) await w.selectOption(`#qrows tr[data-i="${i}"]:not(.det) select.t`, 'T');
  for (const i of [23, 24]) await w.selectOption(`#qrows tr[data-i="${i}"]:not(.det) select.t`, 'P');
  await w.fill('#e-key', 'BDACADBCCABDDACBADCB TFT'); await w.click('#e-keygo'); await w.selectOption('#e-sa', 'screen');
  log('quiz built with key');
  await w.screenshot({ path: path.join(OUT, '1-editor.png'), fullPage: true });
  const a = await w.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments.find(x => x.id === __T.S.cur))));
  // roster of 30
  const ids = Array.from({ length: 30 }, (_, i) => String(300100 + i * 37));
  await w.evaluate(ids => { __T.S.rosters.push({ id: 'R1', name: 'Period 3', ids, updated: Date.now() }); window.api.save(__T.S); }, ids);
  // print class set of blank sheets
  const bytes = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 1))), a);
  fs.writeFileSync(path.join(OUT, 'blank.pdf'), Buffer.from(bytes)); execFileSync('pdftoppm', ['-r', '150', '-png', '-singlefile', path.join(OUT, 'blank.pdf'), path.join(OUT, 'blank')]);
  const geo = await w.evaluate(a => { const SS = __T.SS, Lo = SS.L(a); return { items: a.items.map((it, i) => Array.from({ length: it.n }, (_, k) => SS.bub(Lo, i, k))), id: Array.from({ length: 6 }, (_, c) => Array.from({ length: 10 }, (_, d) => SS.idb(c, d))), r: Lo.r }; }, a);
  // 30 students with realistic behaviour
  const pages = [], truth = {};
  ids.forEach((id, s) => {
    const fills = [], skill = .55 + rnd() * .4; const resp = [];
    let idDigits = id.split('');
    if (s === 4) idDigits[3] = null;                 // forgot one ID bubble
    if (s === 9) idDigits = '301999'.split('');      // mis-bubbled ID (not on roster)
    idDigits.forEach((d, c) => { if (d !== null) fills.push([...geo.id[c][+d], 60, 1.95]); });
    a.items.forEach((it, i) => {
      if (it.t === 'P') return resp.push([]);        // teacher-scored items left blank by students
      let k = rnd() < skill ? it.key[0] : Math.floor(rnd() * it.n);
      if (s === 12 && i === 6) { fills.push([...geo.items[i][(k + 1) % it.n], 60, geo.r * .93]); }   // double mark
      if (s === 17 && i === 3) { fills.push([...geo.items[i][k], 185, geo.r * .93]); resp.push([k]); return; } // very light pencil
      if (s === 21 && i === 10) { fills.push([...geo.items[i][(k + 1) % it.n], 222, geo.r * .93]); } // erasure residue
      if (s === 25 && i === 14) return resp.push([]);  // skipped question
      fills.push([...geo.items[i][k], 50 + Math.floor(rnd() * 30), geo.r * .93]); resp.push([k]);
    });
    truth[id] = resp;
    const spec = path.join(OUT, `s${s}.json`); fs.writeFileSync(spec, JSON.stringify({ fills, rot: (rnd() - .5) * 3 }));
    const png = path.join(OUT, `s${s}.png`); execFileSync('python3', [path.join(__dirname, 'fill.py'), path.join(OUT, 'blank.png'), png, spec]); pages.push(png);
  });
  execFileSync('python3', ['-c', `import sys;from PIL import Image;ims=[Image.open(p).convert('RGB') for p in sys.argv[2:]];ims[0].save(sys.argv[1],save_all=True,append_images=ims[1:],resolution=150)`, path.join(OUT, 'classset.pdf'), ...pages]);
  log('30 filled sheets scanned on the copier into one PDF');
  const ts = Date.now(); await w.click('nav button[data-v=scan]'); await w.setInputFiles('#files', path.join(OUT, 'classset.pdf'));
  await w.waitForFunction(() => /pages? read/.test(document.querySelector('#status').textContent), null, { timeout: 180000 });
  log(`processed 30 pages in ${((Date.now() - ts) / 1000).toFixed(1)}s; status: ${await w.textContent('#status2')}`);
  await w.screenshot({ path: path.join(OUT, '2-scan.png') });
  const q = await w.evaluate(() => __T.Q.map(s => ({ id: s.id, issues: s.issues.map(i => i.kind + (i.i != null ? ' q' + (i.i + 1) : '') + ': ' + i.msg) })));
  log('review queue: ' + JSON.stringify(q, null, 1));
  await w.click('nav button[data-v=review]'); await w.screenshot({ path: path.join(OUT, '3-review.png'), fullPage: true });
  // count clicks to clear review
  let clicks = 0;
  for (let guard = 0; guard < 120; guard++) { const iss = await w.$('.card .issue.cur') || await w.$('.card .issue'); if (!iss) break;
    const h = await iss.$eval('h4', e => e.textContent);
    if (/ID/.test(h)) { const v = await iss.$eval('.idin', e => e.value || e.placeholder); await iss.$eval('.idin', (e, v) => e.value = v.replace(/\?/g, '0'), v); if (/\?/.test(v)) { const card = await iss.evaluateHandle(e => e.closest('.card')); } await (await iss.$('[data-act=id]')).click(); clicks += 2; }
    else if (await iss.$('[data-act=ok]')) { await w.keyboard.press('Enter'); clicks++; }
    await w.waitForTimeout(80); }
  log(`review cleared with ~${clicks} clicks (plus ${await w.evaluate(() => __T.Q.length)} left)`);
  // teacher now has to enter the short-answer points for 30 students — how?
  const r = await w.evaluate(() => __T.S.results[__T.S.cur]);
  log(`scored ${Object.keys(r).length} students; short-answer points were scanned as blank -> ${Object.values(r)[0].s}/${Object.values(r)[0].p} for first student`);
  await w.click('nav button[data-v=results]'); await w.selectOption('#r-roster', 'R1'); await w.screenshot({ path: path.join(OUT, '4-results.png'), fullPage: true });
  await app.close();
})().catch(e => { console.error(e); process.exit(1); });
