"use client";

import { useEffect, useState } from "react";

export type SiteNavLink = { href: string; label: string };

/**
 * The top bar. It floats over the hero and turns solid white once the page scrolls.
 * On a phone the links fold into a simple menu.
 */
export function SiteNav({
  links,
  registerHref,
  staffHref,
  staffLabel,
  floating = true,
}: {
  links: SiteNavLink[];
  registerHref: string;
  /** Where the staff link goes: /login, or /dashboard when already signed in. */
  staffHref: string;
  staffLabel: string;
  /** True when the light hero is first, so the bar can sit clear over it. */
  floating?: boolean;
}) {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="kh-nav" data-solid={solid || !floating} data-open={open}>
      <div className="kh-wrap kh-wrap--wide">
        <div className="kh-nav-bar">
          <a className="kh-wordmark" href="#top" onClick={() => setOpen(false)}>
            KMIDS HACK 2027
          </a>
          <nav aria-label="Page sections">
            <ul className="kh-nav-links">
              {links.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="kh-nav-end">
            {/* Future: a "Participant login" link can sit beside this one. */}
            <a className="kh-staff" href={staffHref}>
              {staffLabel}
            </a>
            <a className="kh-pill" href={registerHref} onClick={() => setOpen(false)}>
              Register
            </a>
            <button
              type="button"
              className="kh-menu-btn"
              aria-expanded={open}
              aria-controls="kh-mobile-menu"
              onClick={() => setOpen((value) => !value)}
            >
              <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                {open ? "Close menu" : "Open menu"}
              </span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        <nav id="kh-mobile-menu" className="kh-mobile-menu" aria-label="Page sections, menu">
          <ul>
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href} onClick={() => setOpen(false)}>
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a href={staffHref} onClick={() => setOpen(false)}>
                {staffLabel}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
