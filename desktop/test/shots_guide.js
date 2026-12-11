// Screenshots for the in-app guide, taken from the real app.
const { launch, sheetFile, upload, OUT } = require('./helpers'); const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const G = path.join(__dirname, '..', 'app', 'renderer', 'guide');
(async () => { const D = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-')); const { app, w } = await launch(D);
  await w.setViewportSize({ width: 1440, height: 900 });
  const a = await w.evaluate(() => JSON.parse(JSON.stringify(__T.S.assessments[0])));
  await w.evaluate(() => { __T.S.rosters.push({ id: 'R1', name: 'Period 3', ids: ['300100', '300137', '300174', '300211', '300248', '300285'], updated: Date.now() }); });
  const ids = ['300100', '300137', '300174', '300211'];
  for (const [n, id] of ids.entries()) { const r = a.items.map((it, i) => it.t === 'P' ? [2 + (n % 3)] : (i % (3 + n) === 1 ? [(it.key[0] + 1) % it.n] : it.key.slice())); if (n === 3) { r[4] = []; } await upload(w, await sheetFile(w, a, r, id, 'g' + n, { ext: '.png' })); }
  const shot = async (name, clip) => { await w.waitForTimeout(400); await w.screenshot({ path: path.join(OUT, name + '.png'), clip }); execFileSync('python3', ['-c', `from PIL import Image;im=Image.open('${path.join(OUT, name + '.png')}').convert('RGB');im.thumbnail((1200,1200));im.save('${path.join(G, name + '.png')}',optimize=True)`]); };
  await w.mouse.move(5, 890); await w.evaluate(() => __T.show('home')); await shot('home', { x: 0, y: 0, width: 1440, height: 900 });
  await w.evaluate(() => __T.show('edit')); await shot('editor', { x: 0, y: 60, width: 1440, height: 840 });
  await w.evaluate(() => __T.show('scan')); await w.click('[data-bnx]').catch(() => {}); await w.mouse.move(5, 890); await shot('scan', { x: 0, y: 60, width: 1440, height: 840 });
  await w.evaluate(() => __T.show('review')); await shot('review', { x: 0, y: 60, width: 1440, height: 840 });
  await w.evaluate(() => __T.show('results')); await w.selectOption('#r-roster', 'R1'); await shot('results', { x: 0, y: 60, width: 1440, height: 840 });
  await w.evaluate(() => __T.show('settings')); await shot('settings', { x: 0, y: 60, width: 1440, height: 840 });
  const bytes = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 1, 'A'))), a); fs.writeFileSync(path.join(OUT, 'gsheet.pdf'), Buffer.from(bytes));
  execFileSync('pdftoppm', ['-r', '110', '-png', '-singlefile', path.join(OUT, 'gsheet.pdf'), path.join(G, 'sheet')]);
  await w.evaluate(() => __T.show('guide')); await w.waitForTimeout(600); await w.screenshot({ path: path.join(OUT, 'guide-page.png') });
  const qs = await w.evaluate(async () => Array.from(await window.api.pdfBuffer(window.GUIDE.quickStartDoc()))); fs.writeFileSync(path.join(OUT, 'Sheet Scanner quick start.pdf'), Buffer.from(qs));
  await w.evaluate(() => __T.show('home')); await w.evaluate(() => { __T.S.settings.tourDone = false; }); 
  await app.close(); console.log('done'); })().catch(e => { console.error(e); process.exit(1); });
