const { launch } = require('./helpers'); const fs = require('fs'), os = require('os'), path = require('path');
(async () => { const { app, w } = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'bd-')));
  const b64 = fs.readFileSync(path.join(__dirname, 'bench/set/082_phone.jpg')).toString('base64');
  const r = await w.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode(); const s = Math.min(1, 2600 / Math.max(im.width, im.height));
    const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    const img = x.getImageData(0, 0, c.width, c.height); const q = __T.SS.findQR(img); const g = new Uint8ClampedArray(img.width*img.height); for (let i=0;i<g.length;i++) g[i]=(img.data[i*4]*77+img.data[i*4+1]*150+img.data[i*4+2]*29)>>8; const comps = __T.SS._comps(g, img.width, img.height); __T.SS.locate(img); return { dbg: window.__dbgMk, size: [c.width, c.height], near: comps.filter(k => (k.cy > 2000) && k.area > 400).map(k => [Math.round(k.cx), Math.round(k.cy), k.area, k.bw, k.bh]) }; }, b64);
  console.log(JSON.stringify(r)); await app.close(); })();
