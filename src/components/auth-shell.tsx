import Link from "next/link";
import type { CSSProperties } from "react";
import "./competition-public.css";
import { fontVars } from "@/components/site/hero-fonts";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  // The same navy poster frame as the public registration pages (PublicShell in
  // competition-public.tsx): blueprint grid, HACK logo, Humane title, and the
  // form on a cream card with the pink trim.
  return (
    <main className="cp-shell cp-auth" style={fontVars as CSSProperties}>
      <div className="cp-grain" aria-hidden="true" />
      <header className="cp-head">
        <Link href="/" className="cp-logo" aria-label="KMIDS HACK 2027 home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/hack-logo-white.png" alt="" width={477} height={200} />
        </Link>
        {subtitle ? <p className="cp-theme">{subtitle}</p> : null}
        <h1 className="cp-auth-title">{title}</h1>
      </header>
      <div className="cp-card hs-card mx-auto w-full max-w-[460px] p-6 sm:p-8">{children}</div>
      {footer ? <div className="cp-foot cp-auth-foot">{footer}</div> : null}
    </main>
  );
}
