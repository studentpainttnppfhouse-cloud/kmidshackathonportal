// node _build/export.mjs  -> models/*.glb, plates/*.png, screens/*.png, _build/camera.json
import { chromium } from 'playwright';
import fs from 'fs'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const kit = path.resolve(here, '..'); const repo = path.resolve(kit, '../..');
const args = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let b; try { b = await chromium.launch({ args }); } catch (e) { b = await chromium.launch({ args, executablePath: '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' }); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf' };
const cams = {};
async function open(w, h) {
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  pg.on('pageerror', (e) => console.log('ERR', e.message));
  await pg.route('http://harness.local/**', (r) => {
    const u = new URL(r.request().url()).pathname;
    const p = u.startsWith('/brand/') ? path.join(repo, 'public', u) : u.startsWith('/fonts/') ? path.join(repo, 'src', u) : path.join(here, 'harness', u === '/' ? 'index.html' : u);
    if (!fs.existsSync(p)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: types[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) });
  });
  await pg.goto('http://harness.local/');
  await pg.waitForFunction('window.__heroApi || window.__heroFail', null, { timeout: 120000 });
  await pg.evaluate('document.fonts.ready'); await pg.waitForTimeout(2500);
  await pg.evaluate(() => {
    window.__forceHack = true;
    window.__heroHook = (c) => { const d = c.getWorldDirection(new c.position.constructor()); window.__cam = { pos: c.position.toArray(), dir: d.toArray(), fov: c.fov, aspect: c.aspect, up: c.up.toArray() }; };
    window.__heroApi.render(0, 0);
  });
  return pg;
}
async function shot(pg, file, mode) {
  await pg.evaluate((mode) => {
    const P = window.__heroPts; const objs = mode === 'room' || mode === 'roomshadow';
    P.rig.visible = !objs; P.floaters.group.visible = !objs;
    if (mode === 'roomshadow') { P.rig.visible = true; P.rig.traverse((o) => { if (o.isMesh && o !== P.blobA && o !== P.blobB) { o.material = o.material; o.userData.v = o.visible; } }); P.cabinet.visible = false; P.desk.visible = false; P.cable.visible = false; P.rig.children.forEach((c) => { if (c !== P.blobA && c !== P.blobB) c.visible = false; }); }
    else P.rig.children.forEach((c) => (c.visible = true)), (P.cabinet.visible = P.desk.visible = P.cable.visible = true);
    P.renderer.shadowMap.needsUpdate = true;
    window.__heroApi.render(0, 0);
  }, mode);
  await pg.screenshot({ path: path.join(kit, file) });
  console.log('wrote', file);
}
for (const [w, h, tag] of [[3840, 2160, '3840x2160'], [2160, 2700, '2160x2700']]) {
  const pg = await open(w, h);
  if (await pg.evaluate('!!window.__heroFail')) throw new Error('scene failed');
  await shot(pg, `plates/room_${tag}.png`, 'room');
  await shot(pg, `plates/room_contactshadow_${tag}.png`, 'roomshadow');
  await shot(pg, `plates/beauty_${tag}.png`, 'beauty');
  cams[tag] = await pg.evaluate('window.__cam');
  if (tag === '3840x2160') {
    for (const k of ['left', 'mid', 'right', 'crest']) {
      const d = await pg.evaluate((k) => window.__heroPts.S[k].canvas.toDataURL('image/png'), k);
      fs.writeFileSync(path.join(kit, `screens/screen_${k}.png`), Buffer.from(d.split(',')[1], 'base64'));
    }
    const sets = { cabinet: ['cabinet'], desk: ['desk', 'cable'], floaters: ['floaters'], room: ['wall', 'floor'] };
    // the two cable connectors are unnamed rig children: tag them for desk export
    await pg.evaluate(() => { const P = window.__heroPts; P.conn = new P.rig.constructor(); P.rig.children.filter((c) => c.isMesh && c.geometry.type === 'CylinderGeometry').forEach((c) => P.conn.add(c.clone())); P.rig.add(P.conn); P.conn.visible = false; });
    sets.desk.push('conn');
    for (const [name, list] of Object.entries(sets)) {
      const r = await pg.evaluate(async (list) => { const P = window.__heroPts; if (P.conn) P.conn.visible = true; const x = await window.__exportGLB(list); P.conn.visible = false; return x; }, list);
      fs.writeFileSync(path.join(kit, `models/${name}.glb`), Buffer.from(r.b64, 'base64'));
      console.log(name, 'meshes', r.meshes, 'textures', r.textures, 'dropped sprites/points', r.dropped);
    }
  }
  await pg.close();
}
fs.writeFileSync(path.join(here, 'camera.json'), JSON.stringify(cams, null, 2));
console.log(JSON.stringify(cams));
await b.close();
