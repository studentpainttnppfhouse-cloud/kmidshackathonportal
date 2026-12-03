// Drives the real hero scene: own camera, then a background pass and a foreground-floater pass.
window.CAM = { pos: [0, 1.7, 10], look: [0, 1.45, 0], fov: 30 };
let P;
window.__heroHook = (camera) => {
  const c = window.CAM; camera.fov = c.fov; camera.position.set(...c.pos); camera.up.set(0, 1, 0);
  camera.lookAt(c.look[0], c.look[1], c.look[2]); camera.updateProjectionMatrix();
};
window.shotBg = () => { window.__heroApi.render(0.85, 10); return P.renderer.domElement.toDataURL('image/png'); };
// Foreground: bright clones of the site's own floater meshes, placed near the camera. Rendered on black and
// on white so the page can pull an exact alpha (difference matte).
window.shotFg = (items) => {
  const sc = P.scene, r = P.renderer;
  const hidden = []; sc.children.forEach((o) => { if (!o.isLight && o.visible) { o.visible = false; hidden.push(o); } });
  const g = new (P.floaters.group.constructor)(); sc.add(g);
  const src = P.floaters.floaters.map((f) => f.obj);
  for (const it of items) {
    const o = src[it.src].clone(true);
    o.traverse((m) => { if (m.isMesh) { const k = m.material.clone(); if (k.map) { k.visible = false; } else { k.color.set(it.color); if (k.emissive) { k.emissive.set(it.color); k.emissiveIntensity = it.em ?? 0.25; } k.roughness = 0.3; if ('metalness' in k) k.metalness = 0.1; } m.material = k; } });
    o.position.set(...it.pos); o.rotation.set(...it.rot); o.scale.setScalar(it.s); g.add(o);
  }
  const bg = sc.background; sc.background = null; const fog = sc.fog; sc.fog = null;
  const out = [];
  for (const col of [0x000000, 0xffffff]) { r.setClearColor(col, 1); window.__heroApi.render(0.85, 10); out.push(r.domElement.toDataURL('image/png')); }
  sc.remove(g); hidden.forEach((o) => (o.visible = true)); sc.background = bg; sc.fog = fog; r.setClearColor(0x1f2a4f, 1);
  return out;
};
(async () => {
  try {
    for (let i = 0; i < 600 && !(window.__heroApi && window.__heroPts); i++) await new Promise((r) => setTimeout(r, 50));
    if (!window.__heroApi) throw new Error('scene did not start');
    await document.fonts.load('600 100px Humane'); await document.fonts.load('40px Upheaval'); await document.fonts.load('700 40px MNCharcoal');
    P = window.__heroPts; await new Promise((r) => setTimeout(r, 1200));
    window.__heroApi.render(0.85, 10); window.ready = true;
  } catch (e) { window.bootError = String(e); }
})();
