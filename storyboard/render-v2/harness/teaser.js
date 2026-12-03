// KMIDS HACK 2027 teaser v2 draft. Everything is a pure function of the frame number f (0..299).
(function () {
  const W = 1080, H = 1350;
  const D2R = Math.PI / 180;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (f, a, b) => clamp((f - a) / (b - a));
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  function bez(x1, y1, x2, y2) {
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) {
        const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x;
        const d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
        if (Math.abs(d) < 1e-6) break; t = clamp(t - cx / d);
      }
      return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
    };
  }
  const BACK = bez(0.34, 1.56, 0.64, 1), BACKBIG = bez(0.3, 1.9, 0.55, 1), EXPO = bez(0.16, 1, 0.3, 1), SNAPIN = bez(0.7, 0, 0.84, 0);
  const COIN = bez(0.45, 0, 0.2, 1);
  // Spring 220/14/1, t in frames.
  const spring = (tf) => {
    if (tf <= 0) return 0; const t = tf / 30, w0 = Math.sqrt(220), z = 14 / (2 * w0), wd = w0 * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
  };
  const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
  const textRoot = document.getElementById('text');

  // ---------------------------------------------------------------- title glyph builder (title recipe, section 5)
  function extShadow(front, back, n) {
    const out = [];
    const c = (k) => { const a = parseInt(front.slice(1), 16), b = parseInt(back.slice(1), 16); const m = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k)); const dark = k > 0.8 ? 0.8 : 1; return `rgb(${m(16) * dark | 0},${m(8) * dark | 0},${m(0) * dark | 0})`; };
    for (let i = 1; i <= n; i++) out.push(`${i}px ${i}px 0 ${c(i / n)}`);
    out.push(`${n + 2}px ${n + 2}px 0 #12183a`);
    return out;
  }
  const STY = {
    kmids: { face: 'linear-gradient(#fff 0%,#fff4e0 50%,#e7dcef 100%)', ext: extShadow('#cfc4e6', '#2a3470', 14).concat(['0 8px 6px rgba(13,19,48,.55)', '0 24px 40px rgba(13,19,48,.35)', '0 0 30px rgba(255,244,224,.15)']) },
    hack: { face: 'linear-gradient(#ff8fbd 0%,#e0457b 52%,#c2346a 100%)', ext: extShadow('#b02a5f', '#7a1240', 14).concat(['0 8px 6px rgba(13,19,48,.55)', '0 24px 40px rgba(13,19,48,.35)', '0 0 60px rgba(224,69,123,.55)']) },
  };
  function titleWord(text, kind, size, parent) {
    const w = el('div', 'word ' + kind, parent);
    const chars = [];
    for (const c of text) {
      const ch = el('span', 'ch', w);
      ch.style.fontSize = size + 'px';
      const ext = el('span', 'ext', ch, c); ext.style.textShadow = STY[kind].ext.join(',');
      const rim = el('span', 'rim', ch, c);
      const face = el('span', 'face', ch, c);
      chars.push({ ch, face, rim, ext, c });
    }
    return { w, chars };
  }
  function setFace(o, kind, sweepX) {
    // gloss band + specular sweep (sweepX in px relative to the glyph, null = off)
    const gloss = 'linear-gradient(rgba(255,255,255,.25) 0 45%,rgba(255,255,255,0) 46%)';
    const halftone = 'radial-gradient(circle,rgba(13,19,48,.05) 1px,transparent 1.4px) 0 0/4px 4px';
    const sweep = sweepX == null ? '' : `linear-gradient(115deg,transparent ${sweepX - 30}px,rgba(255,255,255,.7) ${sweepX}px,transparent ${sweepX + 30}px),`;
    o.face.style.backgroundImage = `${sweep}${gloss},${STY[kind].face}`;
  }

  // ---------------------------------------------------------------- layers
  const L = {};
  // T6 curtain: COMING / SOON (shot 1)
  L.curtain = el('div', 'layer', textRoot); L.curtain.style.top = '250px'; L.curtain.style.flexDirection = 'column'; L.curtain.style.alignItems = 'center';
  L.cwin = [0, 1].map(() => { const win = el('div', '', L.curtain); win.style.cssText = 'overflow:hidden;perspective:900px;padding:20px 40px 30px;-webkit-mask-image:linear-gradient(transparent 0,#000 6px)'; return win; });
  L.cw1 = titleWord('COMING', 'kmids', 300, L.cwin[0]); L.cw2 = titleWord('SOON', 'hack', 300, L.cwin[1]);
  [L.cw1, L.cw2].forEach((o) => { o.w.style.transformOrigin = '50% 100%'; o.chars.forEach((c, i) => setFace(c, o === L.cw1 ? 'kmids' : 'hack', null)); });

  // T3 slot flip: MedTech / & Digital Health (desk shot)
  L.slot = el('div', 'layer', textRoot); L.slot.style.top = '190px'; L.slot.style.flexDirection = 'column'; L.slot.style.alignItems = 'center'; L.slot.style.gap = '14px';
  const GLY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&#+';
  L.slotRows = ['MedTech', '& Digital Health'].map((txt) => {
    const row = el('div', 'word', L.slot);
    return [...txt].map((c) => {
      const fl = el('div', 'flap' + (c === ' ' ? ' sp' : ''), row);
      const mk = (cls) => el('div', 'h ' + cls, fl);
      const o = { fl, c, top: mk('t'), bot: mk('b'), ftop: mk('t'), fbot: mk('b') };
      el('div', 'line', fl);
      return o;
    });
  });

  // T5 kicker
  L.kick = el('div', 'layer kick', textRoot); L.kick.style.top = '1000px';
  L.kickChars = [...'KMIDS HACK 2027'].map((c) => el('span', '', L.kick, c));

  // Title
  L.title = el('div', 'layer', textRoot); L.title.style.top = '140px'; L.title.style.flexDirection = 'column'; L.title.style.alignItems = 'center';
  L.km = titleWord('KMIDS', 'kmids', 430, L.title);
  L.hk = titleWord('HACK', 'hack', 430, L.title); L.hk.w.style.marginTop = '-30px';
  L.pillWrap = el('div', '', L.title); L.pillWrap.style.cssText = 'margin-top:26px;transform-style:preserve-3d;position:relative';
  L.pill = el('div', 'pill', L.pillWrap);
  L.pillDigits = [...'2027'].map((c) => el('span', '', L.pill, c));
  L.sparks = [...Array(8)].map(() => { const s = el('div', '', L.pillWrap); s.style.cssText = 'position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px;background:#fff4e0;clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);'; return s; });
  L.chipWrap = el('div', '', L.title); L.chipWrap.style.cssText = 'margin-top:40px;height:80px;display:flex;justify-content:center';
  L.chip = el('div', 'chip', L.chipWrap);
  L.chipChars = [...'MedTech & Digital Health'].map((c) => el('span', '', L.chip, c));
  L.caret = el('span', 'caret', L.chip);

  // Logo (L1 scribble, L3 stamp) as SVG
  const NS = 'http://www.w3.org/2000/svg';
  L.logoSvg = document.createElementNS(NS, 'svg'); L.logoSvg.setAttribute('width', W); L.logoSvg.setAttribute('height', H);
  L.logoSvg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
  textRoot.appendChild(L.logoSvg);
  const LW = 780, LH = LW * 200 / 477;
  // scribble path: zigzag passes across the logo box (in logo-local coords)
  const zz = []; const passes = 9;
  for (let i = 0; i <= passes; i++) { const y = -10 + (LH + 20) * i / passes; zz.push(i % 2 ? `${LW + 30},${y + 14}` : `-30,${y}`); }
  const ZZ = zz.join(' ');
  L.logoSvg.innerHTML = `
    <defs>
      <filter id="pinkify"><feColorMatrix type="matrix" values="0 0 0 0 0.88  0 0 0 0 0.27  0 0 0 0 0.48  0 0 0 1 0"/></filter>
      <filter id="navyify"><feColorMatrix type="matrix" values="0 0 0 0 0.07  0 0 0 0 0.09  0 0 0 0 0.23  0 0 0 1 0"/></filter>
      <mask id="scrib" maskUnits="userSpaceOnUse" x="-200" y="-200" width="1400" height="800"><polyline id="zzm" points="${ZZ}" fill="none" stroke="#fff" stroke-width="${(LH + 20) / passes * 1.45}" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></mask>
      <mask id="logoA" maskUnits="userSpaceOnUse" x="-200" y="-200" width="1400" height="800"><image href="/brand/hack-logo-white.png" width="${LW}" height="${LH}"/></mask>
    </defs>
    <g id="logoG">
      <image id="logoShadow" href="/brand/hack-logo-white.png" width="${LW}" height="${LH}" filter="url(#pinkify)" x="12" y="14"/>
      <image id="logoNavy" href="/brand/hack-logo-white.png" width="${LW}" height="${LH}" filter="url(#navyify)" x="4" y="5"/>
      <g mask="url(#scrib)"><image href="/brand/hack-logo-white.png" width="${LW}" height="${LH}"/></g>
      <g mask="url(#logoA)"><polyline id="zzw" points="${ZZ}" fill="none" stroke="#e0457b" stroke-width="${(LH + 20) / passes * 1.45}" stroke-linecap="round" pathLength="1"/></g>
      <circle id="ink" cx="${LW / 2}" cy="${LH / 2}" r="0" fill="none" stroke="#e0457b" stroke-width="10"/>
    </g>`;
  L.logoG = L.logoSvg.querySelector('#logoG');
  L.zzm = L.logoSvg.querySelector('#zzm'); L.zzw = L.logoSvg.querySelector('#zzw');
  L.logoShadow = L.logoSvg.querySelector('#logoShadow'); L.logoNavy = L.logoSvg.querySelector('#logoNavy'); L.ink = L.logoSvg.querySelector('#ink');

  // End: COMING SOON (T4) + lockup + hearts
  L.end = el('div', 'layer', textRoot); L.end.style.top = '690px'; L.end.style.flexDirection = 'column'; L.end.style.alignItems = 'center';
  const endRow = el('div', 'word', L.end); endRow.style.gap = '34px';
  L.endW = [titleWord('COMING', 'kmids', 250, endRow), titleWord('SOON', 'hack', 250, endRow)];
  L.endChars = L.endW.flatMap((o, wi) => o.chars.map((c) => (setFace(c, wi ? 'hack' : 'kmids', null), c)));
  L.lock = el('div', '', L.end); L.lock.style.cssText = 'margin-top:26px;font-family:MNCharcoal;font-weight:700;font-size:46px;color:#fff4e0;letter-spacing:2px;text-shadow:3px 3px 0 #12183a,0 0 20px rgba(224,69,123,.6)';
  L.lock.innerHTML = 'KMIDS HACK <span style="background:#e0457b;border-radius:999px;padding:2px 18px;box-shadow:0 0 0 3px #12183a">2027</span>';
  L.hearts = [...Array(10)].map(() => { const h = document.createElementNS(NS, 'svg'); h.setAttribute('viewBox', '-12 -12 24 24'); h.style.cssText = 'position:absolute;left:0;top:0;width:44px;height:44px;overflow:visible'; h.innerHTML = '<path d="M0 8 C-12 0 -9 -10 0 -4 C9 -10 12 0 0 8Z" fill="#e0457b" stroke="#12183a" stroke-width="1.5"/>'; textRoot.appendChild(h); return h; });

  // ---------------------------------------------------------------- post canvases
  const post = document.getElementById('post'), px = post.getContext('2d');
  const top = document.getElementById('top'), tx = top.getContext('2d');
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const [A, ax] = mk(W, H), [Bc, bx] = mk(W, H), [Sm, sx] = mk(W / 4, H / 4), [Hf, hx] = mk(W / 2, H / 2), [Sil, silx] = mk(W, H);
  const [Rc, rx] = mk(W, H), [Gc, gx] = mk(W, H), [Bl, blx] = mk(W, H);
  const grain = document.getElementById('grain'), grx = grain.getContext('2d');
  const grainImgs = [...Array(6)].map((_, k) => { const id = grx.createImageData(540, 675); for (let i = 0; i < id.data.length; i += 4) { const v = hash(i * 0.013 + k * 91.7) * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } return id; });
  const vig = document.getElementById('vig'), hue = document.getElementById('hue');

  // ---------------------------------------------------------------- camera plan (section 7)
  let P = null; const V = () => new P.CENTRE.constructor();
  let DESK, MIDP, CEN, NYAW;
  function orbit(target, yawDeg, pitchDeg, dist) {
    const y = yawDeg * D2R, p = pitchDeg * D2R;
    return { pos: V().set(target.x + dist * Math.sin(y) * Math.cos(p), target.y + dist * Math.sin(p), target.z + dist * Math.cos(y) * Math.cos(p)), look: target.clone() };
  }
  const off = (v, x, y, z) => V().set(v.x + x, v.y + y, v.z + z);
  function shotAt(f) {
    // returns {pos, look, roll, fov}
    if (f < 56) {
      const k = EXPO(prog(f, 15, 44));
      const yaw = f < 15 ? 30 : lerp(28, 0, k) + 6 * prog(f, 44, 56) + 2 * EXPO(prog(f, 52, 56));
      const roll = f < 12 ? 12 : f < 15 ? 10 : lerp(10, 0, k);
      const pitch = f < 15 ? 24 : lerp(20, 11, k);
      const tgt = off(CEN, 0.2 * prog(f, 44, 56), lerp(0.9, 0.5, k), 0);
      const o = orbit(tgt, yaw, pitch, 11.5);
      // whip out (X1): roll to 18, truck right
      const wk = SNAPIN(prog(f, 53, 59.5));
      o.pos.x += 4.5 * wk; o.look.x += 4.5 * wk;
      return { ...o, roll: roll + 18 * wk, fov: 30 };
    }
    if (f < 98) {
      const k = EXPO(prog(f, 60, 104));
      const arrive = 1 - EXPO(prog(f, 59, 65));
      const tgt = off(DESK, -0.05 - 1.6 * arrive, 0.05, 0);
      const o = orbit(tgt, NYAW + lerp(-16, 2, k), lerp(9, 6, k), lerp(3.6, 2.5, k));
      return { ...o, roll: -8 * arrive + Math.sin(f * 0.15) * 0.6, fov: 30 };
    }
    if (f < 113) {
      // X2 fly into the middle CRT: blend from desk framing into the cabinet screen, accelerating.
      const k = prog(f, 98, 112.5); const kk = k * k * k;
      const from = shotAt(97.999);
      const o = orbit(MIDP, NYAW + 4 * (1 - k), 2, lerp(3.8, 0.42, Math.pow(k, 0.7)));
      const b = clamp(k * 2.2);
      return { pos: from.pos.clone().lerp(o.pos, b * 0.5 + kk * 0.5), look: from.look.clone().lerp(o.look, clamp(k * 3)), roll: lerp(from.roll, 3, k), fov: 30 };
    }
    if (f < 135) {
      const k = EXPO(prog(f, 113, 134));
      const o = orbit(MIDP, NYAW + 10 * (1 - k) - 4, lerp(1, 6, k), lerp(0.55, 4.2, k));
      return { ...o, roll: lerp(-4, 0, k), fov: 30 };
    }
    if (f < 225) {
      const k = EXPO(prog(f, 135, 180));
      let yaw = lerp(-22, 10, k) + 6 * prog(f, 180, 224);
      yaw += 6 * EXPO(prog(f, 210, 224));
      const dist = lerp(12, 10.8, prog(f, 135, 224));
      const tgt = off(CEN, 0.6 * prog(f, 180, 224), 1.0, 0);
      const o = orbit(tgt, yaw, 9, dist);
      return { ...o, roll: f >= 180 ? 2 * Math.sin((f - 180) * 0.09) : lerp(-3, 0, k), fov: 30 };
    }
    if (f < 255) {
      const k = prog(f, 225, 254);
      const o = orbit(off(CEN, 0, 1.0, 0), lerp(22, 32, EXPO(k)), 8, lerp(12, 11.4, k));
      return { ...o, roll: lerp(1.5, -1, k), fov: 30 };
    }
    const k = EXPO(prog(f, 255, 299));
    const v = prog(f, 260, 280);
    const o = orbit(off(CEN, 0, lerp(1.0, 1.5, k), 0), lerp(32, 44, k), lerp(8, 13, k), lerp(11.4, 12.6, k) + 1.4 * v);
    return { ...o, roll: lerp(-1, 0, k), fov: lerp(30, 34, v) };
  }

  let camState = null, silMode = false;
  window.__heroHook = (camera) => {
    if (!camState) return;
    camera.fov = camState.fov; camera.position.copy(camState.pos); camera.up.set(0, 1, 0);
    camera.lookAt(camState.look); camera.rotateZ(camState.roll * D2R); camera.updateProjectionMatrix();
    const sc = P.scene;
    if (silMode) {
      sc.overrideMaterial = P.silMat; P.wall.visible = P.floor.visible = P.floaters.group.visible = false;
      P.renderer.setClearColor(0xefe6d2); sc.environment = null;
    } else {
      sc.overrideMaterial = null; P.wall.visible = P.floor.visible = P.floaters.group.visible = true;
      P.renderer.setClearColor(0x1f2a4f); sc.environment = P.env;
    }
  };

  // ---------------------------------------------------------------- per-frame helpers
  const beatKick = (f) => { if (f < 12) return 0; const k = (f - 12) % 15; const kk = (f % 15); const d = Math.min(k, kk); return d < 3 ? 1 - EXPO(d / 3) : 0; };
  function blurInto(ctx, src, b) {
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    if (b < 1.2) { ctx.filter = b > 0.3 ? `blur(${b}px)` : 'none'; ctx.drawImage(src, 0, 0, W, H); }
    else { hx.clearRect(0, 0, W / 2, H / 2); hx.filter = `blur(${b / 2}px)`; hx.drawImage(src, -8, -8, W / 2 + 16, H / 2 + 16); hx.filter = 'none'; ctx.filter = 'none'; ctx.drawImage(Hf, 0, 0, W, H); }
    ctx.restore();
  }
  function chroma(ctx, src, d) {
    // radial chromatic aberration by channel split, scaled from the centre
    const ch = (c, x, col) => { x.globalCompositeOperation = 'source-over'; x.fillStyle = col; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'multiply'; x.drawImage(src, 0, 0); };
    ch(Rc, rx, '#f00'); ch(Gc, gx, '#0f0'); ch(Bl, blx, '#00f');
    ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
    const s = d / 540;
    ctx.drawImage(Rc, -W * s / 2, -H * s / 2, W * (1 + s), H * (1 + s));
    ctx.drawImage(Gc, 0, 0);
    ctx.drawImage(Bl, W * s / 2, H * s / 2, W * (1 - s), H * (1 - s));
    ctx.restore();
  }

  function frameFx(f) {
    // all scalar finishing parameters for frame f
    let dof = 2, exposure = 1, bloom = 0.35, vign = 0.35, whip = 0, whipAng = 0, white = 0, ca = 0.8 + 9 * beatKick(f), glitch = 0, zoomBlur = 0, shake = 0;
    if (f < 12) { dof = 14; exposure = lerp(0, 0.4, prog(f, 0, 11)); }
    else if (f < 15) { dof = 1; exposure = f === 12 ? 1.35 : 1; ca = 10; }
    else if (f < 56) dof = lerp(7, 1.5, EXPO(prog(f, 15, 40)));
    if (f >= 53 && f < 60) { whip = 160 * SNAPIN(prog(f, 53, 59)); whipAng = 18; }
    if (f === 59) whip = 200;
    if (f >= 60 && f < 66) { whip = 90 * (1 - EXPO(prog(f, 60, 65))); whipAng = -8; }
    if (f >= 60 && f < 98) dof = f < 90 ? lerp(5, 2, EXPO(prog(f, 66, 90))) : 2;
    if (f >= 98 && f < 113) { const k = prog(f, 98, 112); bloom = lerp(0.35, 1.2, k * k); vign = lerp(0.35, 0.55, k); white = clamp((f - 106) / 6); dof = 2 + 6 * k * k; }
    if (f >= 108 && f <= 112) { glitch = f <= 110 ? 1 : 0.5; ca = 8; }
    if (f >= 113 && f < 135) { white = 1 - EXPO(prog(f, 113, 120)); dof = lerp(14, 2.5, EXPO(prog(f, 112, 125))); bloom = lerp(1.1, 0.4, prog(f, 113, 125)); }
    if (f >= 135 && f < 225) { dof = 6; if (f >= 190 && f < 205) dof = lerp(6, 2, EXPO(prog(f, 190, 197))); if (f >= 205) dof = lerp(2, 6, EXPO(prog(f, 205, 215))); }
    if (f >= 150 && f < 154) shake = 8 * Math.pow(0.4, f - 150);
    if (f >= 225 && f < 255) dof = 10;
    if (f >= 255) dof = 6;
    if (f >= 270 && f < 274) shake = 14 * Math.pow(0.4, f - 270);
    if (f >= 285) { const k = prog(f, 285, 293); zoomBlur = 40 * k; vign = 0.55; }
    return { dof, exposure, bloom, vign, whip, whipAng, white, ca, glitch, zoomBlur, shake };
  }

  // ---------------------------------------------------------------- text animation per frame
  const jit = (i, s) => (hash(i * 7.3 + s) - 0.5);
  function T1(chars, f, start, opts = {}) {
    chars.forEach((o, i) => {
      const t = f - (start + i * 2 + jit(i, 1));
      const k = clamp(t / 16);
      let rx;
      if (k < 0.6) rx = lerp(-95, 14, BACK(k / 0.6) > 1 ? 1 : EXPO(k / 0.6)); else if (k < 0.8) rx = lerp(14, -4, EXPO((k - 0.6) / 0.2)); else rx = lerp(-4, 0, EXPO((k - 0.8) / 0.2));
      if (t < 0) rx = -95;
      const y = lerp(30, 0, EXPO(k)) + (t < 0 ? 30 : 0);
      const op = clamp(t / 3);
      const vel = Math.abs(t > 0 && t < 10 ? 109 / 10 : 0);
      o.ch.style.transform = `translateY(${y}px) rotateX(${rx}deg)`;
      o.ch.style.opacity = op;
      o.ext.style.transform = `translateZ(${-14 * k}px)`;
      o.ch.style.filter = t > 0 && t < 9 ? `blur(${(vel * 0.25).toFixed(1)}px)` : 'none';
    });
  }
  function T4(chars, f, start, beats) {
    chars.forEach((o, i) => {
      const t = f - (start + i * 1.5 + (i % 2 ? 0.5 : 0) + jit(i, 4) * 0.5);
      const s = spring(t);
      const y = lerp(70, 0, s);
      const sy = t < 2 ? 0.65 : t < 6 ? lerp(1.15, 1, (t - 2) / 4) + (1 - s) * 0.2 : 1 + (1 - s) * 0.3;
      const rz = (hash(i * 3.3 + 9) * 16 - 8) * (1 - s);
      let hop = 0; for (const b of beats) { const u = f - b - i * 0.5; if (u >= 0 && u < 6) hop = Math.max(hop, 6 * Math.sin(Math.PI * u / 6)); }
      o.ch.style.transform = `translateY(${y - hop}px) scaleY(${sy}) rotateZ(${rz}deg)`;
      o.ch.style.opacity = clamp(t / 2);
    });
  }

  function texts(f) {
    // T6 curtain COMING / SOON f15-55
    const cOn = f >= 15 && f < 59;
    L.curtain.style.display = cOn ? 'flex' : 'none';
    if (cOn) {
      [L.cw1, L.cw2].forEach((o, li) => {
        const t = f - (16 + li * 4); const k = clamp(t / 14); const e = EXPO(k);
        const over = k > 0.7 ? -3 * Math.sin(Math.PI * (k - 0.7) / 0.3) : 0;
        let ty = lerp(110, 0, e) + over, rx = lerp(-70, 0, e);
        const ex = SNAPIN(prog(f, 52 + li, 58));
        ty -= 120 * ex; rx += 80 * ex;
        o.w.style.transform = `translateY(${ty}%) rotateX(${rx}deg)`;
        o.w.style.filter = (t > 0 && t < 8) || ex > 0.05 ? `blur(${(3 * (1 - k) + 8 * ex).toFixed(1)}px)` : 'none';
        // SOON hop at beat f45
        o.chars.forEach((c, i) => { const u = f - 45 - i; c.ch.style.transform = li === 1 && u >= 0 && u < 6 ? `translateY(${-14 * Math.sin(Math.PI * u / 6)}px) scaleY(${1 + 0.06 * Math.sin(Math.PI * u / 6)})` : ''; });
        const sw = f >= 34 && f < 46 ? (f - 34) / 10 : null;
        o.chars.forEach((c, i) => setFace(c, li ? 'hack' : 'kmids', sw == null ? null : sw * 700 - i * 110));
      });
    }
    // T3 slot flip f68-104
    const sOn = f >= 66 && f < 100;
    L.slot.style.display = sOn ? 'flex' : 'none';
    if (sOn) {
      L.slot.style.transform = `translateZ(0) rotateY(${lerp(10, -6, prog(f, 66, 100))}deg)`;
      L.slot.style.opacity = 1 - prog(f, 96, 99);
      L.slotRows.forEach((row, ri) => row.forEach((o, i) => {
        if (o.c === ' ') return;
        const t0 = (ri ? 80 : 68) + i * 3 * (ri ? 0.75 : 1) + jit(i, ri) * 0.5;
        const t = f - t0;
        const states = [...Array(3)].map((_, s) => GLY[Math.floor(hash(i * 13 + s * 7 + ri * 31) * GLY.length)]).concat([o.c]);
        const si = clamp(Math.floor(t / 3), -1, 3);
        const ph = clamp((t - Math.max(0, si) * 3) / 3);
        const cur = si < 0 ? '' : states[si], prev = si <= 0 ? '' : states[si - 1];
        o.fl.style.opacity = t < 0 ? 0 : 1;
        o.top.textContent = cur; o.bot.textContent = prev; o.ftop.textContent = prev; o.fbot.textContent = cur;
        const done = si >= 3 && ph >= 1;
        o.ftop.style.transform = `rotateX(${done ? -90 : -90 * clamp(ph * 2)}deg)`;
        o.fbot.style.transform = `rotateX(${done ? 0 : 90 * (1 - clamp(ph * 2 - 1))}deg)`;
        o.ftop.style.filter = `brightness(${1 - 0.2 * clamp(ph * 2)})`;
        if (done) { o.bot.textContent = cur; }
      }));
    }
    // T5 kicker f112-134
    const kOn = f >= 112 && f < 140;
    L.kick.style.display = kOn ? 'flex' : 'none';
    if (kOn) {
      L.kick.style.opacity = 1 - prog(f, 134, 139);
      L.kickChars.forEach((s, i) => {
        const c = 'KMIDS HACK 2027'[i]; const lock = 112 + 8 + 2 * i * 0.5; const t = f - (lock - 6);
        if (c === ' ') return;
        if (t < 0) { s.style.opacity = 0; return; }
        s.style.opacity = 1;
        if (f < lock) { s.textContent = GLY[Math.floor(hash(i * 5 + Math.floor(f / 2)) * 26)]; s.style.textShadow = '0 0 10px #e0457b'; }
        else { s.textContent = c; const d = 4 * (1 - prog(f, lock, lock + 4)); const g = 1.2 - 0.2 * prog(f, lock, lock + 5); s.style.textShadow = `${d}px 0 0 rgba(255,40,80,.9),${-d}px 0 0 rgba(40,200,255,.9),0 0 ${14 * g}px rgba(224,69,123,${0.8 * g})`; }
      });
    }
    // Title f135-260
    const tOn = f >= 135 && f < 262;
    L.title.style.display = tOn ? 'flex' : 'none';
    if (tOn) {
      // whole title lives in the scene: slight counter-orbit yaw so it tracks the camera move
      const yaw = f < 225 ? lerp(14, -4, EXPO(prog(f, 135, 185))) + 3 * Math.sin((f - 180) * 0.05) : -4;
      const recede = EXPO(prog(f, 222, 236));
      const ex = SNAPIN(prog(f, 252, 261));
      L.title.style.transform = `translateZ(${-600 * recede - 400 * ex}px) rotateY(${yaw + 20 * recede}deg) rotateX(${4 * Math.sin(f * 0.04)}deg)`;
      L.title.style.filter = recede > 0.01 ? `blur(${(10 * recede).toFixed(1)}px) brightness(${1 - 0.35 * recede})` : `drop-shadow(1.5px 0 0 rgba(255,0,70,.35)) drop-shadow(-1.5px 0 0 rgba(0,220,255,.35))`;
      L.title.style.opacity = 1 - 0.55 * recede - ex * 0.45;
      T1(L.km.chars, f, 138);
      const sweep = f >= 170 && f < 182 ? (f - 170) / 10 : f >= 230 && f < 242 ? (f - 230) / 10 : null;
      L.km.chars.forEach((c, i) => setFace(c, 'kmids', sweep == null ? null : sweep * 760 - i * 130));
      // T2 HACK slam
      const t = f - 141; const k = clamp(t / 9);
      let z = lerp(-1400, 0, EXPO(k)), sc = lerp(1.8, 1, EXPO(k));
      if (t >= 9) { const u = clamp((t - 9) / 5); sc = 1 + 0.06 * Math.sin(Math.PI * u); }
      L.hk.w.style.transform = `translateZ(${z}px) scale(${sc})`;
      L.hk.w.style.opacity = clamp(t / 2);
      L.hk.w.style.filter = t < 9 ? `blur(${12 * (1 - k)}px)` : f === 150 ? 'brightness(2.2)' : 'none';
      L.hk.chars.forEach((c, i) => setFace(c, 'hack', sweep == null ? null : sweep * 760 - 150 - i * 140));
      // pill pop f165 + coin spin f196
      const pt = f - 165; const pk = clamp(pt / 10);
      L.pill.style.transform = `scale(${pt < 0 ? 0 : BACKBIG(pk)}) rotateZ(${lerp(-14, 0, EXPO(pk))}deg)`;
      L.pillDigits.forEach((d, i) => { const dl = 196 + 1.5 * i + 2 * Math.sin(i * 0.9); const u = clamp((f - dl) / 18); const ce = COIN(u); d.style.transform = `rotateY(${360 * ce}deg) translateZ(${60 * Math.sin(Math.PI * ce)}px)`; });
      L.sparks.forEach((s, i) => { const u = clamp((f - 165) / 8); const a = i / 8 * Math.PI * 2; s.style.opacity = f >= 165 && f < 175 ? 1 - u * 0.8 : 0; s.style.transform = `translate(${Math.cos(a) * 160 * EXPO(u)}px,${Math.sin(a) * 90 * EXPO(u)}px) scale(${1.4 - u})`; });
      // chip T8: f180-216, 1 char per 1.5 f
      const n = clamp(Math.floor((f - 180) / 1.5) + 1, 0, 24);
      L.chipWrap.style.opacity = f >= 179 ? 1 : 0;
      L.chip.style.transform = `scale(${f < 179 ? 0 : BACKBIG(clamp((f - 179) / 6))}) rotateZ(-1.5deg)`;
      L.chipChars.forEach((s, i) => { const at = 180 + i * 1.5; const u = clamp((f - at) / 3); s.style.display = i < n ? 'inline-block' : 'none'; s.style.transform = `scale(${lerp(1.35, 1, BACKBIG(u))})`; });
      L.caret.style.opacity = Math.floor(f / 8) % 2 || n < 24 ? 1 : 0;
    }
    // Logo L1 f225-255 then L3 stamp f264-270, iris stamp f293
    const lOn = f >= 225;
    L.logoSvg.style.display = lOn ? 'block' : 'none';
    if (lOn) {
      let cx = 540, cy = 520, sc = 1, rot = -2;
      const k = EXPO(prog(f, 225, 249));
      const boil = Math.floor(f / 2) % 2 ? 1.5 : -1.5;
      L.zzm.setAttribute('stroke-dasharray', '1 1'); L.zzm.setAttribute('stroke-dashoffset', String(1 - k));
      L.zzw.setAttribute('stroke-dasharray', `0.05 2`); L.zzw.setAttribute('stroke-dashoffset', String(-(k * 1.03 - 0.05)));
      L.zzw.style.opacity = k < 0.995 ? 1 : 0;
      const sh = EXPO(prog(f, 250, 255));
      L.logoShadow.setAttribute('opacity', 0.9 * sh); L.logoShadow.setAttribute('x', 12 + 20 * (1 - sh)); L.logoShadow.setAttribute('y', 14 + 24 * (1 - sh));
      L.logoNavy.setAttribute('opacity', k);
      if (f >= 255) { const u = EXPO(prog(f, 255, 266)); cy = lerp(520, 400, u); sc = lerp(1, 0.78, u); }
      if (f >= 262 && f < 285) {
        const u = prog(f, 262, 270);
        const s2 = f < 270 ? lerp(1.0, 1.5, Math.sin(Math.PI * u * 0.5) * 0.6) - 0.2 * SNAPIN(u) * 0 : 1;
        if (f < 266) sc *= lerp(1, 1.35, EXPO(prog(f, 262, 266))); else if (f < 270) sc *= lerp(1.35, 1, SNAPIN(prog(f, 266, 270)));
        rot = f < 270 ? lerp(-2, -6, prog(f, 262, 270)) : -2 - 4 * Math.exp(-(f - 270) / 4) + Math.sin(f * 0.6) * 1;
        void s2;
      }
      const ink = prog(f, 270, 280); L.ink.setAttribute('r', 340 * EXPO(ink)); L.ink.setAttribute('opacity', f >= 270 ? 1 - ink : 0);
      if (f >= 285) { L.logoSvg.style.opacity = 1 - prog(f, 287, 292); }
      if (f >= 293) {
        L.logoSvg.style.opacity = 1; const u = clamp((f - 293) / 4); sc = lerp(1.3, 0.9, EXPO(u)); cy = 640; rot = -3;
        L.logoShadow.setAttribute('opacity', 1);
      }
      L.logoSvg.querySelector('g[mask="url(#scrib)"] image').setAttribute('filter', f >= 293 ? 'url(#pinkify)' : '');
      L.logoShadow.setAttribute('filter', f >= 293 ? 'url(#navyify)' : 'url(#pinkify)');
      L.logoG.setAttribute('transform', `translate(${cx + boil * (k < 1 ? 1 : 0)} ${cy}) rotate(${rot}) scale(${sc}) translate(${-LW / 2} ${-LH / 2})`);
      L.logoSvg.style.filter = f < 250 ? 'drop-shadow(0 0 18px rgba(224,69,123,.5))' : 'drop-shadow(0 0 24px rgba(224,69,123,.6))';
    }
    // End T4 f255-290
    const eOn = f >= 255 && f < 293;
    L.end.style.display = eOn ? 'flex' : 'none';
    if (eOn) {
      T4(L.endChars, f, 256, [270]);
      L.endChars.forEach((c, i) => setFace(c, i < 6 ? 'kmids' : 'hack', f >= 276 && f < 288 ? (f - 276) / 10 * 500 - (i % 6) * 95 : null));
      L.lock.style.transform = `translateY(${lerp(40, 0, EXPO(prog(f, 262, 274)))}px)`; L.lock.style.opacity = prog(f, 262, 266);
      L.end.style.opacity = 1 - prog(f, 287, 292);
    }
    L.hearts.forEach((h, i) => {
      const u = prog(f, 256, 270); const a = -Math.PI / 2 + (i - 4.5) / 10 * Math.PI * 1.6 + jit(i, 3) * 0.3;
      const r = 120 + 330 * EXPO(u);
      h.style.display = f >= 256 && f < 284 ? 'block' : 'none';
      h.style.opacity = 1 - prog(f, 272, 283);
      h.style.transform = `translate(${540 + Math.cos(a) * r - 22}px,${800 + Math.sin(a) * r * 0.7 - 22 + 120 * prog(f, 266, 284) ** 2}px) rotate(${(i - 5) * 12 + f * 3}deg) scale(${0.6 + 0.8 * EXPO(u)})`;
    });
  }

  // ---------------------------------------------------------------- main
  window.renderFrame = function (f) {
    const api = window.__heroApi; const t = 10 + f / 30;
    const fx = frameFx(f);
    camState = shotAt(f);
    const sil = f >= 210 && f < 217;
    if (sil) { silMode = true; api.render(0.85, t); silx.drawImage(P.renderer.domElement, 0, 0, W, H); silMode = false; }
    api.render(0.85, t);
    const gl = P.renderer.domElement;
    // whip directional blur (approx 8 sub-frames along the truck direction)
    ax.clearRect(0, 0, W, H);
    if (fx.whip > 1) {
      ax.fillStyle = '#1f2a4f'; ax.fillRect(0, 0, W, H);
      const n = 8, a = fx.whipAng * D2R;
      for (let i = 0; i < n; i++) { const o = (i / (n - 1) - 0.5) * fx.whip; ax.globalAlpha = 1 / (i + 1); ax.drawImage(gl, Math.cos(a) * o, Math.sin(a) * o, W, H); }
      ax.globalAlpha = 1;
    } else ax.drawImage(gl, 0, 0, W, H);
    // X4 silhouette flood (2 f flat pink) then diagonal wipe into the real render (4 f)
    if (sil) {
      silx.globalCompositeOperation = 'source-atop'; silx.globalCompositeOperation = 'source-over';
      const id = silx.getImageData(0, 0, W, H); const d = id.data;
      for (let i = 0; i < d.length; i += 4) { const bg = Math.abs(d[i] - 0xef) + Math.abs(d[i + 1] - 0xe6) + Math.abs(d[i + 2] - 0xd2) < 30; if (bg) { d[i] = 255; d[i + 1] = 236; d[i + 2] = 244; } else { d[i] = 224; d[i + 1] = 69; d[i + 2] = 123; } }
      silx.putImageData(id, 0, 0);
      const k = f < 212 ? 0 : (f - 211) / 5;
      ax.save(); ax.beginPath(); const e = k * (W + H) * 1.1; ax.moveTo(e, 0); ax.lineTo(W + H, 0); ax.lineTo(W + H, H); ax.lineTo(e - H, H); ax.closePath(); ax.clip(); ax.drawImage(Sil, 0, 0); ax.restore();
    }
    // DOF (global, approximated) + exposure
    bx.clearRect(0, 0, W, H); blurInto(bx, A, fx.dof);
    // radial zoom blur for the iris exit
    if (fx.zoomBlur > 1) { for (let i = 1; i <= 6; i++) { const s = 1 + fx.zoomBlur / 540 * i / 6; bx.globalAlpha = 0.18; bx.drawImage(A, W / 2 - W * s / 2, H / 2 - H * s / 2, W * s, H * s); } bx.globalAlpha = 1; }
    // bloom: bright-pass at quarter res, blurred, screened on
    sx.clearRect(0, 0, W / 4, H / 4); sx.filter = 'brightness(1.1) contrast(2.2) saturate(1.3) blur(6px)'; sx.drawImage(Bc, 0, 0, W / 4, H / 4); sx.filter = 'none';
    bx.save(); bx.globalCompositeOperation = 'screen'; bx.globalAlpha = clamp(fx.bloom); bx.drawImage(Sm, 0, 0, W, H); if (fx.bloom > 1) bx.drawImage(Sm, 0, 0, W, H); bx.restore();
    if (fx.exposure !== 1) { bx.save(); if (fx.exposure < 1) { bx.globalAlpha = 1 - fx.exposure; bx.fillStyle = '#000'; } else { bx.globalCompositeOperation = 'screen'; bx.globalAlpha = fx.exposure - 1; bx.fillStyle = '#fff'; } bx.fillRect(0, 0, W, H); bx.restore(); }
    // glitch slices (X3)
    if (fx.glitch > 0) {
      ax.clearRect(0, 0, W, H); ax.drawImage(Bc, 0, 0); let y = 0, i = 0;
      while (y < H) { const h = 20 + hash(f * 11 + i) * 120; const dx = (hash(f * 3 + i * 7) - 0.5) * 180 * fx.glitch; if (hash(i + f) > 0.35) bx.drawImage(A, 0, y, W, h, dx, y, W, h); y += h; i++; }
      bx.save(); bx.globalCompositeOperation = 'multiply'; bx.globalAlpha = 0.25; bx.fillStyle = '#ff3050'; bx.fillRect(0, 0, W, H); bx.restore();
    }
    // chromatic aberration + shake into the visible canvas
    px.setTransform(1, 0, 0, 1, 0, 0);
    const shx = fx.shake * (hash(f * 1.7) - 0.5) * 2, shy = fx.shake * (hash(f * 2.9) - 0.5) * 2;
    px.fillStyle = '#1f2a4f'; px.fillRect(0, 0, W, H);
    if (fx.ca > 1.2) { ax.clearRect(0, 0, W, H); chroma(ax, Bc, fx.ca); px.drawImage(A, shx, shy); } else px.drawImage(Bc, shx, shy);
    textRoot.style.transform = `translate(${shx}px,${shy}px)`;
    texts(f);
    // finishing overlays
    hue.style.transform = `rotate(${(f / 60) * 360}deg)`;
    hue.style.opacity = 0.2;
    vig.style.background = `radial-gradient(ellipse 75% 70% at 50% 48%, rgba(13,19,48,0) 40%, rgba(13,19,48,${fx.vign}) 75%, rgba(13,19,48,${Math.min(0.95, fx.vign * 2)}) 100%)`;
    grx.putImageData(grainImgs[f % 6], 0, 0); grain.style.opacity = 0.18;
    tx.clearRect(0, 0, W, H);
    if (fx.white > 0) { tx.fillStyle = `rgba(255,250,246,${fx.white})`; tx.fillRect(0, 0, W, H); }
    if (f === 150) { tx.fillStyle = 'rgba(255,255,255,.35)'; tx.fillRect(0, 0, W, H); }
    if (f === 59) { tx.fillStyle = 'rgba(236,106,156,.75)'; tx.fillRect(0, 0, W, H); }
    if (f === 270) { tx.fillStyle = 'rgba(255,240,246,.3)'; tx.fillRect(0, 0, W, H); }
    // hex iris to white (X5)
    if (f >= 285) {
      const k = SNAPIN(prog(f, 285, 293)); const r = lerp(1.2 * 0.5 * Math.hypot(W, H), 0, k);
      tx.save(); tx.fillStyle = '#fff'; tx.beginPath(); tx.rect(0, 0, W, H);
      for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3 + f * 0.01; const xx = W / 2 + Math.cos(a) * r, yy = H / 2 + Math.sin(a) * r; i ? tx.lineTo(xx, yy) : tx.moveTo(xx, yy); }
      tx.closePath(); tx.fill('evenodd'); tx.restore();
      if (f >= 291 && f < 293) { tx.fillStyle = '#fff'; tx.fillRect(0, 0, W, H); }
    }
    // rounded inset frame with rough edge, open and close
    const fr = f < 20 ? 1 - EXPO(prog(f, 12, 20)) * (f >= 12 ? 1 : 0) : f >= 285 ? EXPO(prog(f, 285, 291)) : 0;
    if (fr > 0.01) {
      const m = 34 * fr + 10; tx.save(); tx.fillStyle = f >= 285 ? '#ffffff' : '#0d1330'; tx.beginPath(); tx.rect(0, 0, W, H);
      const pts = []; const R = 46; const steps = 220;
      for (let i = 0; i < steps; i++) { const u = i / steps; let x, y; const per = 2 * (W + H - 4 * m); let d = u * per; const w = W - 2 * m, h = H - 2 * m; if (d < w) { x = m + d; y = m; } else if ((d -= w) < h) { x = W - m; y = m + d; } else if ((d -= h) < w) { x = W - m - d; y = H - m; } else { d -= w; x = m; y = H - m - d; } const j = (hash(i * 3.1 + Math.floor(f / 2)) - 0.5) * 5 * fr; pts.push([x + j, y + j]); }
      tx.moveTo(pts[0][0], pts[0][1]); pts.forEach((p) => tx.lineTo(p[0], p[1])); tx.closePath(); tx.fill('evenodd'); void R; tx.restore();
    }
    if (f >= 293) { tx.fillStyle = '#fff'; tx.fillRect(0, 0, W, H); document.getElementById('top').style.zIndex = 0; textRoot.style.zIndex = 5; L.end.style.display = 'none'; L.title.style.display = 'none'; }
    else { document.getElementById('top').style.zIndex = 10; textRoot.style.zIndex = 1; }
  };

  // ---------------------------------------------------------------- boot
  async function boot() {
    for (let i = 0; i < 400 && !(window.__heroApi && window.__heroPts); i++) await new Promise((r) => setTimeout(r, 50));
    if (!window.__heroApi) throw new Error('scene did not start ' + (window.__heroFail ? '(webgl fail)' : ''));
    await document.fonts.load('600 100px Humane'); await document.fonts.load('700 100px Humane'); await document.fonts.load('40px Upheaval'); await document.fonts.load('700 40px MNCharcoal'); await document.fonts.ready;
    const img = new Image(); img.src = '/brand/hack-logo-white.png'; await img.decode();
    P = window.__heroPts;
    const sc = P.scene;
    P.env = sc.environment;
    sc.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.parameters) { if (o.geometry.parameters.width === 80) P.wall = o; if (o.geometry.parameters.width === 40) P.floor = o; } });
    P.silMat = new (P.wall.material.constructor)({ color: 0xe0457b });
    CEN = P.CENTRE.clone(); MIDP = P.MID_SCREEN.clone();
    DESK = P.desk.localToWorld(V().set(-0.07, 1.78, 0.16));
    NYAW = Math.atan2(P.NORMAL.x, P.NORMAL.z) / D2R;
    // let the screen canvases repaint with fonts and logo loaded
    await new Promise((r) => setTimeout(r, 500));
    window.__heroApi.render(0.85, 10);
    window.ready = true;
  }
  boot().catch((e) => { window.bootError = String(e); });
})();
