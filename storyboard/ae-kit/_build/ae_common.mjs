import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
export const here = path.dirname(new URL(import.meta.url).pathname);
export const kit = path.resolve(here, '..'); export const repo = path.resolve(kit, '../..');
const args = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export async function launch() {
  try { return await chromium.launch({ args }); } catch (e) { return await chromium.launch({ args, executablePath: '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' }); }
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf' };
export async function open(b, w = 1600, h = 900) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  pg.on('pageerror', (e) => console.log('ERR', e.message));
  pg.on('console', (m) => { if (m.type() === 'log') console.log('PAGE', m.text()); });
  await pg.route('http://harness.local/**', (r) => {
    const u = new URL(r.request().url()).pathname;
    const p = u.startsWith('/brand/') ? path.join(repo, 'public', u) : u.startsWith('/fonts/') ? path.join(repo, 'src', u) : path.join(here, 'harness', u === '/' ? 'index_ae.html' : u);
    if (!fs.existsSync(p)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: types[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) });
  });
  await pg.goto('http://harness.local/');
  await pg.waitForFunction('window.__heroApi || window.__heroFail', null, { timeout: 120000 });
  await pg.evaluate('document.fonts.ready'); await pg.waitForTimeout(2500);
  await pg.evaluate(() => { window.__forceHack = true; window.__heroApi.render(0, 0); });
  return pg;
}
