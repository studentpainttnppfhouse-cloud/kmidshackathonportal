import type { CSSProperties } from "react";
import Link from "next/link";
import { fontVars } from "@/components/site/hero-fonts";

/*
 * The 404 sits on the event's navy blueprint grid, like the homepage hero:
 * a giant Humane number, a yellow label, and the pink pill button. Styles live
 * in globals.css under .hs-404.
 */
export default function NotFound() {
  return (
    <main className="hs-404" style={fontVars as CSSProperties}>
      <p className="hs-404-label">Error</p>
      <h1 className="hs-404-code">
        4<span>0</span>4
      </h1>
      <p className="hs-404-text">That page does not exist, or the link has moved.</p>
      <Link href="/" className="hs-404-home">
        Home
      </Link>
      <Link href="/dashboard" className="hs-404-staff">
        Staff: go to the dashboard
      </Link>
    </main>
  );
}
