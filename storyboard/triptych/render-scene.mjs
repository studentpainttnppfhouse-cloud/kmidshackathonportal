// node render-scene.mjs [dpr]  -> out/bg.png, out/fg-black.png, out/fg-white.png (3240x1350 * dpr)
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname); const repo = path.resolve(here, '../..');
const dpr = +(process.argv[2] || 1); const out = path.join(here, 'out'); fs.mkdirSync(out, { recursive: true });
const cfg = JSON.parse(fs.readFileSync(path.join(here, 'scene-config.json'), 'utf8'));
const args = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']; const b = await chromium.launch({ args, executablePath: '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' });
const pg = await b.newPage({ viewport: { width: 3240, height: 1350 }, deviceScaleFactor: dpr });
pg.on('pageerror', (e) => console.log('ERR', e.message));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf' };
await pg.route('http://harness.local/**', (r) => {
  const u = new URL(r.request().url()).pathname;
  const p = u.startsWith('/brand/') ? path.join(repo, 'public', u) : u.startsWith('/fonts/') ? path.join(repo, 'src', u) : path.join(here, 'harness', u === '/' ? 'index.html' : u);
  if (!fs.existsSync(p)) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ status: 200, contentType: types[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) });
});
await pg.goto('http://harness.local/');
await pg.waitForFunction('window.ready===true || window.bootError', null, { timeout: 300000 });
const err = await pg.evaluate('window.bootError'); if (err) { console.log('BOOT', err); process.exit(1); }
await pg.evaluate((c) => { window.CAM = c; }, cfg.cam);
const save = (n, d) => fs.writeFileSync(path.join(out, n), Buffer.from(d.split(',')[1], 'base64'));
save('bg.png', await pg.evaluate(() => window.shotBg()));
const [k, w] = await pg.evaluate((it) => window.shotFg(it), cfg.fg);
save('fg-black.png', k); save('fg-white.png', w);
await b.close(); console.log('done');
