// KMIDS HACK 2027 teaser v3. Slow, clean, AE-style eased. Pure function of frame f (0..599), 30 fps.
(function () {
  const W = 1080, H = 1350, D2R = Math.PI / 180;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (f, a, b) => clamp((f - a) / (b - a));
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  // cubic-bezier solver (x -> y), same curve definition as CSS / AE speed graph.
  function bez(x1, y1, x2, y2) {
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 12; i++) {
        const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x;
        const d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
        if (Math.abs(d) < 1e-6) break; t = clamp(t - cx / d);
      }
      return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
    };
  }
  const OUT = bez(0.16, 1, 0.3, 1);        // ease-out, long slow settle
  const IO = bez(0.65, 0, 0.35, 1);        // ease-in-out
  const EASY = bez(0.33, 0, 0.67, 1);      // AE Easy Ease (33 % influence both sides)
  const IN = bez(0.55, 0, 1, 0.45);        // gentle ease-in for exits

  // ---------------------------------------------------------------- timing (frames)
  const T = {
    fadeIn: [0, 30],
    cs1: { start: 60, stag: 3, dur: 22, out: [172, 190] },        // COMING SOON (top)
    logo: { in: [190, 226] },                                       // logo stays to the end
    khk: { start: 208, stag: 2.5, dur: 22, out: [327, 343] },      // KMIDS HACK 2027
    med: { start: 346, stag: 2, dur: 22, out: [476, 492] },        // MedTech & Digital Health
    cs2: { start: 496, stag: 2.5, dur: 22 },                        // end COMING SOON, holds to 599
    hearts: [512, 572],
  };
  window.__T = T;

  const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.textContent = html; if (parent) parent.appendChild(e); return e; };
  const textRoot = document.getElementById('text');

  function line(text, top, size, spacing = 0) {
    const layer = el('div', 'layer', textRoot); layer.style.top = top + 'px';
    const row = el('div', 'row', layer);
    const chars = [...text].map((c) => { const s = el('span', 'ch', row, c); s.style.fontSize = size + 'px'; s.style.letterSpacing = spacing + 'px'; return s; });
    return { layer, row, chars };
  }
  // 3D flip on X per character: rotateX -90 -> 0 with ease-out, opacity in over the first 35 %.
  function flip(o, f, b) {
    o.chars.forEach((s, i) => {
      const k = clamp((f - b.start - i * b.stag) / b.dur);
      const e = OUT(k);
      s.style.transform = `rotateX(${(-90 * (1 - e)).toFixed(2)}deg)`;
      s.style.opacity = OUT(clamp(k / 0.35)).toFixed(3);
    });
    let a = 1, y = 0;
    if (b.out) { const u = IN(prog(f, b.out[0], b.out[1])); a = 1 - u; y = -14 * u; }
    o.layer.style.opacity = a; o.layer.style.transform = `translateY(${y}px)`;
    o.layer.style.display = f >= b.start && a > 0.001 ? 'flex' : 'none';
  }
  const doneAt = (b, n) => Math.ceil(b.start + (n - 1) * b.stag + b.dur);

  // ---------------------------------------------------------------- layers
  const L = {};
  L.cs1 = line('COMING SOON', 280, 300, 7);
  const LOGO_W = 430, LOGO_H = LOGO_W * 200 / 477, LOGO_TOP = 200;
  L.logo = el('img', '', textRoot); L.logo.src = '/brand/hack-logo-white.png';
  L.logo.style.cssText = `position:absolute;left:${(W - LOGO_W) / 2}px;top:${LOGO_TOP}px;width:${LOGO_W}px;height:${LOGO_H}px;transform-origin:50% 50%`;
  L.khk = line('KMIDS HACK 2027', 415, 178, 4);
  L.med = line('MedTech & Digital Health', 423, 156, 2);
  L.cs2 = line('COMING SOON', 411, 236, 6);
  T.done = { cs1: doneAt(T.cs1, 11), khk: doneAt(T.khk, 15), med: doneAt(T.med, 24), cs2: doneAt(T.cs2, 11) };

  const NS = 'http://www.w3.org/2000/svg';
  const HEARTS = [
    { a: -160, r: 1.0, s: 0.9 }, { a: -120, r: 0.8, s: 0.7 }, { a: -60, r: 0.85, s: 0.75 }, { a: -20, r: 1.0, s: 0.9 },
    { a: 160, r: 0.95, s: 0.65 }, { a: 25, r: 0.95, s: 0.65 }, { a: 95, r: 0.7, s: 0.55 },
  ];
  L.hearts = HEARTS.map(() => { const h = document.createElementNS(NS, 'svg'); h.setAttribute('viewBox', '-12 -12 24 24'); h.style.cssText = 'position:absolute;left:0;top:0;width:64px;height:64px;overflow:visible'; h.innerHTML = '<path d="M0 8 C-12 0 -9 -10 0 -4 C9 -10 12 0 0 8Z" fill="#e0457b" stroke="#12183a" stroke-width="1.6" stroke-linejoin="round"/>'; textRoot.appendChild(h); return h; });

  // ---------------------------------------------------------------- post
  const post = document.getElementById('post'), px = post.getContext('2d');
  const top = document.getElementById('top'), tx = top.getContext('2d');
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const [Bc, bx] = mk(W, H), [Sm, sx] = mk(W / 4, H / 4);
  const vig = document.getElementById('vig');

  // ---------------------------------------------------------------- camera: one continuous slow move
  let P = null; const V = () => new P.CENTRE.constructor();
  let CEN;
  function orbit(target, yawDeg, pitchDeg, dist) {
    const y = yawDeg * D2R, p = pitchDeg * D2R;
    return { pos: V().set(target.x + dist * Math.sin(y) * Math.cos(p), target.y + dist * Math.sin(p), target.z + dist * Math.cos(y) * Math.cos(p)), look: target.clone() };
  }
  // Reference-style travel (see TIMING.md): high wide -> level frontal -> straight push into the middle CRT,
  // slide right over EQ screen / printer, cross to the desk CRT, then ease back to a wide hero. One continuous
  // Catmull-Rom path; time inside each segment is a blend of linear and Easy Ease so the camera slows near each
  // key (AE-style) but never stops dead, except at the very start and end.
  let KEYS = null;
  function buildKeys() {
    const C = (x, y, z) => P.cabinet.localToWorld(V().set(x, y, z));
    const D = (x, y, z) => P.desk.localToWorld(V().set(x, y, z));
    const wide = (yaw, pitch, dist, ty) => orbit(V().set(CEN.x + 0.4, CEN.y + ty, CEN.z), yaw, pitch, dist);
    const k = (f, o) => ({ f, pos: o.pos, look: o.look });
    KEYS = [
      k(0, wide(20, 22, 16.5, 1.4)),                                    // high three-quarter wide (ref opening)
      k(110, wide(4, 12, 13.5, 1.45)),                                  // level, frontal
      k(200, { pos: C(-0.1, 2.35, 6.2), look: C(0.0, 2.75, 0.4) }),       // push into middle CRT, keypad foreground
      k(265, { pos: C(0.0, 2.2, 4.6), look: C(0.0, 2.65, 0.4) }),      // close on the HACK screen
      k(340, { pos: C(0.85, 2.2, 4.3), look: C(0.95, 2.5, 0.4) }),      // slide right: EQ screen, toggles, printer
      k(410, { pos: D(1.3, 2.75, 3.6), look: D(0.1, 2.35, 0.1) }),    // cross to the desk CRT with crest
      k(470, { pos: D(0.8, 2.55, 2.9), look: D(0.08, 2.3, 0.12) }),   // gentle push on crest and keyboard
      k(560, wide(-6, 11, 13.6, 1.5)),                                  // ease back to the hero wide
      k(599, wide(-9, 11, 13.9, 1.5)),
    ];
  }
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return V().set(0, 0, 0).addScaledVector(p1, 2).addScaledVector(p2.clone().sub(p0), t)
      .addScaledVector(p0.clone().multiplyScalar(2).sub(p1.clone().multiplyScalar(5)).add(p2.clone().multiplyScalar(4)).sub(p3), t2)
      .addScaledVector(p1.clone().multiplyScalar(3).sub(p0).sub(p2.clone().multiplyScalar(3)).add(p3), t3).multiplyScalar(0.5);
  };
  function shotAt(f) {
    if (!KEYS) buildKeys();
    let i = 0; while (i < KEYS.length - 2 && f >= KEYS[i + 1].f) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const lt = clamp((f - a.f) / (b.f - a.f));
    let t = lerp(lt, EASY(lt), 0.65);
    if (i === 0) t = IO(lt);                                   // start from rest
    if (i === KEYS.length - 2) t = OUT(lt);                    // settle at the end
    const g = (j) => KEYS[clamp(j, 0, KEYS.length - 1)];
    return { pos: cr(g(i - 1).pos, a.pos, b.pos, g(i + 2).pos, t), look: cr(g(i - 1).look, a.look, b.look, g(i + 2).look, t), fov: 30 };
  }
  let camState = null;
  window.__heroHook = (camera) => {
    if (!camState) return;
    camera.fov = camState.fov; camera.position.copy(camState.pos); camera.up.set(0, 1, 0);
    camera.lookAt(camState.look); camera.updateProjectionMatrix();
  };

  // Hide the "C:" face on the desk CRT side panel (shared pad texture): plain dark glass with a soft teal pulse line.
  function blankPad() {
    const s = P.S && P.S.pad; if (!s) return;
    const c = s.ctx, w = s.w, h = s.h;
    c.fillStyle = '#14203f'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(47,196,182,.55)'; c.lineWidth = 5; c.beginPath();
    c.moveTo(w * 0.1, h * 0.55); c.lineTo(w * 0.4, h * 0.55); c.lineTo(w * 0.47, h * 0.3); c.lineTo(w * 0.55, h * 0.75); c.lineTo(w * 0.6, h * 0.55); c.lineTo(w * 0.9, h * 0.55); c.stroke();
    s.tex.needsUpdate = true;
  }

  function texts(f) {
    flip(L.cs1, f, T.cs1);
    // logo: opacity + very small scale settle + blur clear, white glow only. No recolour, no distortion (uniform scale).
    const lk = OUT(prog(f, T.logo.in[0], T.logo.in[1]));
    L.logo.style.display = f >= T.logo.in[0] ? 'block' : 'none';
    L.logo.style.opacity = lk;
    L.logo.style.transform = `translateY(${lerp(18, 0, lk)}px) scale(${lerp(0.96, 1, lk)})`;
    L.logo.style.filter = `blur(${(5 * (1 - lk)).toFixed(2)}px) drop-shadow(0 5px 0 rgba(18,24,58,.9)) drop-shadow(0 0 ${lerp(6, 20, lk)}px rgba(255,255,255,${(0.45 * lk).toFixed(3)}))`;
    flip(L.khk, f, T.khk);
    flip(L.med, f, T.med);
    flip(L.cs2, f, T.cs2);
    // hearts: compact, slow ease-out burst around the end line, then a gentle float.
    const hk = OUT(prog(f, T.hearts[0], T.hearts[1]));
    const cx = 540, cy = 411 + 105;
    L.hearts.forEach((h, i) => {
      const o = HEARTS[i], a = o.a * D2R;
      const r = lerp(40, 360 * o.r, hk);
      const bob = 5 * Math.sin((f - T.hearts[0]) * 0.06 + i * 1.7) * hk;
      h.style.display = f >= T.hearts[0] ? 'block' : 'none';
      h.style.opacity = OUT(prog(f, T.hearts[0], T.hearts[0] + 18)) * 0.95;
      h.style.transform = `translate(${cx + Math.cos(a) * r - 32}px,${cy + Math.sin(a) * r * 0.55 - 32 + bob}px) rotate(${(o.a > -90 && o.a < 90 ? 1 : -1) * 12 * hk}deg) scale(${lerp(0.3, o.s, hk)})`;
    });
  }

  window.renderFrame = function (f) {
    const api = window.__heroApi;
    camState = shotAt(f);
    blankPad();
    api.render(0.85, 10 + f / 30);
    const gl = P.renderer.domElement;
    // mild depth of field (soft global), clears slowly at the open
    const dof = lerp(3.5, 1.1, OUT(prog(f, 0, 70)));
    bx.save(); bx.filter = `blur(${dof.toFixed(2)}px)`; bx.drawImage(gl, 0, 0, W, H); bx.restore();
    // light bloom
    sx.clearRect(0, 0, W / 4, H / 4); sx.filter = 'brightness(1.05) contrast(2) blur(6px)'; sx.drawImage(Bc, 0, 0, W / 4, H / 4); sx.filter = 'none';
    bx.save(); bx.globalCompositeOperation = 'screen'; bx.globalAlpha = 0.22; bx.drawImage(Sm, 0, 0, W, H); bx.restore();
    // slight darkening behind the top text zone for legibility (navy, soft)
    const gr = bx.createLinearGradient(0, 0, 0, 720); gr.addColorStop(0, 'rgba(13,19,48,.45)'); gr.addColorStop(1, 'rgba(13,19,48,0)');
    bx.fillStyle = gr; bx.fillRect(0, 0, W, 720);
    px.drawImage(Bc, 0, 0);
    texts(f);
    vig.style.background = 'radial-gradient(ellipse 80% 75% at 50% 50%, rgba(13,19,48,0) 55%, rgba(13,19,48,.18) 85%, rgba(13,19,48,.32) 100%)';
    tx.clearRect(0, 0, W, H);
    const fi = OUT(prog(f, T.fadeIn[0], T.fadeIn[1]));
    if (fi < 1) { tx.fillStyle = `rgba(31,42,79,${1 - fi})`; tx.fillRect(0, 0, W, H); }
    document.getElementById('top').style.zIndex = 10; textRoot.style.zIndex = 1;
  };

  async function boot() {
    for (let i = 0; i < 400 && !(window.__heroApi && window.__heroPts); i++) await new Promise((r) => setTimeout(r, 50));
    if (!window.__heroApi) throw new Error('scene did not start ' + (window.__heroFail ? '(webgl fail)' : ''));
    await document.fonts.load('700 100px Humane'); await document.fonts.load('700 40px MNCharcoal'); await document.fonts.ready;
    await L.logo.decode();
    P = window.__heroPts; CEN = P.CENTRE.clone();
    await new Promise((r) => setTimeout(r, 500));
    window.__heroApi.render(0.85, 10);
    window.ready = true;
  }
  boot().catch((e) => { window.bootError = String(e); });
})();
