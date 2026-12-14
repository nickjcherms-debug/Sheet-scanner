// Live camera benchmark: feed benchmark sheets to the app as a fake webcam and check that auto-scan fires once with
// the right ID and answers. Usage: xvfb-run -a node test/camera_bench.js [set] [count]   (needs ffmpeg)
const { launch } = require('./helpers'); const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const SET = path.join(__dirname, 'bench', process.argv[2] || 'set'), N = +(process.argv[3] || 12);
const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'bench', 'assessment.json')));
const truth = JSON.parse(fs.readFileSync(path.join(SET, 'truth.json'))).filter(t => !/copier/.test(t.mode) && (!process.env.FILES || process.env.FILES.split(',').includes(t.file))).slice(0, N);
(async () => {
  let fired = 0, idOk = 0, wrongAns = 0, twice = 0; const ms = [];
  for (const t of truth) {
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'));
    fs.writeFileSync(path.join(data, 'data.json'), JSON.stringify({ version: 2, assessments: [a], templates: [], results: {}, rosters: [], settings: { flagBlank: false, autoscan: true }, deleted: { a: {}, t: {}, r: {}, ro: {} } }));
    // the camera shows an empty desk for 1 s, then the sheet (phone photos scaled to a 1080p-class portrait frame)
    const y4m = path.join(os.tmpdir(), 'cb.y4m'), img = path.join(SET, t.file);
    const vf = /phone|curl/.test(t.mode) ? 'scale=1080:1440:force_original_aspect_ratio=decrease,pad=1080:1440:(ow-iw)/2:(oh-ih)/2' : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-framerate', '10', '-t', '10', '-i', img, '-filter_complex',
      `[0:v]${vf},setsar=1,format=yuv420p,split[a][b];[a]trim=duration=1,drawbox=t=fill:c=0x404040[d];[b]trim=duration=9,setpts=PTS-STARTPTS[s];[d][s]concat=n=2:v=1[o]`, '-map', '[o]', y4m]);
    const { app, w } = await launch(data, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + y4m]);
    await w.click('nav button[data-v=scan]'); await w.click('#cam-toggle'); const t0 = Date.now(); let log = [];
    while (Date.now() - t0 < 9000) { log = await w.evaluate(() => __T.LOG.map(s => ({ id: s.id, resp: s.resp, done: !!s.done, issues: (s.issues || []).map(i => i.is || i.kind) }))); if (log.length) break; await w.waitForTimeout(150); }
    const took = Date.now() - t0; await w.waitForTimeout(1500); log = await w.evaluate(() => __T.LOG.map(s => ({ id: s.id, resp: s.resp, issues: (s.issues || []).map(i => i.is || i.kind) })));
    const status = await w.evaluate(() => [...document.querySelectorAll('#status, #status2')].map(e => e.textContent).join(' | ')); await app.close();
    const sh = log[log.length - 1]; let bad = 0;
    if (sh) { fired++; ms.push(took); if (sh.id === t.id) idOk++; if (log.length > 1) twice++;
      t.ans.forEach((k, i) => { const v = sh.resp && sh.resp[i]; if (v == null) return; if (!(k == null ? v.length === 0 : v.length === 1 && v[0] === k)) bad++; }); wrongAns += bad; }
    console.log(`${t.file.padEnd(18)} ${sh ? `read in ${took}ms  id ${sh.id === t.id ? 'ok' : 'WRONG ' + sh.id}  silent-wrong ${bad}  review ${sh.issues.length}${log.length > 1 ? '  READ TWICE' : ''}` : 'NOT CAPTURED · ' + status}`);
  }
  console.log(`\ncaptured ${fired}/${truth.length}  id ok ${idOk}  silent wrong answers ${wrongAns}  read twice ${twice}  median time to read ${ms.sort((x, y) => x - y)[ms.length >> 1] || '-'}ms`);
})().catch(e => { console.error(e); process.exit(1); });
