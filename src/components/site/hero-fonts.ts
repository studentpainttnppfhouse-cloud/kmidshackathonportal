import { Anton, Caveat, Special_Elite } from "next/font/google";

/** Fonts for the 3D hero only. Self-hosted by next/font at build time. */
export const heroDisplay = Anton({ weight: "400", subsets: ["latin"], display: "swap" });
export const heroTypewriter = Special_Elite({ weight: "400", subsets: ["latin"], display: "swap" });
export const heroHand = Caveat({ subsets: ["latin"], display: "swap" });
