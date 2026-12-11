import { useId } from "react";

/**
 * Inline SVG illustrations for the challenge areas. Isometric, flat shapes
 * with gradients for depth. Decorative only (aria-hidden), so no text inside.
 */

const PINK = "#e0457b";
const PINK_SOFT = "#f7c6d6";
const TEAL = "#2fc4b6";
const GOLD = "#ffd95a";
const NAVY_DEEP = "#18213f";
const CREAM = "#efe6d2";

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-top`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3b4a86" />
        <stop offset="1" stopColor="#2a3566" />
      </linearGradient>
      <linearGradient id={`${id}-left`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#222c58" />
        <stop offset="1" stopColor="#141b36" />
      </linearGradient>
      <linearGradient id={`${id}-right`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1a2347" />
        <stop offset="1" stopColor="#0e1429" />
      </linearGradient>
      <linearGradient id={`${id}-pink`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ff7aa9" />
        <stop offset="1" stopColor={PINK} />
      </linearGradient>
      <linearGradient id={`${id}-teal`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6ee7da" />
        <stop offset="1" stopColor="#1aa39a" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor={PINK} stopOpacity="0.45" />
        <stop offset="1" stopColor={PINK} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** An isometric slab: top, left and right faces. Points are the top face corners. */
function Slab({ id, x, y, w, d, h, top }: { id: string; x: number; y: number; w: number; d: number; h: number; top?: string }) {
  // x,y = back corner of the top face. w runs down-right, d runs down-left.
  const a = [x, y];
  const b = [x + w, y + w / 2];
  const c = [x + w - d, y + w / 2 + d / 2];
  const e = [x - d, y + d / 2];
  const pts = (p: number[][]) => p.map((q) => q.join(",")).join(" ");
  return (
    <g>
      <polygon points={pts([e, c, [c[0], c[1] + h], [e[0], e[1] + h]])} fill={`url(#${id}-left)`} />
      <polygon points={pts([c, b, [b[0], b[1] + h], [c[0], c[1] + h]])} fill={`url(#${id}-right)`} />
      <polygon points={pts([a, b, c, e])} fill={top ?? `url(#${id}-top)`} stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
    </g>
  );
}

function CodeWindow({ id }: { id: string }) {
  return (
    <g>
      <ellipse cx="200" cy="262" rx="150" ry="26" fill="rgba(0,0,0,0.28)" />
      <Slab id={id} x={210} y={70} w={150} d={150} h={14} />
      {/* code lines on the top face, skewed to the iso plane */}
      <g transform="matrix(0.866 0.5 -0.866 0.5 210 70)">
        <rect x="14" y="10" width="130" height="14" rx="3" fill="rgba(255,255,255,0.1)" />
        <circle cx="24" cy="17" r="3" fill={PINK} />
        <circle cx="34" cy="17" r="3" fill={GOLD} />
        <circle cx="44" cy="17" r="3" fill={TEAL} />
        <rect x="14" y="38" width="54" height="7" rx="3" fill={PINK_SOFT} />
        <rect x="74" y="38" width="40" height="7" rx="3" fill={TEAL} />
        <rect x="26" y="54" width="70" height="7" rx="3" fill={CREAM} opacity="0.85" />
        <rect x="26" y="70" width="44" height="7" rx="3" fill={GOLD} />
        <rect x="76" y="70" width="38" height="7" rx="3" fill={PINK_SOFT} />
        <rect x="26" y="86" width="86" height="7" rx="3" fill={CREAM} opacity="0.6" />
        <rect x="14" y="102" width="30" height="7" rx="3" fill={TEAL} />
      </g>
      {/* floating chip */}
      <g transform="translate(262 28)">
        <Slab id={id} x={0} y={0} w={44} d={44} h={10} top={`url(#${id}-pink)`} />
        <path d="M-6 28 L10 20 L26 28 L10 36Z" fill="rgba(255,255,255,0.35)" />
      </g>
      <path d="M284 66 V90" stroke={PINK_SOFT} strokeWidth="2" strokeDasharray="3 4" />
    </g>
  );
}

function HeartPulse({ id }: { id: string }) {
  return (
    <g>
      <ellipse cx="200" cy="262" rx="150" ry="24" fill="rgba(0,0,0,0.28)" />
      <circle cx="200" cy="130" r="110" fill={`url(#${id}-glow)`} />
      <Slab id={id} x={200} y={150} w={120} d={120} h={16} />
      {/* circuit traces on the board */}
      <g transform="matrix(0.866 0.5 -0.866 0.5 200 150)" fill="none" strokeLinecap="round" strokeWidth="2.5">
        <path d="M10 20 H50 V60 H90" stroke={TEAL} />
        <path d="M110 30 V70 H70" stroke={PINK_SOFT} />
        <path d="M20 100 H60 V84" stroke={GOLD} />
        <circle cx="10" cy="20" r="4" fill={TEAL} />
        <circle cx="90" cy="60" r="4" fill={TEAL} />
        <circle cx="110" cy="30" r="4" fill={PINK_SOFT} />
        <circle cx="20" cy="100" r="4" fill={GOLD} />
      </g>
      {/* heart */}
      <g transform="translate(200 40)">
        <path d="M0 78 C-70 28 -34 -22 0 14 C34 -22 70 28 0 78Z" fill={`url(#${id}-pink)`} />
        <path d="M-30 6 C-20 -8 -6 -6 0 6" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="4" strokeLinecap="round" />
      </g>
      {/* pulse line */}
      <path d="M40 150 H130 L150 120 L172 186 L192 130 L210 150 H360" fill="none" stroke={PINK_SOFT} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function ShieldCross({ id }: { id: string }) {
  return (
    <g>
      <ellipse cx="200" cy="264" rx="140" ry="22" fill="rgba(0,0,0,0.28)" />
      <circle cx="200" cy="130" r="108" fill={`url(#${id}-glow)`} />
      {/* shield, extruded by a darker offset copy */}
      <g transform="translate(10 14)" opacity="0.9">
        <path d="M200 30 L292 62 V140 C292 196 250 230 200 252 C150 230 108 196 108 140 V62Z" fill={`url(#${id}-right)`} />
      </g>
      <path d="M200 30 L292 62 V140 C292 196 250 230 200 252 C150 230 108 196 108 140 V62Z" fill={`url(#${id}-top)`} stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
      <path d="M200 46 L278 72 V140 C278 188 242 218 200 238Z" fill="rgba(255,255,255,0.06)" />
      {/* plus */}
      <g>
        <rect x="182" y="96" width="36" height="92" rx="9" fill={`url(#${id}-teal)`} />
        <rect x="154" y="124" width="92" height="36" rx="9" fill={`url(#${id}-teal)`} />
      </g>
      <circle cx="318" cy="70" r="9" fill={GOLD} />
      <circle cx="86" cy="190" r="6" fill={PINK} />
      <circle cx="96" cy="64" r="4" fill={PINK_SOFT} />
    </g>
  );
}

function PhoneApp({ id }: { id: string }) {
  return (
    <g>
      <ellipse cx="200" cy="264" rx="130" ry="22" fill="rgba(0,0,0,0.28)" />
      <circle cx="200" cy="130" r="100" fill={`url(#${id}-glow)`} />
      {/* phone with a visible thickness */}
      <rect x="152" y="38" width="108" height="206" rx="20" fill={`url(#${id}-right)`} />
      <rect x="144" y="30" width="108" height="206" rx="20" fill={`url(#${id}-top)`} stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
      <rect x="154" y="50" width="88" height="166" rx="10" fill={NAVY_DEEP} />
      <rect x="178" y="38" width="40" height="6" rx="3" fill="rgba(255,255,255,0.35)" />
      {/* screen content */}
      <rect x="164" y="64" width="48" height="8" rx="4" fill={PINK_SOFT} />
      <rect x="164" y="82" width="68" height="40" rx="8" fill={`url(#${id}-pink)`} />
      <path d="M172 108 L186 108 L192 94 L200 116 L206 104 L224 104" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="164" y="132" width="30" height="30" rx="8" fill={`url(#${id}-teal)`} />
      <rect x="202" y="132" width="30" height="30" rx="8" fill={GOLD} opacity="0.9" />
      <rect x="164" y="172" width="68" height="8" rx="4" fill={CREAM} opacity="0.7" />
      <rect x="164" y="188" width="48" height="8" rx="4" fill={CREAM} opacity="0.4" />
      {/* floating cards */}
      <g transform="translate(262 70)">
        <rect width="64" height="40" rx="10" fill={`url(#${id}-top)`} stroke="rgba(255,255,255,0.3)" />
        <circle cx="16" cy="20" r="7" fill={TEAL} />
        <rect x="30" y="14" width="26" height="5" rx="2.5" fill={CREAM} />
        <rect x="30" y="24" width="18" height="5" rx="2.5" fill={CREAM} opacity="0.5" />
      </g>
      <g transform="translate(70 150)">
        <rect width="62" height="40" rx="10" fill={`url(#${id}-top)`} stroke="rgba(255,255,255,0.3)" />
        <path d="M12 26 L22 14 L32 22 L50 10" fill="none" stroke={GOLD} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

function ChipDna({ id }: { id: string }) {
  return (
    <g>
      <ellipse cx="200" cy="264" rx="150" ry="24" fill="rgba(0,0,0,0.28)" />
      <Slab id={id} x={200} y={92} w={120} d={120} h={22} />
      <g transform="matrix(0.866 0.5 -0.866 0.5 200 92)">
        <rect x="30" y="30" width="60" height="60" rx="8" fill={`url(#${id}-pink)`} />
        <rect x="42" y="42" width="36" height="36" rx="5" fill="rgba(255,255,255,0.22)" />
        {[18, 38, 58, 78, 98].map((p) => (
          <g key={p} fill={GOLD}>
            <rect x={p} y="8" width="6" height="16" rx="2" />
            <rect x={p} y="96" width="6" height="16" rx="2" />
            <rect x="8" y={p} width="16" height="6" rx="2" />
            <rect x="96" y={p} width="16" height="6" rx="2" />
          </g>
        ))}
      </g>
      {/* DNA helix above */}
      <g fill="none" strokeWidth="4" strokeLinecap="round">
        <path d="M150 20 C190 50 110 80 150 110" stroke={TEAL} />
        <path d="M190 20 C150 50 230 80 190 110" stroke={PINK_SOFT} />
        {[34, 56, 80, 98].map((yy) => (
          <path key={yy} d={`M${158 + (yy % 3) * 3} ${yy} H${182 - (yy % 3) * 3}`} stroke="rgba(255,255,255,0.4)" strokeWidth="3" />
        ))}
      </g>
    </g>
  );
}

const ARTS = [CodeWindow, HeartPulse, ShieldCross, PhoneApp, ChipDna];

export function ThemeArt({ index, className = "" }: { index: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  const Art = ARTS[index % ARTS.length];
  return (
    <svg className={`kh-art ${className}`} viewBox="0 0 400 290" aria-hidden="true" focusable="false">
      <Defs id={id} />
      <Art id={id} />
    </svg>
  );
}
