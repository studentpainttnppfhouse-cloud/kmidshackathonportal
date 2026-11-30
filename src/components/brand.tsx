import Link from "next/link";

/**
 * The mark, on its brand tile.
 *
 * The heart is the same path public/icon.svg draws, so the logo in the sidebar
 * and the icon in the browser tab are the same shape. Both come from
 * scripts/generate-icons.mjs — change the curve there and copy it here, or the
 * two drift apart. The tile stays a flat brand fill rather than the icon's
 * gradient: the gradient's dark end has no contrast-checked token in dark mode,
 * and a white heart on light pink is not readable.
 */
export const MARK_PATH =
  "M32 48C20.5 39.5 12 32.5 12 25.5C12 19.5 16.8 15.5 22.4 15.5" +
  "C26.6 15.5 30.2 18 32 21.4C33.8 18 37.4 15.5 41.6 15.5" +
  "C47.2 15.5 52 19.5 52 25.5C52 32.5 43.5 39.5 32 48Z";

export function Logo({ size = 40, tone = "brand" }: { size?: number; tone?: "brand" | "invert" }) {
  // On a solid pink panel the tile has to flip, or it disappears into its own
  // background. Two tones rather than an opacity trick, so both stay flat.
  const skin =
    tone === "invert" ? "bg-on-brand text-brand-deep" : "bg-brand-solid text-on-brand";
  return (
    <span
      className={`inline-flex items-center justify-center rounded-[14px] ${skin}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="currentColor" style={{ width: size * 0.62 }}>
        <path d={MARK_PATH} />
      </svg>
    </span>
  );
}

/**
 * The HACK logo, linking home. Two files: black ink for light mode and white
 * for dark, swapped by the theme in globals.css (.hs-logo-light / -dark).
 */
export function Wordmark() {
  return (
    <Link href="/dashboard" aria-label="KMIDS Hack, home" className="inline-flex items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hack-logo-black.png" alt="KMIDS Hack" width={477} height={200} className="hs-logo-light h-9 w-auto" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hack-logo-white.png" alt="" aria-hidden="true" width={477} height={200} className="hs-logo-dark h-9 w-auto" />
    </Link>
  );
}
