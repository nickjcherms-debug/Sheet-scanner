// Tests for the educator improvements: versions, on-screen short answers, faster review, slips, banner, key typing.
const { launch, cur, sheetFile, upload, ok, OUT, summary } = require('./helpers');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
(async () => {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'ss2-'));
  let { app, w } = await launch(D);
  console.log('1. Sheet privacy and camera notice');
  const svg = await w.evaluate(() => __T.SS.sheetSVG(__T.S.assessments[0]));
  ok(!/>Name</.test(svg) && /Do not write your name/.test(svg), 'answer sheet has no Name field');
  ok((await w.$$('#banners .bn')).length === 0, 'no camera banner on the Assessments tab');
  await w.click('nav button[data-v=scan]'); ok((await w.$$('#banners .bn')).length === 1, 'camera banner shown on the Scan tab');
  await w.click('[data-bnx]'); ok((await w.$$('#banners .bn')).length === 0, 'banner can be dismissed');

  console.log('2. Typing the key and building an A/B assessment');
  await w.click('nav button[data-v=edit]'); await w.click('#a-new'); await w.fill('#e-name', 'Versions Test');
  await w.click('#e-secadd'); await w.click('#e-secadd');
  let a = await cur(w);
  for (let i = 0; i < 20; i++) await w.selectOption(`#qrows tr[data-i="${i}"]:not(.det) select.sec`, a.sections[i < 10 ? 0 : 1].id);
  await w.selectOption('#qrows tr[data-i="18"]:not(.det) select.t', 'P'); await w.selectOption('#qrows tr[data-i="19"]:not(.det) select.t', 'P');
  await w.fill('#e-key', 'BDACADBCCA DCBADCBA'); await w.click('#e-keygo');
  a = await cur(w); ok(a.items.slice(0, 18).map(it => 'ABCD'[it.key[0]]).join('') === 'BDACADBCCADCBADCBA', 'typed key fills one question per letter, spaces optional');
  await w.selectOption('#e-sa', 'screen');
  await w.selectOption('#e-ver', 'AB'); a = await cur(w);
  const firstHalf = a.vB.slice(0, 10).every(i => i < 10) && a.vB.slice(10).every(i => i >= 10);
  ok(a.vB.length === 20 && new Set(a.vB).size === 20 && firstHalf, 'version B shuffles within sections');
  ok(a.vB.join() !== [...Array(20).keys()].join(), 'version B order differs from A');
  const doc = await w.evaluate(a => window.api.pdfBuffer(__T.SS.studentDoc(a, 2, 'AB')).then(b => Array.from(b)), a);
  fs.writeFileSync(path.join(OUT, 'ab.pdf'), Buffer.from(doc)); execFileSync('pdftoppm', ['-r', '100', '-png', path.join(OUT, 'ab.pdf'), path.join(OUT, 'ab')]);
  const txt = execFileSync('pdftotext', [path.join(OUT, 'ab.pdf'), '-']).toString();
  ok(/Version/.test(txt) && (txt.match(/teacher scored/g) || []).length === 4, 'alternating A/B pages print; short answers show "teacher scored" with no bubbles');
  const key = execFileSync('pdftotext', ['-', '-'], { input: Buffer.from(await w.evaluate(a => window.api.pdfBuffer(__T.SS.instructorDoc(a)).then(b => Array.from(b)), a)) }).toString();
  ok(/version B/.test(key) && /Same as A/.test(key), 'instructor key includes the version B order and key');

  console.log('3. Scan a version B sheet: answers map back to A order; short answers wait for on-screen scoring');
  const vB = await w.evaluate(a => JSON.parse(JSON.stringify(__T.SS.versionView(a, 'B'))), a);
  const respB = vB.items.map(it => it.t === 'P' ? [] : it.key.slice()); const wrongJ = respB.findIndex((r, j) => vB.items[j].t !== 'P'); respB[wrongJ] = [(vB.items[wrongJ].key[0] + 1) % 4];
  const f = await sheetFile(w, a, respB, '246810', 'verB', { ext: '.png', ver: 'B' });
  const r = await upload(w, f); console.log('   ', JSON.stringify(r));
  ok(r.done && r.id === '246810' && r.issues.length === 0, 'version B sheet scored without review');
  const res = await w.evaluate(() => { const S = __T.S; return S.results[S.cur]['246810']; });
  ok(res.ver === 'B' && res.resp[a.vB[wrongJ]][0] !== a.items[a.vB[wrongJ]].key[0], 'stored in A order: the wrong answer is at the right A question');
  ok(res.s === 17 && res.p === 24 && res.resp[18] === null, `score ${res.s}/${res.p} with short answers pending`);

  console.log('4. Short answers scored on screen');
  await w.click('nav button[data-v=review]'); ok(await w.isVisible('text=Short answers to score'), 'short-answer table appears in Review');
  await w.click('table.sa tr[data-id="246810"] .chs[data-i="18"] [data-pts="3"]'); await w.click('table.sa tr[data-id="246810"] .chs[data-i="19"] [data-pts="2"]'); await w.waitForTimeout(500);
  const res2 = await w.evaluate(() => { const S = __T.S; return S.results[S.cur]['246810']; });
  ok(res2.s === 22 && !(await w.evaluate(a => __T.SS.score(a, __T.S.results[a.id]['246810'].resp).pending, a)), `short answers added: ${res2.s}/${res2.p}`);

  console.log('5. Result slips');
  const slip = execFileSync('pdftotext', ['-', '-'], { input: Buffer.from(await w.evaluate(a => window.api.pdfBuffer(__T.SS.slipsDoc(a, Object.entries(__T.S.results[a.id]), { answers: true })).then(b => Array.from(b)), a)) }).toString();
  ok(/246810/.test(slip) && /Version B/.test(slip) && new RegExp(`\\b${wrongJ + 1} you:`).test(slip), 'slip shows ID, version and the missed question in the student\'s own numbering');

  console.log('5b. Number of questions');
  await w.click('nav button[data-v=edit]'); await w.click('#a-new'); await w.fill('#e-count', '30'); await w.click('#e-setcount'); ok((await cur(w)).items.length === 30, 'setting 30 questions gives 30');
  await w.fill('#e-key', 'ABCDABCDABCDABCDABCDABCDABCDAB'); await w.click('#e-keygo');
  await w.fill('#e-count', '25'); await w.click('#e-setcount'); ok((await cur(w)).items.length === 30 && await w.isVisible('#e-countyes'), 'lowering asks first when removed questions have answers');
  await w.click('#e-countyes'); ok((await cur(w)).items.length === 25, 'confirming removes questions 26–30');
  console.log('6. Faster review: keyboard, batch, saved between sessions');
  await w.click('nav button[data-v=edit]'); await w.selectOption('#a-pick', { index: 0 }); const s0 = await cur(w);
  const respS = s0.items.map(it => it.t === 'P' ? [2] : it.key.slice()); respS[1] = []; respS[2] = []; respS[3] = [];
  const f2 = await sheetFile(w, s0, respS, '135790', 'rv', { ext: '.png', extra: [] });
  await upload(w, f2);
  // a light mark on question 6
  const respL = s0.items.map(it => it.t === 'P' ? [2] : it.key.slice()); respL[5] = [];
  const geo = await w.evaluate(a => { const SS = __T.SS; return SS.bub(SS.L(a), 5, a.items[5].key[0]); }, s0);
  const f3 = await sheetFile(w, s0, respL, '135791', 'rv2', { ext: '.png', extra: [[geo[0], geo[1], 180, 1.9]] });
  await upload(w, f3);
  ok(await w.evaluate(() => __T.Q.length) === 2, 'two sheets wait in review');
  await app.close(); ({ app, w } = await launch(D));
  ok(await w.evaluate(() => __T.Q.length) === 2, 'review queue survives closing the app');
  await w.click('nav button[data-v=review]'); await w.waitForTimeout(300);
  const h = await w.textContent('.issue.cur h4'); ok(/Question 2/.test(h), 'first issue is highlighted: ' + h);
  await w.keyboard.press('c'); await w.keyboard.press('Enter'); await w.waitForTimeout(200);
  ok(await w.evaluate(() => __T.Q[0].resp[1][0] === 2), 'pressing C then Enter answers question 2 with C');
  await w.click('[data-batch=blank]'); await w.waitForTimeout(200);
  await w.click('[data-batch=light]'); await w.waitForTimeout(300);
  ok(await w.evaluate(() => __T.Q.length) === 0, 'batch buttons settle the remaining issues');
  const rr = await w.evaluate(() => { const R = __T.S.results[__T.S.assessments[0].id]; return [R['135790'], R['135791']]; });
  ok(rr[0] && rr[1] && rr[1].resp[5][0] === s0.items[5].key[0], 'both sheets scored; accepted light mark counted');
  await w.screenshot({ path: path.join(OUT, 'review2.png') });
  await app.close();
  const { pass, fail } = summary(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
