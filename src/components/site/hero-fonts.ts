import localFont from "next/font/local";
import { Big_Shoulders, Inter, Silkscreen } from "next/font/google";

/*
 * Event typefaces, all self-hosted by next/font at build time (CSP-safe).
 * Humane: the "KMIDS HACK" title. Upheaval: pixel digits on the machine screens.
 * MN Charcoal: labels, facts and accents, as on the poster.
 * The Google families are only fallbacks in each stack.
 */
export const humane = localFont({
  src: [
    { path: "../../fonts/humane/Humane-SemiBold.otf", weight: "600", style: "normal" },
    { path: "../../fonts/humane/Humane-Bold.otf", weight: "700", style: "normal" },
  ],
  display: "swap",
  fallback: ["Impact", "Arial Narrow", "sans-serif"],
});

export const upheaval = localFont({
  src: "../../fonts/upheaval/Upheaval.ttf",
  weight: "400",
  display: "swap",
  fallback: ["monospace"],
});

/** Brunson: the timeline dates. */
export const brunson = localFont({
  src: "../../fonts/brunson.ttf",
  weight: "400",
  display: "swap",
  fallback: ["Impact", "Arial Narrow", "sans-serif"],
});

export const mnCharcoal = localFont({
  src: [
    { path: "../../fonts/mn-charcoal/MNCharcoal-Light.ttf", weight: "300", style: "normal" },
    { path: "../../fonts/mn-charcoal/MNCharcoal-LightItalic.ttf", weight: "300", style: "italic" },
    { path: "../../fonts/mn-charcoal/MNCharcoal-Regular.ttf", weight: "400", style: "normal" },
    { path: "../../fonts/mn-charcoal/MNCharcoal-Italic.ttf", weight: "400", style: "italic" },
    { path: "../../fonts/mn-charcoal/MNCharcoal-Bold.ttf", weight: "700", style: "normal" },
  ],
  display: "swap",
  fallback: ["Arial Narrow", "sans-serif"],
});

export const bigShoulders = Big_Shoulders({ weight: ["600", "700"], subsets: ["latin"], display: "swap", preload: false });
export const silkscreen = Silkscreen({ weight: ["400", "700"], subsets: ["latin"], display: "swap", preload: false });
export const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "swap" });

/** Full font-family stacks, for CSS variables and canvas text. */
export const FONT_STACK = {
  title: `${humane.style.fontFamily}, ${bigShoulders.style.fontFamily}`,
  pixel: `${upheaval.style.fontFamily}, ${silkscreen.style.fontFamily}`,
  label: mnCharcoal.style.fontFamily,
  date: brunson.style.fontFamily,
  sans: `${inter.style.fontFamily}, Poppins, system-ui, sans-serif`,
};

/** Put the stacks on a wrapper as CSS variables. */
export const fontVars = {
  "--f-title": FONT_STACK.title,
  "--f-pixel": FONT_STACK.pixel,
  "--f-label": FONT_STACK.label,
  "--f-date": FONT_STACK.date,
  "--f-sans": FONT_STACK.sans,
} as Record<string, string>;
