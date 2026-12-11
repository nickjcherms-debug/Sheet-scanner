const { _electron: electron } = require('playwright');
const path=require('path'),fs=require('fs'),os=require('os');
(async()=>{
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'ssdata-'));
 const app=await electron.launch({args:['.','--no-sandbox'],cwd:path.resolve(__dirname,'..'),env:{...process.env,SHEET_SCANNER_DATA:data},executablePath:require('electron')});
 const w=await app.firstWindow(); const errs=[];const net=[];
 w.on('console',m=>{if(['error','warning'].includes(m.type()))errs.push(m.text())});w.on('pageerror',e=>errs.push('PAGEERR '+e.message));
 w.on('request',r=>{if(!/^(file|data|blob|devtools):/.test(r.url()))net.push(r.url())});
 await w.setViewportSize({width:1400,height:900}).catch(()=>{});
 await w.waitForTimeout(2500);
 await w.screenshot({path:'test/s-edit.png'});
 for(const v of ['scan','results','settings']){await w.click(`nav button[data-v=${v}]`);await w.waitForTimeout(600);await w.screenshot({path:`test/s-${v}.png`});}
 console.log('errors',errs,'net',net);
 await app.close();
})().catch(e=>{console.error(e);process.exit(1)});
