// End-to-end tests for the enhancement features. Run: xvfb-run -a node test/features.js
const { launch, sheetFile, upload, ok, OUT, summary } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ssf-'));
const mkA = (n, extra) => ({ id: 'F' + Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, 'X'), name: 'Feature test', instructions: '', sections: [], created: Date.now(), updated: Date.now(),
  items: Array.from({ length: n }, (_, i) => ({ id: 'i' + i, sec: '', t: 'M', n: 4, key: [i % 4], pts: 1, w: 1, partial: false, pc: {}, note: '', std: ['RL.1', 'RL.2', 'W.3'][i % 3] })), ...extra });

(async () => {
  const data = tmp(), { app, w } = await launch(data);

  console.log('1. Editor: standard tags, large print, Spanish sheet');
  await w.evaluate(a => { __T.S.assessments.push(a); __T.S.cur = a.id; __T.show('edit'); }, mkA(20));
  await w.fill('#qrows tr[data-i="0"] input.std', 'RF.4'); await w.waitForTimeout(300);
  ok(await w.evaluate(() => __T.S.assessments.find(a => a.id === __T.S.cur).items[0].std) === 'RF.4', 'typing in the Standard column saves the tag');
  await w.check('#e-large'); await w.selectOption('#e-lang', 'es'); await w.waitForTimeout(400);
  const ed = await w.evaluate(() => { const a = __T.S.assessments.find(a => a.id === __T.S.cur); return { key: __T.SS.layoutKey(a), lang: a.lang, prev: document.querySelector('#a-preview').innerHTML }; });
  ok(ed.key === 'G' && ed.lang === 'es', 'large print layout and Spanish chosen');
  ok(/Número de estudiante/.test(ed.prev) && /20 preguntas/.test(ed.prev), 'preview shows the Spanish student sheet');

  console.log('2. Scan a filled large-print Spanish sheet');
  const a1 = await w.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments.find(a => a.id === __T.S.cur))));
  const resp = a1.items.map((it, i) => i === 5 ? [(it.key[0] + 1) % 4] : it.key.slice());
  const r1 = await upload(w, await sheetFile(w, a1, resp, '314159', 'large-es', { rot: 1.2, ext: '.png' }));
  ok(r1.id === '314159' && r1.done && r1.issues.length === 0, `large-print sheet read cleanly (id ${r1.id}, issues ${JSON.stringify(r1.issues)})`);
  ok(r1.score && r1.score.s === 19 && r1.score.p === 20, `large-print score 19/20 (got ${r1.score && r1.score.s}/${r1.score && r1.score.p})`);

  console.log('3. Question bank');
  await w.evaluate(() => __T.show('edit')); await w.click('#bank summary'); await w.click('#b-saveall'); await w.waitForTimeout(200);
  ok(await w.evaluate(() => __T.S.bank.length) === 20, 'all 20 questions saved to the bank');
  await w.click('#bank summary').catch(() => {}); await w.evaluate(() => { if (!document.querySelector('#bank').open) document.querySelector('#bank summary').click(); });
  await w.click('#b-saveall'); ok(await w.evaluate(() => __T.S.bank.length) === 20, 'saving again updates instead of duplicating');
  await w.click('#a-new'); await w.waitForTimeout(200); await w.evaluate(() => { if (!document.querySelector('#bank').open) document.querySelector('#bank summary').click(); });
  await w.fill('#b-filter', 'W.3'); await w.waitForTimeout(150);
  const shown = await w.$$eval('.bpick', x => x.length); ok(shown === 6, `filter by standard shows the 6 W.3 questions (got ${shown})`);
  for (const c of await w.$$('.bpick')) await c.check();
  await w.click('#b-add'); await w.waitForTimeout(200);
  const na = await w.evaluate(() => { const a = __T.S.assessments.find(a => a.id === __T.S.cur); return { n: a.items.length, std: a.items.slice(20).map(i => i.std), key: a.items[20].key }; });
  ok(na.n === 26 && na.std.every(s => s === 'W.3'), `6 bank questions added after the 20 blank ones (now ${na.n})`);

  console.log('4. Results: bands, standards mastery, question statistics');
  // 24 students on a 12-question test; question 3 is miskeyed (strong students pick C, the key says A)
  const b = mkA(12, { name: 'Unit test' }); b.items[2].key = [0];
  await w.evaluate(b => { __T.S.assessments.push(b); __T.S.cur = b.id; const R = __T.S.results[b.id] = {};
    for (let s = 0; s < 24; s++) { const strong = s >= 12, resp = b.items.map((it, i) => i === 2 ? [strong ? 2 : 0] : [strong || (s + i) % 3 === 0 ? it.key[0] : (it.key[0] + 1) % 4]);
      const sc = __T.SS.score(b, resp); R[String(200000 + s)] = { s: sc.s, p: sc.p, sec: sc.sec, t: Date.now() - 1000, resp, ver: '', src: 'test', kh: '', history: [] }; } __T.show('results'); }, b);
  await w.waitForTimeout(300); const rt = await w.textContent('#v-results');
  ok(/Score bands/.test(rt) && /Exceeds/.test(rt) && /Not met/.test(rt), 'score bands shown');
  ok(/Standards mastery/.test(rt) && /RL\.1/.test(rt) && /W\.3/.test(rt), 'standards mastery table shown');
  ok(/Reliability \(KR-20\): 0\.\d\d/.test(rt), 'reliability shown: ' + (rt.match(/Reliability \(KR-20\): [\d.]+/) || [''])[0]);
  ok(await w.evaluate(() => [...document.querySelectorAll('tr.flag')].some(r => /Check the key/.test(r.textContent) && /^3/.test(r.textContent.trim()))), 'question 3 flagged: check the key');
  await w.fill('#r-mthr', '90'); await w.dispatchEvent('#r-mthr', 'change'); await w.waitForTimeout(200);
  ok(await w.evaluate(() => __T.settings().mastery) === 90, 'mastery threshold saved');
  const csvs = await w.evaluate(() => __T.exportFiles(__T.S.assessments.find(a => a.id === __T.S.cur), ['standards', 'scores']).map(f => f.text));
  ok(/^﻿Student ID,RL\.1,RL\.2,W\.3/.test(csvs[0]) && csvs[0].trim().split('\n').length === 25, 'Standards CSV: one column per standard, one row per student');
  ok(/,Band\r\n/.test(csvs[1].split('\n')[0] + '\n') || /Band/.test(csvs[1].split('\n')[0]), 'Scores CSV has a Band column');

  console.log('5. Common exam: import a colleague\'s results and combine');
  await w.evaluate(() => { const a = __T.S.assessments.find(a => a.id === __T.S.cur); a.common = true; __T.settings().teacherName = 'Mr. Test'; __T.show('results'); });
  const theirs = path.join(OUT, 'colleague-results.json'), crow = {}; for (let s = 0; s < 10; s++) crow[String(300000 + s)] = { s: 12, p: 12, t: Date.now() };
  fs.writeFileSync(theirs, JSON.stringify({ sheetScanner: 'results', v: 1, aid: b.id, name: b.name, teacher: 'Ms. Lee', exported: Date.now(), rows: crow, periods: { 300000: 'Period 4' } }));
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, theirs);
  await w.click('[data-x=cimport]'); await w.waitForTimeout(400);
  ok(await w.evaluate(id => Object.keys(__T.S.common[id]['Ms. Lee'].rows).length, b.id) === 10, 'colleague\'s 10 results imported');
  let ct = await w.textContent('#r-common'); ok(/Ms\. Lee · Period 4/.test(ct) && /Everyone\s*34/.test(ct.replace(/\s+/g, ' ')), 'breakdown by teacher and class, 34 sheets overall');
  await w.click('[data-scope=all]'); await w.waitForTimeout(200);
  ok(/Showing every teacher's results combined \(34 sheets\)/.test(await w.textContent('#v-results')), 'combined view uses all 34 sheets');
  const comb = await w.evaluate(() => __T.exportFiles(__T.S.assessments.find(a => a.id === __T.S.cur), ['combined'])[0].text);
  ok(comb.trim().split('\n').length === 35 && /Ms\. Lee,Period 4,300000,12,12,100,Exceeds/.test(comb), 'combined CSV lists every teacher\'s students with band');
  // export my results: the file the colleague would receive
  await app.evaluate(({ shell }) => { shell.openExternal = async () => {}; shell.showItemInFolder = () => {}; });
  await w.click('[data-x=cexport]'); await w.waitForTimeout(400);
  const docs = await app.evaluate(({ app }) => app.getPath('documents'));
  const exp = (() => { const d = path.join(docs, 'Sheet Scanner exports'); const f = []; (function walk(p) { if (!fs.existsSync(p)) return; for (const n of fs.readdirSync(p)) { const q = path.join(p, n); fs.statSync(q).isDirectory() ? walk(q) : /results - Mr Test/.test(n) && f.push(q); } })(d); return f.sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs)[0]; })();
  const ej = exp && JSON.parse(fs.readFileSync(exp, 'utf8'));
  ok(ej && ej.sheetScanner === 'results' && ej.teacher === 'Mr. Test' && Object.keys(ej.rows).length === 24 && !JSON.stringify(ej).match(/name"\s*:\s*"[A-Z][a-z]+ [A-Z]/), 'exported results file: 24 students, IDs only');

  console.log('6. Trends across tests');
  await w.evaluate(() => __T.show('results')); await w.fill('#r-trid', '200013'); await w.click('[data-x=trgo]'); await w.waitForTimeout(200);
  ok(/Unit test/.test(await w.textContent('#r-trends')), 'one student\'s scores across tests');

  console.log('7. Copier folder, class-set progress, sample scan');
  const cf = tmp(); await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, cf);
  await w.evaluate(() => __T.show('settings')); await w.click('#s-watch'); await w.waitForTimeout(300);
  ok(await w.evaluate(() => __T.settings().watchDir) === cf, 'copier folder chosen');
  await w.evaluate(id => { __T.S.cur = id; }, a1.id);
  const f2 = await sheetFile(w, a1, resp, '271828', 'copier', { ext: '.png' }); const before = await w.evaluate(() => __T.LOG.length);
  fs.copyFileSync(f2, path.join(cf, 'scan0001.png'));
  await w.waitForFunction(n => __T.LOG.length > n, before, { timeout: 20000 }).catch(() => {});
  const got = await w.evaluate(() => __T.LOG[0] && __T.LOG[0].id); await w.waitForTimeout(800);
  ok(got === '271828', 'a scan dropped into the copier folder is read automatically');
  ok(fs.existsSync(path.join(cf, 'Read by Sheet Scanner', 'scan0001.png')) && !fs.existsSync(path.join(cf, 'scan0001.png')), 'the read file is moved to "Read by Sheet Scanner"');
  await w.evaluate(() => { __T.S.rosters = [{ id: 'R1', name: 'Period 2', ids: ['314159', '271828', '999999'], updated: Date.now() }]; __T.settings().scanRoster = 'R1'; __T.show('scan'); });
    const cs = await w.textContent('#classset'); ok(/2 of 3/.test(cs) && /1 missing/.test(cs), 'class-set progress: 2 of 3 scanned, 1 missing (' + cs.replace(/\s+/g, ' ').trim() + ')');
  await w.evaluate(() => __T.show('home')); await w.click('#try-sample'); await w.waitForTimeout(1500);
  const smp = await w.evaluate(() => { const s = __T.LOG[0]; return { id: s.id, done: !!s.done, issues: (s.issues || []).length, sc: s.score }; });
  ok(smp.id === '246810' && (smp.done || smp.issues > 0), `sample scan read (ID ${smp.id}, ${smp.done ? 'scored ' + smp.sc.s + '/' + smp.sc.p : smp.issues + ' to review'})`);

  console.log('8. Updates from GitHub releases (Windows app only)');
  await w.route('https://api.github.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ tag_name: 'v9.9.9', draft: false, prerelease: false, html_url: 'https://github.com/nickjcherms-debug/Sheet-scanner/releases/tag/v9.9.9',
    assets: [{ name: 'Sheet.Scanner.Setup.9.9.9.exe', size: 1000, browser_download_url: 'https://github.com/nickjcherms-debug/Sheet-scanner/releases/download/v9.9.9/Sheet.Scanner.Setup.9.9.9.exe' }] }]) }));
  await w.evaluate(() => __T.show('settings')); await w.click('#s-updnow'); await w.waitForTimeout(800);
  const up = await w.textContent('#v-settings'); ok(/Version 9\.9\.9 is available/.test(up) && /Release page/.test(up), 'Settings shows the newer GitHub release');
  const bad = await w.evaluate(() => window.api.updateInstall('https://evil.example.com/Sheet.Scanner.Setup.9.9.9.exe', 'Sheet.Scanner.Setup.9.9.9.exe', 1000));
  ok(bad && !bad.ok && /not a Sheet Scanner release/.test(bad.error), 'installer downloads from anywhere but this repo\'s releases are refused');
  const good = await w.evaluate(() => window.api.updateInstall('https://github.com/nickjcherms-debug/Sheet-scanner/releases/download/v9.9.9/Sheet.Scanner.Setup.9.9.9.exe', 'Sheet.Scanner.Setup.9.9.9.exe', 1000));
  ok(good && !good.ok && /Windows only/.test(good.error), 'a real release file is accepted, and on Linux the app points to the release page instead');
  await w.unroute('https://api.github.com/**');

  ok(w.errs.length === 0, 'no page errors: ' + w.errs.join(' | '));
  await app.close();
  const s = summary(); console.log(`\n${s.pass} passed, ${s.fail} failed`); process.exit(s.fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
