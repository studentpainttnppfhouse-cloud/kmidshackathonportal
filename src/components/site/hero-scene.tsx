"use client";

import { useEffect, useRef } from "react";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Box3,
  BoxGeometry,
  ExtrudeGeometry,
  Shape,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type HeroFonts = { title: string; pixel: string; label: string; sans: string };
export type SceneApi = {
  /** Draw one frame. p is scroll progress 0..1, t is seconds. */
  render: (p: number, t: number) => void;
};

type Props = { fonts: HeroFonts; onReady: (api: SceneApi) => void; onFail: () => void };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, v: number) => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
/** Deterministic pseudo random in 0..1. */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const NAVY = "#1f2a4f";
const PINK = "#e0457b";
const CREAM = "#efe6d2";
const SCREEN_PINK = "#ec6a9c";
const SCREEN_NAVY = "#18203f";
const INK = "#fff4e0";

// ------------------------------------------------------------ screen cards

export type Card = { kicker: string; big: string; small?: string };
export const CARDS: Card[] = [
  { kicker: "WHO CAN JOIN", big: "GRADES 9 TO 12" },
  { kicker: "ENTRY FEE", big: "599 THB", small: "PER EXTERNAL TEAM" },
  { kicker: "ROUND 1", big: "ONLINE", small: "QUALIFIER" },
  { kicker: "ROUND 2", big: "FINAL ON-SITE", small: "KMIDS BUILDING" },
  { kicker: "EVENT DATES", big: "21 TO 22 MARCH", small: "2027" },
  { kicker: "REGISTRATION", big: "11 DEC TO 14 FEB", small: "2026 TO 2027" },
];

/** Card index shown at progress p, or -1 for the poster state. Shared with the DOM mirror. */
export function cardAt(p: number, slots: number): number {
  const a = 0.17;
  const b = 0.58;
  if (p < a || p >= b) return -1;
  return Math.min(slots - 1, Math.floor(((p - a) / (b - a)) * slots));
}

type Content =
  | { kind: "hack" }
  | { kind: "prize" }
  | { kind: "eq" }
  | { kind: "crest" }
  | { kind: "card"; card: Card; tone: "pink" | "navy" };

type Images = { hack: HTMLImageElement; crest: HTMLImageElement };

function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, size: number, maxW: number, weight = "") {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > maxW) {
    s = Math.floor((s * maxW) / w);
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function paintContent(ctx: CanvasRenderingContext2D, w: number, h: number, c: Content, t: number, f: HeroFonts, img: Images) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const pinkBg = () => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#f27aa8");
    g.addColorStop(1, "#e5568f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  const navyBg = () => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#22305c");
    g.addColorStop(1, SCREEN_NAVY);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  switch (c.kind) {
    case "hack":
    case "crest": {
      pinkBg();
      const im = c.kind === "hack" ? img.hack : img.crest;
      if (im.complete && im.naturalWidth) {
        const maxW = c.kind === "hack" ? w * 0.8 : w * 0.5;
        const maxH = c.kind === "hack" ? h * 0.62 : h * 0.78;
        const s = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight);
        const dw = im.naturalWidth * s;
        const dh = im.naturalHeight * s;
        const x = (w - dw) / 2;
        const y = (h - dh) / 2;
        if (c.kind === "hack") {
          // A deep pink drop under the white logo, like the poster's outline.
          ctx.globalAlpha = 0.55;
          ctx.filter = "brightness(0.35) sepia(1) saturate(6) hue-rotate(290deg)";
          ctx.drawImage(im, x + w * 0.012, y + w * 0.014, dw, dh);
          ctx.filter = "none";
          ctx.globalAlpha = 1;
        }
        ctx.drawImage(im, x, y, dw, dh);
      }
      break;
    }
    case "prize": {
      pinkBg();
      ctx.fillStyle = INK;
      fitFont(ctx, "PRIZES ANNOUNCED", f.pixel, h * 0.13, w * 0.8);
      ctx.fillText("PRIZES ANNOUNCED", w / 2, h * 0.27);
      const size = fitFont(ctx, "SOON", f.pixel, h * 0.5, w * 0.94);
      ctx.fillStyle = "rgba(150,20,70,0.55)";
      ctx.fillText("SOON", w / 2 + size * 0.05, h * 0.74 + size * 0.05);
      ctx.fillStyle = INK;
      ctx.fillText("SOON", w / 2, h * 0.74);
      break;
    }
    case "eq": {
      ctx.fillStyle = "#211830";
      ctx.fillRect(0, 0, w, h);
      const cols = 12;
      const rows = 9;
      const padX = w * 0.08;
      const padY = h * 0.12;
      const gap = w * 0.014;
      const cw = (w - padX * 2 - gap * (cols - 1)) / cols;
      const rh = (h - padY * 2 - gap * (rows - 1)) / rows;
      for (let col = 0; col < cols; col++) {
        const level = 0.2 + 0.8 * Math.abs(Math.sin(t * (1.2 + (col % 5) * 0.31) + col * 1.7) * Math.cos(t * 0.7 + col));
        const lit = Math.max(1, Math.round(level * rows));
        for (let r = 0; r < rows; r++) {
          const x = padX + col * (cw + gap);
          const y = h - padY - (r + 1) * rh - r * gap;
          ctx.fillStyle = r < lit ? (r >= rows - 2 ? "#ff8fbd" : r >= rows - 4 ? PINK : "#2fc4b6") : "rgba(255,255,255,0.05)";
          ctx.fillRect(x, y, cw, rh);
        }
      }
      break;
    }
    case "card": {
      const pink = c.tone === "pink";
      if (pink) pinkBg();
      else navyBg();
      const { kicker, big, small } = c.card;
      ctx.fillStyle = pink ? "#7a1240" : "#2fc4b6";
      fitFont(ctx, kicker, f.pixel, h * 0.09, w * 0.8);
      ctx.fillText(kicker, w / 2, h * (small ? 0.22 : 0.27));
      ctx.fillStyle = pink ? INK : "#ffffff";
      fitFont(ctx, big, f.title, h * 0.46, w * 0.86, "600");
      ctx.fillText(big, w / 2, h * (small ? 0.64 : 0.74));
      if (small) {
        ctx.fillStyle = pink ? "#7a1240" : "#f7a8c8";
        fitFont(ctx, small, f.pixel, h * 0.085, w * 0.8);
        ctx.fillText(small, w / 2, h * 0.84);
      }
      break;
    }
  }
  ctx.restore();
}

/** CRT finish: scanlines, vignette and a soft glare, drawn over the content. */
function crtFinish(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = "rgba(40,0,25,0.10)";
  const step = Math.max(3, Math.round(h / 150));
  for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, step * 0.4);
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.72);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(60,0,30,0.22)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w * 0.6, h * 0.8);
  g.addColorStop(0, "rgba(255,255,255,0.16)");
  g.addColorStop(0.45, "rgba(255,255,255,0.03)");
  g.addColorStop(0.46, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

class Screen {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: CanvasTexture;
  key = "";
  private scratch: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  constructor(
    public w: number,
    public h: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext("2d")!;
    this.scratch = document.createElement("canvas");
    this.scratch.width = w;
    this.scratch.height = h;
    this.sctx = this.scratch.getContext("2d")!;
    this.tex = new CanvasTexture(this.canvas);
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.anisotropy = 8;
  }
  /** Paint content; glitch 0..1 adds RGB split, tears and jitter. */
  paint(c: Content, t: number, glitch: number, f: HeroFonts, img: Images) {
    const { w, h, ctx } = this;
    if (glitch <= 0.01) {
      paintContent(ctx, w, h, c, t, f, img);
    } else {
      paintContent(this.sctx, w, h, c, t, f, img);
      const seed = Math.floor(t * 24);
      const dx = (3 + 15 * glitch) * (hash(seed) - 0.5) * 2;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(this.scratch, 0, 0);
      // Colour fringes: tinted copies shifted sideways.
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.55 * glitch;
      ctx.filter = "sepia(1) saturate(8) hue-rotate(-50deg)";
      ctx.drawImage(this.scratch, dx, 0);
      ctx.filter = "sepia(1) saturate(8) hue-rotate(140deg)";
      ctx.drawImage(this.scratch, -dx, 0);
      ctx.filter = "none";
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      // Scanline tears.
      const bands = 3 + Math.floor(glitch * 6);
      for (let i = 0; i < bands; i++) {
        const y = hash(seed * 7 + i) * h;
        const bh = h * (0.02 + hash(seed * 3 + i) * 0.08);
        const off = (hash(seed * 11 + i) - 0.5) * w * 0.12 * glitch;
        ctx.drawImage(this.scratch, 0, y, w, bh, off, y, w, bh);
      }
      ctx.fillStyle = `rgba(255,255,255,${0.12 * glitch})`;
      ctx.fillRect(0, hash(seed * 5) * h, w, h * 0.012);
    }
    crtFinish(ctx, w, h);
    this.tex.needsUpdate = true;
  }
}

// ------------------------------------------------------------ static textures

function noiseCanvas(size: number, base: number, spread: number, blotch = 0, cell = 4) {
  // Value noise: a coarse random grid scaled up with smoothing, plus fine grain.
  const small = document.createElement("canvas");
  const n = Math.max(2, Math.round(size / cell));
  small.width = small.height = n;
  const sctx = small.getContext("2d")!;
  const img = sctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = base + (Math.random() - 0.5) * spread;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small, 0, 0, size, size);
  for (let i = 0; i < blotch; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = size * (0.04 + Math.random() * 0.12);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const d = Math.random() < 0.5 ? 0 : 255;
    g.addColorStop(0, `rgba(${d},${d},${d},0.06)`);
    g.addColorStop(1, `rgba(${d},${d},${d},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return c;
}

function tex(canvas: HTMLCanvasElement, srgb = true, repeat?: [number, number]) {
  const t = new CanvasTexture(canvas);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function wallTexture() {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "rgba(120,150,230,0.16)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, s - 2, s - 2);
  ctx.strokeStyle = "rgba(120,150,230,0.06)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo((i * s) / 4, 0);
    ctx.lineTo((i * s) / 4, s);
    ctx.moveTo(0, (i * s) / 4);
    ctx.lineTo(s, (i * s) / 4);
    ctx.stroke();
  }
  return tex(c, true, [36, 12]);
}

function floorTexture() {
  const s = 512;
  const c = noiseCanvas(s, 0, 0);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e9578f";
  ctx.fillRect(0, 0, s, s);
  const n = noiseCanvas(s, 128, 22, 30, 16);
  ctx.globalAlpha = 0.1;
  ctx.globalCompositeOperation = "overlay";
  ctx.drawImage(n, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  // One clean thin stripe per tile, so the lines are evenly spaced and straight.
  ctx.fillStyle = "rgba(255,214,230,0.55)";
  ctx.fillRect(0, 0, s, 3);
  return tex(c, true, [10, 14]);
}

function floorRoughness() {
  return tex(noiseCanvas(256, 215, 60, 20), false, [16, 16]);
}

function glowTexture(color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, color);
  g.addColorStop(0.25, color.replace(/[\d.]+\)$/, "0.5)"));
  g.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return tex(c);
}

function shadowBlob() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, "rgba(60,5,35,0.5)");
  g.addColorStop(0.55, "rgba(60,5,35,0.22)");
  g.addColorStop(1, "rgba(60,5,35,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return tex(c);
}

function ecgTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "rgba(140,200,255,1)";
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  const pts = [0, 64, 150, 64, 180, 50, 200, 64, 230, 64, 245, 14, 262, 112, 280, 64, 320, 64, 345, 46, 370, 64, 512, 64];
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
  return tex(c);
}

function plateTexture(f: HeroFonts, lines: [string, string]) {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 160;
  const paint = () => {
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#26243a";
    ctx.textBaseline = "alphabetic";
    fitFont(ctx, lines[0], f.pixel, 70, 700);
    ctx.fillText(lines[0], 24, 82);
    ctx.fillStyle = PINK;
    fitFont(ctx, lines[1], f.label, 44, 700, "700");
    ctx.fillText(lines[1], 26, 136);
  };
  paint();
  const t = tex(c);
  return { t, redraw: () => (paint(), (t.needsUpdate = true)) };
}

// ------------------------------------------------------------------ models

type Mats = ReturnType<typeof makeMats>;

function makeMats(rough: Texture, grime: Texture) {
  const plastic = (color: string, roughness: number, clearcoat = 0.35) =>
    new MeshPhysicalMaterial({
      color: new Color(color),
      roughness,
      metalness: 0,
      clearcoat,
      clearcoatRoughness: 0.35,
      roughnessMap: rough,
      map: grime,
      envMapIntensity: 0.55,
    });
  return {
    cream: plastic(CREAM, 0.55),
    creamShade: plastic("#d9cba9", 0.6, 0.2),
    pink: plastic(PINK, 0.42, 0.5),
    pinkDeep: plastic("#a92a5c", 0.45, 0.4),
    bezel: plastic("#6f1a40", 0.35, 0.6),
    dark: new MeshStandardMaterial({ color: "#2a2633", roughness: 0.75, roughnessMap: rough }),
    seam: new MeshStandardMaterial({ color: "#8f8270", roughness: 0.9 }),
    rubber: new MeshStandardMaterial({ color: "#1d1b24", roughness: 0.95 }),
    metal: new MeshPhysicalMaterial({ color: "#c9c3b8", metalness: 0.85, roughness: 0.32, envMapIntensity: 1 }),
    teal: plastic("#1aa39a", 0.4),
    gold: new MeshPhysicalMaterial({ color: "#c9a64a", metalness: 0.7, roughness: 0.35 }),
    keyCap: plastic("#f6b3cc", 0.5, 0.3),
    keyCream: plastic("#f4ecdc", 0.5, 0.3),
    glass: new MeshPhysicalMaterial({
      color: "#ffffff",
      roughness: 0.05,
      metalness: 0,
      transparent: true,
      opacity: 0.12,
      clearcoat: 1,
      envMapIntensity: 1.6,
      depthWrite: false,
    }),
    paper: new MeshStandardMaterial({ color: "#fbf7ee", roughness: 0.9 }),
  };
}

const SHARED = {
  screw: new CylinderGeometry(0.014, 0.014, 0.008, 12),
  slot: new BoxGeometry(0.022, 0.004, 0.004),
  foot: new CylinderGeometry(0.05, 0.06, 0.04, 16),
};

function rbox(w: number, h: number, d: number, r: number, mat: Material, x: number, y: number, z: number, parent: Object3D, shadow = true) {
  const radius = Math.max(0.003, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function screw(m: Mats, x: number, y: number, z: number, parent: Object3D) {
  const s = new Mesh(SHARED.screw, m.metal);
  s.rotation.x = Math.PI / 2;
  s.position.set(x, y, z);
  const slot = new Mesh(SHARED.slot, m.dark);
  slot.position.set(x, y, z + 0.004);
  slot.rotation.z = hash(x * 13 + y * 7) * Math.PI;
  parent.add(s, slot);
}

/** Four screws at the corners of a front panel. */
function screws(m: Mats, cx: number, cy: number, z: number, w: number, h: number, parent: Object3D) {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(m, cx + (sx * w) / 2, cy + (sy * h) / 2, z, parent);
}

/** Horizontal vent slots. */
function vents(m: Mats, cx: number, cy: number, z: number, w: number, count: number, gap: number, parent: Object3D, mat?: Material) {
  for (let i = 0; i < count; i++) rbox(w, 0.014, 0.01, 0.005, mat ?? m.dark, cx, cy + (i - (count - 1) / 2) * gap, z, parent, false);
}

/** A slightly bulged CRT face, so reflections and the picture curve like glass. */
function crtGeometry(w: number, h: number, bulge: number) {
  const geo = new PlaneGeometry(w, h, 18, 14);
  const pos = geo.attributes.position as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    const y = pos.getY(i) / (h / 2);
    pos.setZ(i, bulge * (1 - x * x * 0.85) * (1 - y * y * 0.85));
  }
  geo.computeVertexNormals();
  return geo;
}

function crt(m: Mats, screen: Screen, w: number, h: number, x: number, y: number, z: number, parent: Object3D) {
  const face = new Mesh(crtGeometry(w, h, 0.018), new MeshBasicMaterial({ map: screen.tex, toneMapped: false }));
  face.position.set(x, y, z);
  const glass = new Mesh(crtGeometry(w, h, 0.02), m.glass);
  glass.position.set(x, y, z + 0.002);
  glass.renderOrder = 2;
  parent.add(face, glass);
}

/** Recessed keypad with individual keys, built as one instanced mesh. */
function keypad(
  m: Mats,
  cols: number,
  rows: number,
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  parent: Object3D,
  keyMat: Material,
  tilt = 0,
) {
  const g = new Group();
  g.position.set(x, y, z);
  g.rotation.x = tilt;
  rbox(w, 0.02, d, 0.008, m.dark, 0, 0, 0, g, false);
  const kw = (w * 0.92) / cols;
  const kd = (d * 0.88) / rows;
  const keys = new InstancedMesh(new RoundedBoxGeometry(kw * 0.8, 0.022, kd * 0.78, 2, 0.006), keyMat, cols * rows);
  const mtx = new Matrix4();
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      mtx.makeTranslation(-w * 0.46 + kw * (c + 0.5), 0.014, -d * 0.44 + kd * (r + 0.5));
      keys.setMatrixAt(i++, mtx);
    }
  }
  keys.castShadow = false;
  keys.receiveShadow = true;
  g.add(keys);
  parent.add(g);
  return g;
}

type Led = { mat: MeshBasicMaterial; sprite: Sprite; base: number; speed: number; phase: number };

function led(color: string, glowTex: Texture, x: number, y: number, z: number, parent: Object3D, leds: Led[], speed = 0) {
  const mat = new MeshBasicMaterial({ color: new Color(color), toneMapped: false });
  const bulb = new Mesh(new SphereGeometry(0.014, 12, 8), mat);
  bulb.position.set(x, y, z);
  const sprite = new Sprite(new SpriteMaterial({ map: glowTex, color: new Color(color), blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
  sprite.scale.setScalar(0.11);
  sprite.position.set(x, y, z + 0.01);
  parent.add(bulb, sprite);
  leds.push({ mat, sprite, base: 0.85, speed, phase: Math.random() * 6 });
}

function knob(m: Mats, x: number, y: number, z: number, parent: Object3D, mat?: Material) {
  const k = new Mesh(new CylinderGeometry(0.035, 0.04, 0.04, 20), mat ?? m.dark);
  k.rotation.x = Math.PI / 2;
  k.position.set(x, y, z + 0.02);
  const mark = new Mesh(new BoxGeometry(0.006, 0.03, 0.004), m.keyCream);
  mark.position.set(x, y + 0.012, z + 0.042);
  k.castShadow = true;
  parent.add(k, mark);
}

function toggle(m: Mats, x: number, y: number, z: number, up: boolean, parent: Object3D) {
  rbox(0.05, 0.07, 0.016, 0.006, m.metal, x, y, z, parent, false);
  const lever = new Mesh(new CylinderGeometry(0.006, 0.008, 0.06, 8), m.metal);
  lever.position.set(x, y + (up ? 0.016 : -0.016), z + 0.03);
  lever.rotation.x = up ? -0.9 : 0.9;
  lever.rotation.x += Math.PI / 2;
  parent.add(lever);
}

function buildCabinet(m: Mats, screens: Record<"left" | "mid" | "right", Screen>, fonts: HeroFonts, glow: Record<string, Texture>, leds: Led[], redraws: (() => void)[], lite: boolean) {
  const g = new Group();
  // Rubber feet, dark kick plinth, cream base with the maker's plate.
  for (const fx of [-1.45, -0.5, 0.5, 1.45]) for (const fz of [-0.35, 0.4]) {
    const f = new Mesh(SHARED.foot, m.rubber);
    f.position.set(fx, 0.02, fz);
    g.add(f);
  }
  rbox(3.2, 0.12, 1.06, 0.03, m.dark, 0, 0.1, 0.02, g);
  rbox(3.14, 0.3, 1.04, 0.05, m.cream, 0, 0.3, 0, g);
  rbox(3.02, 0.008, 0.01, 0.003, m.seam, 0, 0.42, 0.52, g, false);
  const plate = plateTexture(fonts, ["CHRONOBYTE", "MEDICAL  MODEL KH-2027"]);
  redraws.push(plate.redraw);
  rbox(0.82, 0.19, 0.012, 0.012, m.metal, -1.02, 0.3, 0.522, g, false);
  const label = new Mesh(new PlaneGeometry(0.76, 0.158), new MeshStandardMaterial({ map: plate.t, transparent: true, roughness: 0.5 }));
  label.position.set(-1.02, 0.3, 0.53);
  g.add(label);
  screws(m, -1.02, 0.3, 0.53, 0.74, 0.13, g);
  vents(m, 1.0, 0.3, 0.523, 0.7, 4, 0.045, g);

  // Back riser and the stepped side fin with pink ribs.
  rbox(3.1, 2.46, 0.3, 0.06, m.cream, 0, 1.28, -0.5, g);
  rbox(0.3, 2.62, 0.82, 0.06, m.cream, -1.62, 1.36, -0.1, g);
  for (let i = 0; i < 7; i++) rbox(0.14, 0.055, 0.66, 0.02, m.pink, -1.78, 0.72 + i * 0.19, 0.04, g);
  // Side vents on the fin.
  for (let i = 0; i < 8; i++) {
    const v = rbox(0.01, 0.012, 0.4, 0.004, m.dark, -1.775, 2.02 + i * 0.035, -0.02, g, false);
    v.castShadow = false;
  }

  for (let i = 0; i < 3; i++) {
    const x = i - 1;
    // Drawer module: body, inset panel seams, recessed pull and screws.
    rbox(0.98, 0.64, 0.96, 0.04, m.cream, x, 0.77, 0, g);
    rbox(0.84, 0.008, 0.01, 0.003, m.seam, x, 0.52, 0.481, g, false);
    rbox(0.84, 0.008, 0.01, 0.003, m.seam, x, 1.03, 0.481, g, false);
    rbox(0.008, 0.5, 0.01, 0.003, m.seam, x - 0.42, 0.775, 0.481, g, false);
    rbox(0.008, 0.5, 0.01, 0.003, m.seam, x + 0.42, 0.775, 0.481, g, false);
    rbox(0.36, 0.07, 0.03, 0.02, m.dark, x, 0.9, 0.475, g, false);
    rbox(0.32, 0.045, 0.07, 0.018, m.creamShade, x, 0.9, 0.5, g);
    screws(m, x, 0.775, 0.484, 0.76, 0.42, g);
    // Console module.
    rbox(0.98, 0.92, 0.9, 0.05, m.cream, x, 1.7, -0.02, g);
    rbox(0.9, 0.008, 0.01, 0.003, m.seam, x, 1.27, 0.436, g, false);
    // Module divider seam.
    if (i < 2) rbox(0.012, 1.6, 0.012, 0.004, m.seam, x + 0.495, 1.3, 0.44, g, false);
  }
  // Pink stripe and header with recessed slots.
  rbox(3.02, 0.18, 1.0, 0.045, m.pink, 0, 1.15, 0.02, g);
  rbox(3.0, 0.01, 0.01, 0.004, m.pinkDeep, 0, 1.15, 0.522, g, false);
  rbox(3.06, 0.22, 0.98, 0.05, m.pink, 0, 2.26, 0, g);
  for (let i = 0; i < 3; i++) {
    rbox(0.86, 0.1, 0.02, 0.02, m.pinkDeep, i - 1, 2.26, 0.49, g, false);
    screw(m, i - 1 - 0.47, 2.26, 0.495, g);
  }

  // Left and middle CRTs with keypads on shelves.
  const crts: [number, Screen][] = [
    [-1, screens.left],
    [0, screens.mid],
  ];
  for (const [x, s] of crts) {
    rbox(0.84, 0.66, 0.12, 0.08, m.bezel, x, 1.76, 0.44, g);
    rbox(0.74, 0.56, 0.02, 0.05, m.dark, x, 1.76, 0.488, g, false);
    crt(m, s, 0.7, 0.52, x, 1.76, 0.505, g);
    led("rgba(80,255,190,1)", glow.teal, x + 0.36, 1.46, 0.505, g, leds, 0);
    rbox(0.88, 0.08, 0.34, 0.03, m.cream, x, 1.36, 0.6, g);
    keypad(m, lite ? 6 : 9, lite ? 3 : 4, 0.72, 0.24, x, 1.41, 0.62, g, m.keyCap, 0.12);
  }

  // Right module: equaliser, toggles and knobs, LEDs, printer.
  rbox(0.86, 0.58, 0.1, 0.07, m.dark, 1, 1.82, 0.43, g);
  crt(m, screens.right, 0.76, 0.48, 1, 1.82, 0.495, g);
  rbox(0.3, 0.07, 0.04, 0.02, m.pink, 0.82, 1.46, 0.46, g);
  rbox(0.3, 0.07, 0.04, 0.02, m.pink, 1.18, 1.46, 0.46, g);
  toggle(m, 0.68, 1.36, 0.47, true, g);
  toggle(m, 0.76, 1.36, 0.47, false, g);
  knob(m, 1.3, 1.36, 0.47, g, m.pinkDeep);
  led("rgba(255,90,150,1)", glow.pink, 0.88, 1.36, 0.48, g, leds, 2.2);
  led("rgba(255,210,90,1)", glow.gold, 0.95, 1.36, 0.48, g, leds, 0.8);
  led("rgba(80,255,190,1)", glow.teal, 1.02, 1.36, 0.48, g, leds, 0);
  // Printer: housing, roller, paper and slot.
  rbox(0.72, 0.22, 0.5, 0.06, m.cream, 1, 1.18, 0.6, g);
  rbox(0.56, 0.03, 0.04, 0.01, m.dark, 1, 1.25, 0.86, g, false);
  const roller = new Mesh(new CylinderGeometry(0.05, 0.05, 0.6, 24), m.pink);
  roller.rotation.z = Math.PI / 2;
  roller.position.set(1, 1.33, 0.72);
  roller.castShadow = true;
  g.add(roller);
  for (const sx of [-1, 1]) {
    const cap = new Mesh(new CylinderGeometry(0.055, 0.055, 0.03, 24), m.pinkDeep);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(1 + sx * 0.31, 1.33, 0.72);
    g.add(cap);
  }
  const paper = new Mesh(new PlaneGeometry(0.42, 0.16), m.paper);
  paper.position.set(1, 1.3, 0.875);
  paper.rotation.x = -0.25;
  g.add(paper);
  keypad(m, 6, 2, 0.4, 0.1, 1, 1.295, 0.74, g, m.keyCap, 0);
  // Screws on each console face.
  for (let i = 0; i < 3; i++) screws(m, i - 1, 1.76, 0.436, 0.88, 0.7, g);
  return g;
}

function buildDesk(m: Mats, screens: { crest: Screen; heart: Screen; pad: Screen }, glow: Record<string, Texture>, leds: Led[], lite: boolean) {
  const g = new Group();
  const legGeo = new CylinderGeometry(0.022, 0.022, 0.38, 12);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new Mesh(legGeo, m.metal);
      leg.position.set(sx * 0.5, 0.19, sz * 0.34);
      leg.castShadow = true;
      g.add(leg);
      const foot = new Mesh(SHARED.foot, m.rubber);
      foot.scale.setScalar(0.6);
      foot.position.set(sx * 0.5, 0.012, sz * 0.34);
      g.add(foot);
    }
  }
  rbox(1.1, 0.8, 0.8, 0.05, m.cream, 0, 0.76, 0, g);
  for (let i = 0; i < 3; i++) {
    const y = 0.5 + i * 0.255;
    rbox(0.98, 0.226, 0.05, 0.03, m.pink, 0, y, 0.405, g);
    rbox(0.2, 0.06, 0.06, 0.025, m.keyCream, 0, y + 0.02, 0.44, g);
  }
  rbox(1.16, 0.06, 0.86, 0.03, m.cream, 0, 1.19, 0, g);

  const y0 = 1.22;
  // Base unit: vents, floppy slot, small teal display and a power LED.
  rbox(0.74, 0.24, 0.42, 0.04, m.cream, 0, y0 + 0.12, -0.08, g);
  vents(m, 0.17, y0 + 0.12, 0.132, 0.28, 5, 0.035, g, m.pink);
  rbox(0.2, 0.14, 0.01, 0.01, m.dark, -0.2, y0 + 0.12, 0.13, g, false);
  const pad = new Mesh(new PlaneGeometry(0.18, 0.12), new MeshBasicMaterial({ map: screens.pad.tex, toneMapped: false }));
  pad.position.set(-0.2, y0 + 0.12, 0.137);
  g.add(pad);
  led("rgba(80,255,190,1)", glow.teal, 0.33, y0 + 0.05, 0.135, g, leds, 0);
  // Keyboard deck with individual keys and a trackball.
  rbox(0.8, 0.08, 0.36, 0.04, m.cream, 0, y0 + 0.04, 0.28, g);
  keypad(m, lite ? 10 : 14, 4, 0.6, 0.24, -0.06, y0 + 0.085, 0.29, g, m.keyCap, 0.08);
  const ball = new Mesh(new SphereGeometry(0.042, 24, 16), m.pinkDeep);
  ball.position.set(0.32, y0 + 0.1, 0.3);
  ball.castShadow = true;
  g.add(ball);
  const ring = new Mesh(new TorusGeometry(0.046, 0.008, 8, 24), m.dark);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0.32, y0 + 0.082, 0.3);
  g.add(ring);
  // CRT monitor: pink housing, cream back, bezel, curved screen, side displays.
  const my = y0 + 0.56;
  rbox(0.7, 0.56, 0.46, 0.1, m.pink, 0, my, -0.12, g);
  rbox(0.52, 0.42, 0.3, 0.1, m.cream, 0, my, -0.44, g);
  rbox(0.5, 0.42, 0.06, 0.06, m.bezel, -0.07, my, 0.12, g);
  crt(m, screens.crest, 0.42, 0.33, -0.07, my, 0.152, g);
  rbox(0.15, 0.36, 0.03, 0.03, m.dark, 0.25, my, 0.115, g, false);
  const pa = new Mesh(new PlaneGeometry(0.11, 0.11), new MeshBasicMaterial({ map: screens.pad.tex, toneMapped: false }));
  pa.position.set(0.25, my + 0.08, 0.133);
  const he = new Mesh(new PlaneGeometry(0.11, 0.12), new MeshBasicMaterial({ map: screens.heart.tex, toneMapped: false }));
  he.position.set(0.25, my - 0.08, 0.133);
  g.add(pa, he);
  for (let i = 0; i < 3; i++) led(i === 1 ? "rgba(255,90,150,1)" : "rgba(255,210,90,1)", i === 1 ? glow.pink : glow.gold, 0.21 + i * 0.04, my - 0.2, 0.13, g, leds, i === 1 ? 1.4 : 0);
  // Handle on top.
  rbox(0.3, 0.03, 0.05, 0.015, m.pinkDeep, 0, my + 0.29, -0.12, g);
  return g;
}

function paintHeart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#14203f";
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h * 0.52;
  const s = Math.min(w, h) * 0.3;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s);
  ctx.bezierCurveTo(cx - s * 1.6, cy - s * 0.1, cx - s * 0.7, cy - s * 1.2, cx, cy - s * 0.4);
  ctx.bezierCurveTo(cx + s * 0.7, cy - s * 1.2, cx + s * 1.6, cy - s * 0.1, cx, cy + s);
  ctx.fillStyle = "#1aa39a";
  ctx.fill();
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = "#7ff0e4";
  ctx.stroke();
}

function paintPad(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#14203f";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#2fc4b6";
  ctx.lineWidth = h * 0.12;
  ctx.beginPath();
  ctx.arc(w * 0.4, h / 2, h * 0.26, 0.7, Math.PI * 2 - 0.7);
  ctx.stroke();
  ctx.fillStyle = "#c9a64a";
  ctx.fillRect(w * 0.68, h * 0.32, w * 0.16, h * 0.1);
  ctx.fillRect(w * 0.68, h * 0.56, w * 0.1, h * 0.1);
}

// ------------------------------------------------- floating medical elements

type Floater = { obj: Object3D; base: Vector3; amp: number; speed: number; phase: number; spin: number };

function buildFloaters(count: number, glowTex: Texture, ecgTex: Texture) {
  const group = new Group();
  const floaters: Floater[] = [];
  const capsuleGeo = new CapsuleGeometry(0.09, 0.16, 6, 14);
  const plusGeo = new BoxGeometry(0.26, 0.08, 0.05);
  const tones = ["#34457f", "#4a3f78", "#2c5079", "#563f70"];
  const capMats = tones.map((c) => new MeshStandardMaterial({ color: c, roughness: 0.5, emissive: new Color(c), emissiveIntensity: 0.15 }));
  const plusMats = ["#33467e", "#2d4f78", "#4c3f74"].map((c) => new MeshStandardMaterial({ color: c, roughness: 0.6, emissive: new Color(c), emissiveIntensity: 0.18 }));
  const hs = new Shape();
  hs.moveTo(0, -0.12);
  hs.bezierCurveTo(-0.2, 0.0, -0.14, 0.16, 0, 0.07);
  hs.bezierCurveTo(0.14, 0.16, 0.2, 0.0, 0, -0.12);
  const heartGeo = new ExtrudeGeometry(hs, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  heartGeo.center();
  heartGeo.scale(1.3, 1.3, 1.3);
  const heartMat = new MeshStandardMaterial({ color: "#6a3f78", roughness: 0.5, emissive: new Color("#6a3f78"), emissiveIntensity: 0.15 });
  const ecgMat = new MeshBasicMaterial({ map: ecgTex, transparent: true, opacity: 0.22, depthWrite: false, color: new Color("#9fc8ff") });

  const place = (i: number) => {
    // Spread across the backdrop, behind the machines, in two depth layers.
    const x = (hash(i * 3.1) - 0.5) * 18;
    const y = 2.4 + hash(i * 5.7) * 4.6;
    const z = -4.6 + hash(i * 9.3) * 2.6;
    return new Vector3(x, y, z);
  };
  for (let i = 0; i < count; i++) {
    const kind = i % 7;
    let obj: Object3D;
    if (kind <= 1) {
      // Two-tone capsule.
      const cap = new Group();
      const a = new Mesh(capsuleGeo, capMats[i % capMats.length]);
      const b = new Mesh(new CylinderGeometry(0.092, 0.092, 0.1, 14), plusMats[i % plusMats.length]);
      b.position.y = -0.06;
      cap.add(a, b);
      cap.rotation.set(hash(i) * 3, hash(i + 1) * 3, hash(i + 2) * 3);
      obj = cap;
    } else if (kind <= 3) {
      const plus = new Group();
      const mat = plusMats[i % plusMats.length];
      const h1 = new Mesh(plusGeo, mat);
      const h2 = new Mesh(plusGeo, mat);
      h2.rotation.z = Math.PI / 2;
      plus.add(h1, h2);
      obj = plus;
    } else if (kind === 4) {
      const line = new Mesh(new PlaneGeometry(1.4, 0.35), ecgMat);
      obj = line;
    } else if (kind === 5) {
      // Heart with an ECG trace across it.
      const heart = new Group();
      heart.add(new Mesh(heartGeo, heartMat));
      const trace = new Mesh(new PlaneGeometry(0.7, 0.18), ecgMat);
      trace.position.z = 0.06;
      heart.add(trace);
      obj = heart;
    } else {
      // Simple stethoscope: ear tube arc, hose and chest piece.
      const st = new Group();
      const arc = new Mesh(new TorusGeometry(0.16, 0.014, 8, 24, Math.PI), plusMats[1]);
      arc.rotation.z = Math.PI;
      const hose = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(0, -0.16, 0), new Vector3(0.05, -0.32, 0), new Vector3(0.2, -0.38, 0), new Vector3(0.26, -0.26, 0)]), 20, 0.014, 6), plusMats[1]);
      const bell = new Mesh(new CylinderGeometry(0.06, 0.06, 0.03, 16), capMats[0]);
      bell.rotation.x = Math.PI / 2;
      bell.position.set(0.26, -0.24, 0);
      st.add(arc, hose, bell);
      obj = st;
    }
    const base = place(i);
    obj.position.copy(base);
    obj.scale.setScalar(0.8 + hash(i * 2.3) * 0.8);
    group.add(obj);
    floaters.push({ obj, base, amp: 0.12 + hash(i * 4.4) * 0.2, speed: 0.15 + hash(i * 6.6) * 0.25, phase: hash(i) * 6.28, spin: (hash(i * 8.8) - 0.5) * 0.4 });
  }

  // Blue sparkles.
  const n = count * 4;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (hash(i * 1.37) - 0.5) * 18;
    pos[i * 3 + 1] = 1.8 + hash(i * 2.91) * 5.5;
    pos[i * 3 + 2] = -5 + hash(i * 4.17) * 4.2;
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  const sparkMat = new PointsMaterial({ size: 0.11, map: glowTex, color: new Color("#8fd0ff"), transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true });
  const sparks = new Points(geo, sparkMat);
  group.add(sparks);
  return { group, floaters, sparks, sparkMat };
}

// ------------------------------------------------------------------- scene

type Shot = { look: Vector3; pos: Vector3; fov: number };

export default function HeroScene({ fonts, onReady, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onReady, onFail });
  cb.current = { onReady, onFail };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Build the scene only once the page has painted and the browser is idle,
    // so loading the 3D never blocks scrolling on phones or laptops.
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    const go = () => {
      if (!cancelled) cleanup = build(canvas);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const idle = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 1200 }) : window.setTimeout(go, 200);
    return () => {
      cancelled = true;
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      cleanup?.();
    };
    // The scene is built once; fonts and callbacks are read at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function build(canvas: HTMLCanvasElement): (() => void) | undefined {
    const stage = canvas.parentElement as HTMLElement;
    const lite = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: !lite, alpha: false, powerPreference: lite ? "default" : "high-performance" });
    } catch {
      cb.current.onFail();
      return;
    }
    let disposed = false;
    renderer.setClearColor(new Color(NAVY));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    // The machines never move, so the shadow map is rendered once.
    renderer.shadowMap.autoUpdate = false;

    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), lite ? 0.08 : 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const camera = new PerspectiveCamera(30, 1, 0.05, 80);
    const redraws: (() => void)[] = [];
    const roughTex = tex(noiseCanvas(256, 150, 60, 18, 8), false);
    const grimeTex = tex(noiseCanvas(256, 248, 8, 30, 16));
    const m = makeMats(roughTex, grimeTex);
    const glow = {
      teal: glowTexture("rgba(90,255,200,1)"),
      pink: glowTexture("rgba(255,110,170,1)"),
      gold: glowTexture("rgba(255,215,110,1)"),
      blue: glowTexture("rgba(160,215,255,1)"),
    };
    const leds: Led[] = [];

    const images: Images = { hack: new Image(), crest: new Image() };

    const S = {
      left: new Screen(1120, 832),
      mid: new Screen(1120, 832),
      right: new Screen(1120, 708),
      crest: new Screen(640, 503),
      heart: new Screen(128, 140),
      pad: new Screen(192, 128),
    };
    paintHeart(S.heart.ctx, 128, 140);
    paintPad(S.pad.ctx, 192, 128);

    // Lights: warm key with soft shadows, cool rim, low hemisphere fill.
    const key = new DirectionalLight(0xffe6c4, 2.6);
    key.position.set(-4.5, 8, 6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(lite ? 512 : 1024, lite ? 512 : 1024);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -3, near: 1, far: 25 });
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 6;
    scene.add(key);
    const rim = new DirectionalLight(0x9db6ff, 1.0);
    rim.position.set(6, 4, -2);
    scene.add(rim);
    const fill = new DirectionalLight(0xffd0e0, 0.5);
    fill.position.set(2, 2, 8);
    scene.add(fill);
    scene.add(new HemisphereLight(0xdfe6ff, 0xe8568f, 0.45));

    // Backdrop and floor.
    const wallTex = wallTexture();
    const wall = new Mesh(new PlaneGeometry(80, 26), new MeshBasicMaterial({ map: wallTex, toneMapped: false }));
    wall.position.set(0, 12, -6);
    scene.add(wall);
    const floorTex = floorTexture();
    const floorRough = floorRoughness();
    const floor = new Mesh(new PlaneGeometry(40, 28), new MeshStandardMaterial({ map: floorTex, roughness: 0.85, roughnessMap: floorRough, envMapIntensity: 0.3 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 8);
    floor.receiveShadow = true;
    scene.add(floor);

    // Everything on the floor sits in one rig, turned for a three-quarter view like the poster.
    const rig = new Group();
    scene.add(rig);
    const cabinet = buildCabinet(m, S, fonts, glow, leds, redraws, lite);
    cabinet.position.set(-1.05, 0, 0);
    rig.add(cabinet);
    const desk = buildDesk(m, S, glow, leds, lite);
    desk.position.set(1.42, 0, 0.75);
    desk.rotation.y = 0.05;
    desk.scale.setScalar(0.88);
    rig.add(desk);

    // Cable from the right module down to the floor and into the desk, with connectors.
    const curve = new CatmullRomCurve3([
      new Vector3(0.28, 0.95, 0.5),
      new Vector3(0.42, 0.85, 0.72),
      new Vector3(0.5, 0.35, 1.0),
      new Vector3(0.62, 0.035, 1.25),
      new Vector3(0.86, 0.035, 1.3),
      new Vector3(1.0, 0.2, 1.1),
      new Vector3(1.0, 0.55, 0.95),
    ]);
    const cable = new Mesh(new TubeGeometry(curve, 80, 0.026, 12, false), m.pinkDeep);
    cable.castShadow = true;
    rig.add(cable);
    for (const [u, flip] of [
      [0, -1],
      [1, 1],
    ] as const) {
      const c = new Mesh(new CylinderGeometry(0.04, 0.04, 0.09, 16), m.metal);
      const p = curve.getPointAt(u);
      const tng = curve.getTangentAt(u).multiplyScalar(flip);
      c.position.copy(p).addScaledVector(tng, 0.03);
      c.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tng.normalize());
      c.castShadow = true;
      rig.add(c);
    }

    // Soft contact shadows under each machine.
    const blobMat = new MeshBasicMaterial({ map: shadowBlob(), transparent: true, depthWrite: false });
    const blobA = new Mesh(new PlaneGeometry(1, 1), blobMat);
    blobA.rotation.x = -Math.PI / 2;
    blobA.scale.set(4.2, 1.7, 1);
    blobA.position.set(-1.05, 0.003, 0.05);
    const blobB = new Mesh(new PlaneGeometry(1, 1), blobMat);
    blobB.rotation.x = -Math.PI / 2;
    blobB.scale.set(1.6, 1.2, 1);
    blobB.position.set(1.42, 0.004, 0.75);
    rig.add(blobA, blobB);
    const RIG_YAW = 0.48;
    rig.rotation.y = RIG_YAW;
    rig.updateMatrixWorld(true);
    // Centre the rotated group on the world origin.
    const rigBox = new Box3().setFromObject(cabinet).union(new Box3().setFromObject(desk));
    const rigCentre = rigBox.getCenter(new Vector3());
    rig.position.x -= rigCentre.x;
    rig.position.z -= rigCentre.z;
    rig.updateMatrixWorld(true);
    key.shadow.camera.updateProjectionMatrix();

    const floaters = buildFloaters(lite ? 10 : 22, glow.blue, ecgTexture());
    scene.add(floaters.group);
    renderer.shadowMap.needsUpdate = true;

    // ------------------------------------------------------------ framing
    let width = 1;
    let height = 1;
    let aspect = 1;
    let wide = true;
    const shots: Shot[] = [];
    const MID_SCREEN = rig.localToWorld(new Vector3(-1.05, 1.76, 0.52));
    const SCREENS_ROW = rig.localToWorld(new Vector3(-1.05, 1.72, 0.5));
    const NORMAL = new Vector3(Math.sin(RIG_YAW), 0, Math.cos(RIG_YAW));
    const CENTRE = new Vector3(0, 1.25, 0);

    const fit = (w: number, h: number, fov: number) => {
      const t = Math.tan((fov / 2) * (Math.PI / 180));
      return Math.max(h / 2 / t, w / 2 / (t * aspect));
    };
    const shot = (look: Vector3, dir: Vector3, w: number, h: number, fov: number, lift = 0): Shot => {
      const d = fit(w, h, fov);
      const pos = look.clone().addScaledVector(dir.clone().normalize(), d);
      return { look: look.clone().add(new Vector3(0, lift, 0)), pos, fov };
    };

    const computeShots = () => {
      wide = aspect >= 0.9;
      shots.length = 0;
      // The opening shot looks straight down the room (no yaw, no roll) at the group centre, so the
      // floor edge stays level; the three-quarter view comes from the turned rig.
      const towardScreens = NORMAL.clone().multiplyScalar(0.75).add(new Vector3(0, 0.12, 0.25));
      if (wide) {
        // 0: the poster composition. The title takes the top third, so the look point is raised.
        shots.push(shot(CENTRE, new Vector3(0, 0.38, 1), 6.6, 6.0, 28, 1.2));
        // 1: the three screens, all readable.
        shots.push(shot(SCREENS_ROW, towardScreens, 3.9, 1.9, 26));
        // 2: right up to the middle screen.
        shots.push(shot(MID_SCREEN, NORMAL, 1.3, 0.98, 22));
      } else {
        shots.push(shot(new Vector3(0, 1.15, 0), new Vector3(0, 0.38, 1), 5.4, 5.6, 34, 1.3));
        // On phones the info stage is one screen, centred: the middle one.
        shots.push(shot(MID_SCREEN, NORMAL.clone().add(new Vector3(0, 0.06, 0)), 1.02, 1.3, 32));
        shots.push(shot(MID_SCREEN, NORMAL, 0.94, 0.9, 28));
      }
    };

    const resize = () => {
      width = Math.max(1, stage.clientWidth);
      height = Math.max(1, stage.clientHeight);
      aspect = width / height;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = aspect;
      computeShots();
      for (const s of Object.values(S)) s.key = "";
      render(lastP, lastT);
    };

    // ------------------------------------------------------------ screen states
    const screenState = (p: number, t: number) => {
      const glitchMid = smooth(0.64, 0.69, p) * (1 - smooth(0.71, 0.77, p));
      const midFinal: Content = p >= 0.7 ? { kind: "hack" } : { kind: "prize" };
      let left: Content = { kind: "hack" };
      let right: Content = { kind: "eq" };
      let mid: Content = midFinal;
      let gl = 0;
      let gr = 0;
      let gm = glitchMid;
      if (wide) {
        const idx = cardAt(p, 3);
        if (idx >= 0) {
          left = { kind: "card", card: CARDS[idx * 2], tone: "pink" };
          right = { kind: "card", card: CARDS[idx * 2 + 1], tone: "navy" };
        }
        // A short flicker each time the cards change.
        const edge = (x: number) => Math.max(0, 1 - Math.abs(p - x) / 0.012);
        const e = Math.max(edge(0.17), edge(0.307), edge(0.443), edge(0.58));
        gl = e;
        gr = e;
      } else {
        const idx = cardAt(p, 6);
        if (idx >= 0) mid = { kind: "card", card: CARDS[idx], tone: idx % 2 ? "navy" : "pink" };
        const edge = (x: number) => Math.max(0, 1 - Math.abs(p - x) / 0.01);
        let e = 0;
        for (let i = 0; i <= 6; i++) e = Math.max(e, edge(0.17 + (i * 0.41) / 6));
        gm = Math.max(gm, e);
      }
      // Occasional tiny glitch on the HACK logo, so it feels alive.
      if (p >= 0.77 && hash(Math.floor(t * 2)) > 0.9) gm = Math.max(gm, 0.25);
      return { left, right, mid, gl, gr, gm };
    };

    const idOf = (c: Content) => (c.kind === "card" ? c.card.big : c.kind);
    const update = (s: Screen, c: Content, g: number, t: number) => {
      const anim = c.kind === "eq" || g > 0.01;
      const key = `${idOf(c)}|${g > 0.01 ? Math.floor(t * 24) : 0}|${c.kind === "eq" ? Math.floor(t * 12) : 0}|${anim}`;
      if (key === s.key) return;
      s.key = key;
      s.paint(c, t, g, fonts, images);
    };

    // ------------------------------------------------------------ render
    let lastP = 0;
    let lastT = 0;
    const look = new Vector3();
    const tmpA = new Vector3();
    const tmpB = new Vector3();
    const UP = new Vector3(0, 1, 0);

    function render(p: number, t: number) {
      lastP = p;
      lastT = t;
      if (shots.length < 3) return;
      const st = screenState(p, t);
      update(S.left, st.left, st.gl, t);
      update(S.mid, st.mid, st.gm, t);
      update(S.right, st.right, st.gr, t);
      update(S.crest, { kind: "crest" }, 0, 0);

      const k1 = ease(clamp01((p - 0.03) / 0.15));
      const k2 = ease(clamp01((p - 0.58) / 0.18));
      const [a, b, c] = shots;
      tmpA.lerpVectors(a.pos, b.pos, k1);
      tmpB.lerpVectors(b.pos, c.pos, k2);
      camera.position.copy(k2 > 0 ? tmpB : tmpA);
      tmpA.lerpVectors(a.look, b.look, k1);
      tmpB.lerpVectors(b.look, c.look, k2);
      look.copy(k2 > 0 ? tmpB : tmpA);
      camera.fov = k2 > 0 ? lerp(b.fov, c.fov, k2) : lerp(a.fov, b.fov, k1);
      // During the info beats the camera keeps moving: a slow orbit from -6 to +6 degrees and an 8% push-in.
      const beat = smooth(0.16, 0.6, p);
      const weight = smooth(0.12, 0.2, p) * (1 - k2);
      if (weight > 0) {
        const ang = ((-6 + 12 * beat) * Math.PI) / 180 * weight;
        tmpA.copy(camera.position).sub(look);
        tmpA.applyAxisAngle(UP, ang).multiplyScalar(1 - 0.08 * beat * weight);
        camera.position.copy(look).add(tmpA);
      }
      // Gentle handheld sway that settles as the camera arrives.
      const sway = (1 - k2) * 0.6;
      camera.position.x += Math.sin(t * 0.33) * 0.05 * sway;
      camera.position.y += Math.sin(t * 0.27) * 0.03 * sway;
      camera.lookAt(look);
      camera.updateProjectionMatrix();

      for (const f of floaters.floaters) {
        f.obj.position.set(f.base.x + Math.sin(t * f.speed * 0.6 + f.phase) * f.amp * 1.5, f.base.y + Math.sin(t * f.speed + f.phase) * f.amp, f.base.z);
        f.obj.rotation.z = f.phase + t * f.spin;
        f.obj.rotation.y = t * f.spin * 0.6;
      }
      floaters.sparks.position.y = Math.sin(t * 0.2) * 0.15;
      floaters.sparks.position.x = Math.sin(t * 0.13) * 0.2;
      floaters.sparkMat.opacity = 0.55 + Math.sin(t * 1.3) * 0.15;
      for (const l of leds) {
        if (!l.speed) continue;
        const on = Math.sin(t * l.speed + l.phase) > -0.2 ? 1 : 0.25;
        (l.sprite.material as SpriteMaterial).opacity = l.base * on;
        l.mat.color.setScalar(1).multiplyScalar(on);
      }
      renderer.render(scene, camera);
    }

    // Fonts and images arrive after first paint: repaint every canvas once they are in.
    const repaintAll = () => {
      if (disposed) return;
      redraws.forEach((fn) => fn());
      for (const s of Object.values(S)) s.key = "";
      paintHeart(S.heart.ctx, 128, 140);
      paintPad(S.pad.ctx, 192, 128);
      S.heart.tex.needsUpdate = S.pad.tex.needsUpdate = true;
      render(lastP, lastT);
    };
    images.hack.onload = repaintAll;
    images.crest.onload = repaintAll;
    images.hack.src = "/brand/hack-logo-white.png";
    images.crest.src = "/brand/kmids-crest.png";
    const loadFonts = async () => {
      try {
        await Promise.all([
          document.fonts.load(`600 120px ${fonts.title}`),
          document.fonts.load(`60px ${fonts.pixel}`),
          document.fonts.load(`700 40px ${fonts.label}`),
        ]);
        await document.fonts.ready;
      } catch {
        /* fallbacks stay */
      }
      repaintAll();
    };
    const onFontsDone = () => repaintAll();
    document.fonts.addEventListener?.("loadingdone", onFontsDone);

    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => {
      renderer.shadowMap.needsUpdate = true;
      repaintAll();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();
    void loadFonts();
    // Compile shaders in the background where supported, then show the scene.
    const ready = () => {
      if (!disposed) cb.current.onReady({ render: (p, t) => render(p, t) });
    };
    if (typeof renderer.compileAsync === "function") renderer.compileAsync(scene, camera).then(ready, ready);
    else ready();

    return () => {
      disposed = true;
      ro.disconnect();
      document.fonts.removeEventListener?.("loadingdone", onFontsDone);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      scene.traverse((o) => {
        const mesh = o as Mesh;
        mesh.geometry?.dispose();
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        for (const mat of mats as (Material & { map?: Texture | null })[]) {
          mat.map?.dispose();
          mat.dispose();
        }
      });
      Object.values(S).forEach((s) => s.tex.dispose());
      [roughTex, grimeTex, wallTex, floorTex, floorRough, ...Object.values(glow)].forEach((t) => t.dispose());
      envRT.dispose();
      renderer.dispose();
    };
  }

  return <canvas ref={canvasRef} className="h3d-canvas" aria-hidden="true" />;
}
