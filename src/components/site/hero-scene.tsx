"use client";

import { useEffect, useRef } from "react";
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type HeroFonts = { display: string; mono: string };
export type AnchorPx = { x: number; y: number; ok: boolean };
export type SceneApi = {
  /** Draw one frame. p is scroll progress 0..1, t is seconds. Returns the screen position of the four annotation targets. */
  render: (p: number, t: number) => AnchorPx[];
};

type Props = {
  fonts: HeroFonts;
  onReady: (api: SceneApi) => void;
  onFail: () => void;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeInOut = (k: number) => -(Math.cos(Math.PI * k) - 1) / 2;

const NAVY = "#1f2a4f";
const PINK = "#e0457b";
const CREAM = "#efe6d2";

// ---------------------------------------------------------------- textures

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function canvasTexture(w: number, h: number, paint: Painter, redraws: (() => void)[]) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  paint(ctx, w, h);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  redraws.push(() => {
    ctx.clearRect(0, 0, w, h);
    paint(ctx, w, h);
    tex.needsUpdate = true;
  });
  return tex;
}

function scanlines(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "rgba(60,0,30,0.10)";
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1.5);
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.95);
  g.addColorStop(0, "rgba(255,255,255,0.10)");
  g.addColorStop(1, "rgba(60,0,30,0.38)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function paintHack(f: HeroFonts): Painter {
  return (ctx, w, h) => {
    ctx.fillStyle = "#ee6a9d";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${h * 0.62}px ${f.display}`;
    ctx.lineWidth = h * 0.035;
    ctx.strokeStyle = "#a81f57";
    ctx.strokeText("HACK", w / 2, h * 0.52);
    ctx.fillStyle = "#fff3df";
    ctx.fillText("HACK", w / 2, h * 0.52);
    ctx.font = `bold ${h * 0.085}px ${f.mono}`;
    ctx.fillStyle = "#fff3df";
    ctx.fillText("KMIDS", w * 0.72, h * 0.2);
    ctx.strokeStyle = "#fff3df";
    ctx.lineWidth = h * 0.012;
    ctx.beginPath();
    const y = h * 0.86;
    ctx.moveTo(w * 0.16, y);
    ctx.lineTo(w * 0.38, y);
    ctx.lineTo(w * 0.42, y - h * 0.07);
    ctx.lineTo(w * 0.47, y + h * 0.08);
    ctx.lineTo(w * 0.51, y - h * 0.04);
    ctx.lineTo(w * 0.55, y);
    ctx.lineTo(w * 0.84, y);
    ctx.stroke();
    scanlines(ctx, w, h);
  };
}

function paintPrize(f: HeroFonts): Painter {
  return (ctx, w, h) => {
    ctx.fillStyle = "#e85a93";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff3df";
    ctx.font = `bold ${h * 0.12}px ${f.mono}`;
    ctx.fillText("TOTAL PRIZE", w / 2, h * 0.17);
    ctx.font = `${h * 0.56}px ${f.display}`;
    ctx.lineWidth = h * 0.028;
    ctx.strokeStyle = "#a81f57";
    ctx.lineJoin = "round";
    ctx.strokeText("XX,XXX+", w / 2, h * 0.6, w * 0.86);
    ctx.fillText("XX,XXX+", w / 2, h * 0.6, w * 0.86);
    scanlines(ctx, w, h);
  };
}

function paintBars(t: number): Painter {
  return (ctx, w, h) => {
    ctx.fillStyle = "#24152f";
    ctx.fillRect(0, 0, w, h);
    const cols = 14;
    const rows = 10;
    const gap = w * 0.012;
    const cw = (w - gap * (cols + 1)) / cols;
    const rh = (h * 0.86 - gap * (rows + 1)) / rows;
    for (let c = 0; c < cols; c++) {
      const level = 0.25 + 0.75 * Math.abs(Math.sin(t * (1.3 + (c % 5) * 0.37) + c * 1.7));
      const lit = Math.round(level * rows);
      for (let r = 0; r < rows; r++) {
        const on = r < lit;
        const x = gap + c * (cw + gap);
        const y = h * 0.93 - (r + 1) * (rh + gap);
        ctx.fillStyle = on ? (r > rows * 0.7 ? "#ff7ab0" : r > rows * 0.4 ? "#e0457b" : "#1aa39a") : "rgba(255,255,255,0.06)";
        ctx.fillRect(x, y, cw, rh);
      }
    }
    scanlines(ctx, w, h);
  };
}

function paintKeypad(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#e0457b";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#f6b3cc";
  const cols = 3;
  for (let i = 0; i < cols; i++) {
    const pw = w / cols;
    for (let x = 0; x < 6; x++) {
      for (let y = 0; y < 5; y++) {
        ctx.fillRect(i * pw + 8 + x * ((pw - 16) / 6) + 2, 8 + y * ((h - 16) / 5) + 2, (pw - 16) / 6 - 4, (h - 16) / 5 - 4);
      }
    }
    ctx.fillStyle = "#efe6d2";
    ctx.fillRect(i * pw - 2, 0, 5, h);
    ctx.fillStyle = "#f6b3cc";
  }
}

function paintKeyboard(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#c83a6e";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#ff8db8";
  const cols = 14;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(10 + c * ((w - 20) / cols) + 2, 10 + r * ((h - 20) / rows) + 2, (w - 20) / cols - 4, (h - 20) / rows - 4);
    }
  }
}

function paintCrest(f: HeroFonts): Painter {
  return (ctx, w, h) => {
    const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h);
    bg.addColorStop(0, "#f7a9c6");
    bg.addColorStop(1, "#d65a8b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const top = h * 0.14;
    const sw = w * 0.3;
    const sh = h * 0.72;
    ctx.beginPath();
    ctx.moveTo(cx - sw, top);
    ctx.lineTo(cx + sw, top);
    ctx.lineTo(cx + sw, top + sh * 0.55);
    ctx.quadraticCurveTo(cx + sw, top + sh * 0.9, cx, top + sh);
    ctx.quadraticCurveTo(cx - sw, top + sh * 0.9, cx - sw, top + sh * 0.55);
    ctx.closePath();
    ctx.fillStyle = "#fff3df";
    ctx.fill();
    ctx.lineWidth = h * 0.03;
    ctx.strokeStyle = "#c9a64a";
    ctx.stroke();
    ctx.fillStyle = "#2a3a78";
    ctx.fillRect(cx - sw * 0.82, top + sh * 0.08, sw * 1.64, sh * 0.2);
    ctx.fillStyle = "#fff3df";
    ctx.font = `bold ${h * 0.09}px ${f.mono}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("KMIDS", cx, top + sh * 0.18);
    ctx.fillStyle = "#1aa39a";
    ctx.beginPath();
    ctx.arc(cx, top + sh * 0.52, sw * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c9a64a";
    ctx.fillRect(cx - sw * 0.05, top + sh * 0.36, sw * 0.1, sw * 0.64);
    ctx.fillRect(cx - sw * 0.32, top + sh * 0.5, sw * 0.64, sw * 0.1);
    scanlines(ctx, w, h);
  };
}

function paintHeart(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#14203f";
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h * 0.5;
  const s = Math.min(w, h) * 0.34;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s);
  ctx.bezierCurveTo(cx - s * 1.6, cy - s * 0.1, cx - s * 0.7, cy - s * 1.2, cx, cy - s * 0.4);
  ctx.bezierCurveTo(cx + s * 0.7, cy - s * 1.2, cx + s * 1.6, cy - s * 0.1, cx, cy + s);
  ctx.fillStyle = "#1aa39a";
  ctx.fill();
  ctx.lineWidth = s * 0.14;
  ctx.strokeStyle = "#7ff0e4";
  ctx.stroke();
  ctx.strokeStyle = "#14203f";
  ctx.lineWidth = s * 0.1;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.9, cy + s * 0.1);
  ctx.lineTo(cx - s * 0.3, cy + s * 0.1);
  ctx.lineTo(cx - s * 0.1, cy - s * 0.3);
  ctx.lineTo(cx + s * 0.15, cy + s * 0.45);
  ctx.lineTo(cx + s * 0.35, cy + s * 0.1);
  ctx.lineTo(cx + s * 0.9, cy + s * 0.1);
  ctx.stroke();
}

function paintTealPad(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#14203f";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#1aa39a";
  ctx.lineWidth = h * 0.12;
  ctx.beginPath();
  ctx.arc(w * 0.42, h / 2, h * 0.3, 0.6, Math.PI * 2 - 0.6);
  ctx.stroke();
  ctx.fillStyle = "#c9a64a";
  ctx.fillRect(w * 0.7, h * 0.3, w * 0.18, h * 0.12);
  ctx.fillRect(w * 0.7, h * 0.55, w * 0.12, h * 0.12);
}

function paintLabel(f: HeroFonts): Painter {
  return (ctx, w, h) => {
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = "#2b2733";
    ctx.font = `${h * 0.52}px ${f.display}`;
    ctx.fillText("CHRONOBYTE", w * 0.02, h * 0.55);
    ctx.fillStyle = PINK;
    ctx.font = `bold ${h * 0.24}px ${f.mono}`;
    ctx.fillText("MEDICAL", w * 0.02, h * 0.88);
  };
}

function gridTexture(size: number, bg: string, line: string, lineWidth: number, repeat: [number, number]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = line;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(lineWidth / 2, lineWidth / 2, size - lineWidth, size - lineWidth);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 16;
  return tex;
}

function blobTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(70,10,40,0.55)");
  g.addColorStop(0.6, "rgba(70,10,40,0.22)");
  g.addColorStop(1, "rgba(70,10,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------------ models

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) (m.geometry as BufferGeometry).dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats as (Material & Record<string, unknown>)[]) {
      for (const key of ["map", "emissiveMap"]) {
        const tex = mat[key] as Texture | undefined;
        if (tex && "dispose" in tex) tex.dispose();
      }
      mat.dispose();
    }
  });
}

type Mats = Record<"cream" | "creamShade" | "pink" | "pinkDeep" | "bezel" | "dark" | "teal" | "gold", MeshStandardMaterial>;

function makeMats(): Mats {
  const std = (color: string, roughness = 0.6) => new MeshStandardMaterial({ color: new Color(color), roughness, metalness: 0.02 });
  return {
    cream: std(CREAM, 0.62),
    creamShade: std("#d6c9aa", 0.7),
    pink: std(PINK, 0.5),
    pinkDeep: std("#a92a5c", 0.5),
    bezel: std("#7d1f48", 0.4),
    dark: std("#2b2733", 0.7),
    teal: std("#1aa39a", 0.5),
    gold: std("#c9a64a", 0.45),
  };
}

function rbox(w: number, h: number, d: number, r: number, mat: Material, x = 0, y = 0, z = 0, parent?: Object3D) {
  const radius = Math.max(0.004, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent?.add(mesh);
  return mesh;
}

function screenPlane(w: number, h: number, tex: Texture, x: number, y: number, z: number, parent: Object3D) {
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: tex, toneMapped: false }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function decalPlane(w: number, h: number, tex: Texture, x: number, y: number, z: number, parent: Object3D, flat = false) {
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: tex, roughness: 0.7, transparent: true }));
  mesh.position.set(x, y, z);
  if (flat) mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildCabinet(m: Mats, fonts: HeroFonts, redraws: (() => void)[]): { group: Group; barsTex: CanvasTexture; barsCanvas: HTMLCanvasElement } {
  const g = new Group();
  // Plinth, with a dark kick strip underneath and the maker's label.
  rbox(3.2, 0.14, 1.1, 0.04, m.dark, 0, 0.07, 0.02, g);
  rbox(3.1, 0.3, 1.02, 0.05, m.cream, 0, 0.29, 0, g);
  decalPlane(1.5, 0.2, canvasTexture(768, 100, paintLabel(fonts), redraws), -0.8, 0.28, 0.512, g);

  // Back riser and the stepped fin on the left, with pink ribs.
  rbox(3.1, 2.46, 0.3, 0.06, m.cream, 0, 1.27, -0.5, g);
  rbox(0.3, 2.6, 0.8, 0.05, m.cream, -1.6, 1.34, -0.1, g);
  for (let i = 0; i < 6; i++) rbox(0.12, 0.06, 0.7, 0.02, m.pink, -1.74, 0.75 + i * 0.2, 0.05, g);

  for (let i = 0; i < 3; i++) {
    const x = i - 1;
    rbox(0.98, 0.62, 0.96, 0.04, m.cream, x, 0.75, 0, g); // drawer body
    rbox(0.9, 0.012, 0.01, 0.004, m.creamShade, x, 0.62, 0.483, g);
    rbox(0.34, 0.05, 0.08, 0.02, m.creamShade, x, 0.86, 0.5, g); // handle
    rbox(0.98, 0.9, 0.9, 0.05, m.cream, x, 1.69, -0.02, g); // console
  }
  rbox(3.0, 0.18, 1.0, 0.04, m.pink, 0, 1.15, 0.02, g); // stripe
  rbox(3.04, 0.2, 0.98, 0.04, m.pink, 0, 2.24, 0, g); // header
  for (let i = 0; i < 3; i++) rbox(0.84, 0.09, 0.02, 0.02, m.pinkDeep, i - 1, 2.24, 0.495, g);

  // Left and middle CRTs.
  const screens: [number, (f: HeroFonts) => Painter][] = [
    [-1, paintHack],
    [0, paintPrize],
  ];
  for (const [x, paint] of screens) {
    rbox(0.82, 0.64, 0.12, 0.07, m.bezel, x, 1.72, 0.46, g);
    screenPlane(0.68, 0.5, canvasTexture(1024, 752, paint(fonts), redraws), x, 1.72, 0.524, g);
    rbox(0.86, 0.08, 0.3, 0.03, m.cream, x, 1.36, 0.6, g); // shelf
    decalPlane(0.7, 0.22, canvasTexture(512, 160, paintKeypad, redraws), x, 1.405, 0.62, g, true);
  }
  // Right module: bar display, slots, printer.
  rbox(0.86, 0.56, 0.1, 0.06, m.dark, 1, 1.8, 0.46, g);
  const barsCanvas = document.createElement("canvas");
  barsCanvas.width = 512;
  barsCanvas.height = 330;
  const barsCtx = barsCanvas.getContext("2d")!;
  paintBars(0)(barsCtx, 512, 330);
  const barsTex = new CanvasTexture(barsCanvas);
  barsTex.colorSpace = SRGBColorSpace;
  screenPlane(0.76, 0.46, barsTex, 1, 1.8, 0.512, g);
  rbox(0.3, 0.07, 0.04, 0.02, m.pink, 0.84, 1.46, 0.46, g);
  rbox(0.3, 0.07, 0.04, 0.02, m.pink, 1.18, 1.46, 0.46, g);
  rbox(0.7, 0.2, 0.5, 0.05, m.cream, 1, 1.3, 0.55, g);
  const roller = new Mesh(new CylinderGeometry(0.05, 0.05, 0.56, 20), m.pink);
  roller.rotation.z = Math.PI / 2;
  roller.position.set(0.96, 1.46, 0.62);
  roller.castShadow = true;
  g.add(roller);
  rbox(0.5, 0.03, 0.2, 0.01, m.dark, 1.04, 1.405, 0.62, g);
  return { group: g, barsTex, barsCanvas };
}

function buildDesk(m: Mats, fonts: HeroFonts, redraws: (() => void)[]) {
  const g = new Group();
  const legGeo = new CylinderGeometry(0.025, 0.025, 0.36, 10);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new Mesh(legGeo, m.creamShade);
      leg.position.set(sx * 0.5, 0.18, sz * 0.36);
      leg.castShadow = true;
      g.add(leg);
    }
  }
  rbox(1.1, 0.78, 0.8, 0.05, m.cream, 0, 0.74, 0, g);
  for (let i = 0; i < 3; i++) {
    const y = 0.5 + i * 0.25;
    rbox(0.98, 0.22, 0.04, 0.025, m.pink, 0, y, 0.4, g);
    rbox(0.22, 0.05, 0.06, 0.02, m.cream, 0, y, 0.44, g);
  }
  rbox(1.16, 0.06, 0.86, 0.03, m.cream, 0, 1.16, 0, g);

  const y0 = 1.19;
  rbox(0.76, 0.1, 0.44, 0.04, m.cream, 0, y0 + 0.05, 0.18, g); // keyboard deck
  decalPlane(0.62, 0.22, canvasTexture(512, 180, paintKeyboard, redraws), 0, y0 + 0.103, 0.2, g, true);
  const ball = new Mesh(new SphereGeometry(0.04, 16, 12), m.pinkDeep);
  ball.position.set(0.33, y0 + 0.13, 0.25);
  ball.castShadow = true;
  g.add(ball);
  rbox(0.72, 0.22, 0.4, 0.04, m.cream, 0, y0 + 0.21, -0.08, g); // vent block
  for (let i = 0; i < 4; i++) rbox(0.26, 0.018, 0.012, 0.006, m.pink, 0.17, y0 + 0.14 + i * 0.04, 0.125, g);
  screenPlane(0.2, 0.13, canvasTexture(256, 168, paintTealPad, redraws), -0.22, y0 + 0.21, 0.126, g);
  rbox(0.68, 0.54, 0.46, 0.1, m.pink, 0, y0 + 0.59, -0.1, g); // CRT housing
  rbox(0.5, 0.4, 0.3, 0.08, m.cream, 0, y0 + 0.59, -0.42, g);
  rbox(0.5, 0.4, 0.06, 0.06, m.bezel, -0.05, y0 + 0.59, 0.14, g);
  screenPlane(0.4, 0.3, canvasTexture(512, 384, paintCrest(fonts), redraws), -0.05, y0 + 0.59, 0.174, g);
  screenPlane(0.11, 0.11, canvasTexture(128, 128, paintTealPad, redraws), 0.26, y0 + 0.68, 0.132, g);
  screenPlane(0.11, 0.13, canvasTexture(128, 150, paintHeart, redraws), 0.26, y0 + 0.52, 0.132, g);
  return g;
}

// ------------------------------------------------------------------- scene

type Layout = {
  fov: number;
  pos: Vector3;
  look: Vector3;
  deskPos: Vector3;
  deskScale: number;
};

export default function HeroScene({ fonts, onReady, onFail }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onReady, onFail });
  cb.current = { onReady, onFail };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stage = canvas.parentElement as HTMLElement;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      cb.current.onFail();
      return;
    }
    let disposed = false;
    renderer.setClearColor(new Color(NAVY));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;

    const scene = new Scene();
    const camera = new PerspectiveCamera(30, 1, 0.05, 80);
    const redraws: (() => void)[] = [];
    const mats = makeMats();

    // Lights: warm key from the front left, cool fill from the right, soft ambient.
    const key = new DirectionalLight(0xffe0b8, 3.1);
    key.position.set(-5, 8, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -4;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
    scene.add(key);
    const fill = new DirectionalLight(0x9db6ff, 1.05);
    fill.position.set(7, 3.5, 5);
    scene.add(fill);
    scene.add(new HemisphereLight(0xdfe6ff, 0xe8568f, 0.7));

    // Backdrop and floor.
    const wallTex = gridTexture(256, NAVY, "#2e3d73", 2, [40, 14]);
    const wall = new Mesh(new PlaneGeometry(90, 31), new MeshBasicMaterial({ map: wallTex, toneMapped: false }));
    wall.position.set(0, 12.5, -6);
    scene.add(wall);
    const floorTex = gridTexture(256, "#e8568f", "#f7a8c8", 3, [44, 12]);
    floorTex.center.set(0.5, 0.5);
    floorTex.rotation = 0.5;
    const floor = new Mesh(new PlaneGeometry(90, 24), new MeshStandardMaterial({ map: floorTex, roughness: 0.95, metalness: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 6);
    floor.receiveShadow = true;
    scene.add(floor);

    const cabinet = buildCabinet(mats, fonts, redraws);
    cabinet.group.position.set(-1.7, 0, 0);
    scene.add(cabinet.group);
    const desk = buildDesk(mats, fonts, redraws);
    scene.add(desk);

    const cable = new Mesh(
      new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(-0.64, 0.86, 0.54),
          new Vector3(-0.46, 0.62, 0.9),
          new Vector3(-0.05, 0.38, 1.18),
          new Vector3(0.26, 0.2, 1.1),
          new Vector3(0.44, 0.1, 0.98),
        ]),
        56,
        0.035,
        10,
        false,
      ),
      mats.pinkDeep,
    );
    cable.castShadow = true;
    scene.add(cable);

    const blobMat = new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false });
    const blobA = new Mesh(new PlaneGeometry(1, 1), blobMat);
    blobA.rotation.x = -Math.PI / 2;
    blobA.scale.set(4.4, 1.9, 1);
    blobA.position.set(-1.7, 0.004, 0.15);
    scene.add(blobA);
    const blobB = new Mesh(new PlaneGeometry(1, 1), blobMat);
    blobB.rotation.x = -Math.PI / 2;
    scene.add(blobB);

    // Fonts arrive after first paint: redraw every canvas once they have loaded.
    const loadFonts = async () => {
      try {
        await Promise.all([document.fonts.load(`64px ${fonts.display}`), document.fonts.load(`bold 24px ${fonts.mono}`)]);
        if (!disposed) {
          redraws.forEach((fn) => fn());
          render(lastP, lastT, true);
        }
      } catch {
        /* the fallback fonts stay */
      }
    };

    // ------------------------------------------------------------ layout
    let layout: Layout;
    let width = 1;
    let height = 1;
    let aspect = 1;
    const endPos = new Vector3();
    const endLook = new Vector3();
    let endFov = 20;
    const SCREEN = new Vector3(-1.7, 1.72, 0.524);

    const computeLayout = () => {
      if (aspect >= 1) {
        layout = {
          fov: 30,
          pos: new Vector3(-0.05, 2.1, 8.7),
          look: new Vector3(-0.05, 2.2, 0.2),
          deskPos: new Vector3(0.85, 0, 0.95),
          deskScale: 0.85,
        };
      } else {
        const fov = 36;
        const dist = Math.min(2.65 / (Math.tan((fov / 2) * (Math.PI / 180)) * aspect), 22);
        layout = {
          fov,
          pos: new Vector3(-0.7, 2.2, dist),
          look: new Vector3(-0.7, 3.9 + (aspect < 0.6 ? 0.3 : 0.2), 0),
          deskPos: new Vector3(0.7, 0, 0.9),
          deskScale: 0.8,
        };
      }
      desk.position.copy(layout.deskPos);
      desk.scale.setScalar(layout.deskScale);
      blobB.scale.set(1.9 * layout.deskScale, 1.4 * layout.deskScale, 1);
      blobB.position.set(layout.deskPos.x, 0.005, layout.deskPos.z);

      endFov = 22;
      const tanHalf = Math.tan((endFov / 2) * (Math.PI / 180));
      const dist = Math.max(0.56 / 2 / tanHalf, 0.74 / 2 / (tanHalf * aspect));
      endPos.set(SCREEN.x, SCREEN.y, SCREEN.z + dist);
      endLook.copy(SCREEN);
    };

    const resize = () => {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      width = w;
      height = h;
      aspect = w / h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = aspect;
      computeLayout();
      render(lastP, lastT, true);
    };

    // ------------------------------------------------------------ render
    let lastP = 0;
    let lastT = 0;
    let lastBars = -1;
    const look = new Vector3();
    const tmp = new Vector3();
    const anchors: AnchorPx[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, ok: false }));

    const project = (v: Vector3, out: AnchorPx) => {
      tmp.copy(v).project(camera);
      out.x = (tmp.x * 0.5 + 0.5) * width;
      out.y = (-tmp.y * 0.5 + 0.5) * height;
      out.ok = tmp.z > -1 && tmp.z < 1;
    };

    function render(p: number, t: number, force = false) {
      lastP = p;
      lastT = t;
      if (!layout) return anchors;
      if (force || (t - lastBars > 0.08 && p < 0.97)) {
        lastBars = t;
        paintBars(t)(cabinet.barsCanvas.getContext("2d")!, 512, 330);
        cabinet.barsTex.needsUpdate = true;
      }
      const k = easeInOut(clamp01((p - 0.03) / 0.88));
      camera.fov = lerp(layout.fov, endFov, k);
      camera.position.lerpVectors(layout.pos, endPos, k);
      const sway = (1 - k) * 0.5;
      camera.position.x += Math.sin(t * 0.35) * 0.05 * sway;
      camera.position.y += Math.sin(t * 0.27) * 0.03 * sway;
      look.lerpVectors(layout.look, endLook, k);
      camera.lookAt(look);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);

      // Annotation targets: date (computer), prize (middle screen), grades (left screen), round (drawers).
      camera.updateMatrixWorld();
      desk.updateMatrixWorld(true);
      project(desk.localToWorld(tmp.set(0, 1.19 + 0.82, 0.12)).clone(), anchors[0]);
      project(cabinet.group.localToWorld(tmp.set(0, 2.05, 0.55)).clone(), anchors[1]);
      project(cabinet.group.localToWorld(tmp.set(-1, 2.05, 0.55)).clone(), anchors[2]);
      project(cabinet.group.localToWorld(tmp.set(1, 2.1, 0.55)).clone(), anchors[3]);
      return anchors;
    }

    const onLost = (e: Event) => e.preventDefault();
    const onRestored = () => render(lastP, lastT, true);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();
    void loadFonts();
    cb.current.onReady({ render: (p, t) => render(p, t) });

    return () => {
      disposed = true;
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      disposeTree(scene);
      wallTex.dispose();
      floorTex.dispose();
      Object.values(mats).forEach((mat) => mat.dispose());
      renderer.dispose();
    };
    // The scene is built once; fonts and callbacks are read at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={canvasRef} className="h3d-canvas" aria-hidden="true" />;
}
