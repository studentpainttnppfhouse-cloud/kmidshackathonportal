import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.dirname(new URL(import.meta.url).pathname);
const types={'.html':'text/html','.js':'text/javascript','.png':'image/png','.otf':'font/otf','.ttf':'font/ttf'};
const srv=http.createServer((q,r)=>{ const p=path.join(root,decodeURIComponent(q.url.split('?')[0])); fs.readFile(p,(e,d)=>{ if(e){r.writeHead(404);r.end();return;} r.writeHead(200,{'content-type':types[path.extname(p)]||'application/octet-stream'}); r.end(d);});}).listen(8765);
const outDir=process.argv[2]; const from=+(process.argv[3]||0), to=+(process.argv[4]||299), step=+(process.argv[5]||1);
fs.mkdirSync(outDir,{recursive:true});
const args=['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
let b; try{ b=await chromium.launch({args}); }catch(e){ b=await chromium.launch({args,executablePath:'/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'}); }
const pg=await b.newPage({viewport:{width:1080,height:1350}});
pg.on('console',m=>console.log('page:',m.text())); pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('http://localhost:8765/scene.html'); await pg.waitForFunction('window.ready===true',null,{timeout:60000});
for(let f=from;f<=to;f+=step){ const d=await pg.evaluate(f=>{renderFrame(f);return document.getElementById('out').toDataURL('image/png');},f);
  fs.writeFileSync(path.join(outDir,`f${String(f).padStart(4,'0')}.png`),Buffer.from(d.split(',')[1],'base64')); if(f%30===0) console.log('frame',f); }
await b.close(); srv.close();
