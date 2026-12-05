// node render.mjs <outDir> [from] [to] [step]   or   node render.mjs <outDir> --frames 0,60,120  -> PNG frames, driven per frame.
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, '../..');
const outDir = process.argv[2]; const from = +(process.argv[3] || 0), to = +(process.argv[4] || 599), step = +(process.argv[5] || 1);
fs.mkdirSync(outDir, { recursive: true });
const args = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let b; try { b = await chromium.launch({ args }); } catch (e) { b = await chromium.launch({ args, executablePath: '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' }); }
const pg = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
pg.on('console', (m) => console.log('page:', m.text())); pg.on('pageerror', (e) => console.log('ERR', e.message));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf' };
await pg.route('http://harness.local/**', (r) => {
  const u = new URL(r.request().url()).pathname;
  let p = u.startsWith('/brand/') ? path.join(repo, 'public', u) : u.startsWith('/fonts/') ? path.join(repo, 'src', u) : path.join(here, 'harness', u === '/' ? 'index.html' : u);
  if (!fs.existsSync(p)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, contentType: types[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) });
});
await pg.goto('http://harness.local/');
await pg.waitForFunction('window.ready===true || window.bootError', null, { timeout: 120000 });
const err = await pg.evaluate('window.bootError'); if (err) { console.log('BOOT', err); process.exit(1); }
const list = process.argv[3] === '--frames' ? process.argv[4].split(',').map(Number) : null;
const frames = list || (() => { const a = []; for (let f = from; f <= to; f += step) a.push(f); return a; })();
for (const f of frames) {
  await pg.evaluate((f) => window.renderFrame(f), f);
  await pg.screenshot({ path: path.join(outDir, `f${String(f).padStart(4, '0')}.png`) });
  if (f % 30 === 0) console.log('frame', f);
}
await b.close();
