// node storyboard/ae-kit/_build/build_ae.mjs && node storyboard/ae-kit/_build/ae_export.mjs
// Re-exports the cabinet in After-Effects-friendly forms (plain MeshStandardMaterial, no extensions, no instancing).
import fs from 'fs'; import path from 'path';
import { launch, open, kit } from './ae_common.mjs';
const PREV = process.env.AE_PREV_DIR || '/tmp/claude-0/-home-user-kmidshackathonportal/c29a028f-9c4b-5fa7-8cfb-eb28bb2fbc18/scratchpad';
const b = await launch(); const pg = await open(b, 1280, 900);
await pg.evaluate(() => {
  const { THREE, GLTFExporter, GLTFLoader, OBJExporter, OBJLoader, MTLLoader } = window.__T;
  const b64 = (ab) => { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 32768))); return btoa(s); };
  const visibleChain = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

  // Build a flat group of plain Meshes, world transforms baked into geometry, plain materials.
  window.__build = (variant) => {
    const P = window.__heroPts; P.cabinet.updateMatrixWorld(true);
    const out = new THREE.Group(); out.name = 'cabinet_' + variant;
    const cache = new Map(); const screens = [];
    const matFor = (m) => {
      const isBasic = m.isMeshBasicMaterial, isScreen = !!m.map && isBasic, isGlass = m.transparent && m.opacity < 0.5;
      const key = [m.color.getHexString(), isScreen ? m.map.uuid : '', isBasic, isGlass].join('|');
      if (cache.has(key)) return cache.get(key);
      const white = variant === 'white';
      const nm = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 0.6, side: THREE.FrontSide });
      nm.color.copy(white || isScreen ? new THREE.Color(1, 1, 1) : m.color); // Color holds linear values; exporter writes them correctly
      if (isScreen) { nm.map = m.map; nm.emissive.set(1, 1, 1); nm.emissiveMap = m.map; nm.roughness = 0.5; if (!screens.includes(m.map)) screens.push(m.map); }
      else if (isBasic && !white) nm.emissive.copy(m.color); // formerly unlit (LEDs, indicators)
      if (isGlass) { nm.transparent = true; nm.opacity = m.opacity; nm.depthWrite = false; nm.roughness = 0.1; }
      nm.name = isScreen ? 'screen_' + screens.indexOf(m.map) : (white ? 'white' : 'mat_' + m.color.getHexString()) + (isGlass ? '_glass' : '') + (isBasic && !white ? '_unlit' : '');
      cache.set(key, nm); return nm;
    };
    let n = 0, inst = 0;
    const add = (o, geo, world, mat) => {
      const g = geo.clone(); g.applyMatrix4(world);
      if (world.determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } }
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.morphAttributes = {}; g.clearGroups();
      if (!g.attributes.normal) g.computeVertexNormals();
      const me = new THREE.Mesh(g, mat); me.name = mat.name + '__' + (n++); out.add(me);
    };
    P.cabinet.traverse((o) => {
      if (!o.isMesh || !visibleChain(o)) return;
      const mat = matFor(Array.isArray(o.material) ? o.material[0] : o.material);
      if (o.isInstancedMesh) {
        const im = new THREE.Matrix4(), w = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); w.multiplyMatrices(o.matrixWorld, im); add(o, o.geometry, w.clone(), mat); inst++; }
      } else add(o, o.geometry, o.matrixWorld, mat);
    });
    window.__screens = screens;
    return { out, meshes: n, inst, mats: cache.size };
  };

  window.__glb = async (variant) => {
    const { out, meshes, inst, mats } = window.__build(variant);
    const sc = new THREE.Scene(); sc.add(out);
    const ab = await new Promise((res, rej) => new GLTFExporter().parse(sc, res, rej, { binary: true, maxTextureSize: 2048 }));
    const j = (() => { const dv = new DataView(ab); const len = dv.getUint32(12, true); return JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, len))); })();
    const g = await new Promise((res, rej) => new GLTFLoader().parse(ab.slice(0), '', res, rej));
    let rm = 0; g.scene.traverse((o) => { if (o.isMesh) rm++; });
    return { b64: b64(ab), meshes, inst, mats, reloaded: rm, extensionsUsed: j.extensionsUsed || [], extensionsRequired: j.extensionsRequired || [], images: (j.images || []).length, materials: j.materials.length, bytes: ab.byteLength };
  };

  window.__obj = (name) => {
    const { out, meshes } = window.__build('color');
    const sc = new THREE.Scene(); sc.add(out); sc.updateMatrixWorld(true);
    let txt = new OBJExporter().parse(sc);
    txt = txt.replace(/^o (.+?)__\d+$/gm, (l, m) => `o ${l.slice(2)}\nusemtl ${m}`);
    txt = `# KMIDS HACK cabinet (AE-friendly)\nmtllib ${name}.mtl\n` + txt;
    // mtl
    const seen = new Map(); out.children.forEach((m) => seen.set(m.material.name, m.material));
    const texFiles = [];
    let mtl = '# KMIDS HACK cabinet materials\n';
    for (const [nmx, m] of seen) {
      const c = m.color.clone().convertLinearToSRGB(); // Kd in sRGB so it looks right in AE
      mtl += `\nnewmtl ${nmx}\nKa 0 0 0\nKd ${c.r.toFixed(4)} ${c.g.toFixed(4)} ${c.b.toFixed(4)}\nKs 0.04 0.04 0.04\nNs 20\n`;
      if (m.transparent) mtl += `d ${m.opacity}\n`;
      if (m.map) { const f = `${name}_${nmx}.png`; const cv = document.createElement('canvas'); const im = m.map.image; cv.width = im.width; cv.height = im.height; cv.getContext('2d').drawImage(im, 0, 0); texFiles.push({ f, b64: cv.toDataURL('image/png').split(',')[1] }); mtl += `map_Kd ${f}\n`; }
    }
    return { obj: txt, mtl, texFiles, meshes };
  };

  // Preview: load a GLB (or OBJ) back and render with plain ambient + directional light.
  const fit = (root, w, h) => {
    const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(30, w / h, 0.01, 100); const d = Math.max(s.x, s.y, s.z) * 2.1;
    cam.position.copy(c).add(new THREE.Vector3(0.35, 0.3, 1).normalize().multiplyScalar(d)); cam.lookAt(c); return cam;
  };
  const shot = (root) => {
    const w = 1280, h = 900; const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(w, h);
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0x8892a8); sc.add(root);
    sc.add(new THREE.AmbientLight(0xffffff, 0.8)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(2, 4, 5); sc.add(dl);
    r.render(sc, fit(root, w, h)); const u = r.domElement.toDataURL('image/png').split(',')[1]; r.dispose(); return u;
  };
  window.__previewGLB = async (b64s) => {
    const bin = Uint8Array.from(atob(b64s), (c) => c.charCodeAt(0)).buffer;
    const g = await new Promise((res, rej) => new GLTFLoader().parse(bin, '', res, rej));
    return shot(g.scene);
  };
  window.__previewOBJ = async (obj, mtl, tex) => {
    const mats = new MTLLoader().parse(mtl, ''); mats.preload();
    const ol = new OBJLoader(); ol.setMaterials(mats); const o = ol.parse(obj); let n = 0; o.traverse((x) => x.isMesh && n++);
    return { n, png: shot(o) };
  };
});
const w = (f, buf) => fs.writeFileSync(path.join(kit, 'models', f), buf);
const info = {};
for (const v of ['color', 'white']) {
  const r = await pg.evaluate((v) => window.__glb(v), v);
  w(`cabinet_${v}.glb`, Buffer.from(r.b64, 'base64'));
  console.log(v, JSON.stringify({ ...r, b64: undefined }));
  if (r.extensionsUsed.length || r.extensionsRequired.length) throw new Error('extensions present');
  const png = await pg.evaluate((b) => window.__previewGLB(b), r.b64);
  fs.writeFileSync(path.join(PREV, `aeprev_${v}.png`), Buffer.from(png, 'base64'));
}
const o = await pg.evaluate(() => window.__obj('cabinet_color'));
w('cabinet_color.obj', o.obj); w('cabinet_color.mtl', o.mtl);
for (const t of o.texFiles) w(t.f, Buffer.from(t.b64, 'base64'));
const pv = await pg.evaluate(([a, m]) => window.__previewOBJ(a, m), [o.obj, o.mtl]);
fs.writeFileSync(path.join(PREV, 'aeprev_obj.png'), Buffer.from(pv.png, 'base64'));
console.log('obj meshes', o.meshes, 'reloaded', pv.n, 'textures', o.texFiles.map((t) => t.f).join(','));
await b.close();
