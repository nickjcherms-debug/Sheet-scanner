// Make the benchmark assessment (40 questions), its blank sheet at 300 dpi, and the geometry.
const { launch } = require('./helpers'); const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const B = path.join(__dirname, 'bench');
(async () => {
  const { app, w } = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'bp-')));
  const a = await w.evaluate(() => { const items = []; for (let i = 0; i < 40; i++) items.push({ id: 'q' + i, sec: '', t: i >= 36 ? 'T' : 'M', n: i >= 36 ? 2 : 4, key: [0], pts: 1, w: 1, pc: {}, note: '' });
    const a = { id: 'BENCH1', name: 'Benchmark', instructions: '', sections: [], items, created: 1, updated: 1 }; return a; });
  const bytes = await w.evaluate(async a => Array.from(await window.api.pdfBuffer(__T.SS.studentDoc(a, 1, 'A'))), a);
  fs.writeFileSync(path.join(B, 'blank.pdf'), Buffer.from(bytes));
  execFileSync('pdftoppm', ['-r', '300', '-png', '-singlefile', path.join(B, 'blank.pdf'), path.join(B, 'blank')]);
  const geo = await w.evaluate(a => { const SS = __T.SS, Lo = SS.L(a); return { items: a.items.map((it, i) => Array.from({ length: it.n }, (_, k) => SS.bub(Lo, i, k))), id: Array.from({ length: 6 }, (_, c) => Array.from({ length: 10 }, (_, d) => SS.idb(c, d))), r: Lo.r }; }, a);
  fs.writeFileSync(path.join(B, 'assessment.json'), JSON.stringify(a)); fs.writeFileSync(path.join(B, 'geo.json'), JSON.stringify(geo));
  await app.close(); console.log('ok');
})();
