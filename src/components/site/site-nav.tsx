"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApplicantSignedIn } from "@/components/applicant-nav";

export type SiteNavLink = { href: string; label: string };

/**
 * The top bar. It floats over the hero and turns solid white once the page scrolls.
 * On a phone the links fold into a simple menu.
 */
export function SiteNav({
  links,
  registerHref,
  floating = true,
}: {
  links: SiteNavLink[];
  registerHref: string;
  /** True when the light hero is first, so the bar can sit clear over it. */
  floating?: boolean;
}) {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("");
  // "Login" for visitors, "Applications" once signed in as an applicant.
  const signedIn = useApplicantSignedIn();
  const accountHref = signedIn ? "/applications" : "/applicant/login";
  const accountLabel = signedIn ? "Applications" : "Sign in";
  // Anchor links only work on the homepage; elsewhere they point back to it.
  const onHome = usePathname() === "/";
  const resolve = (href: string) => (!onHome && href.startsWith("#") ? `/${href}` : href);
  const infoActive = usePathname().startsWith("/info");

  // Underline the link whose section is in the middle of the screen.
  const hrefs = links.map((l) => l.href).join(" ");
  useEffect(() => {
    const targets = hrefs
      .split(" ")
      .map((h) => document.getElementById(h.replace(/^#/, "")))
      .filter((el): el is HTMLElement => Boolean(el));
    if (targets.length === 0 || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(`#${e.target.id}`);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    targets.forEach((t) => io.observe(t));
    const onTop = () => {
      if (window.scrollY < window.innerHeight) setActive("");
    };
    window.addEventListener("scroll", onTop, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onTop);
    };
  }, [hrefs]);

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
          <a className="kh-wordmark kh-wordmark--logo" href={onHome ? "#top" : "/"} onClick={() => setOpen(false)} aria-label="KMIDS HACK 2027, back to top">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/hack-logo-white.png" alt="" width={477} height={200} />
          </a>
          <nav aria-label="Page sections">
            <ul className="kh-nav-links">
              {links.map((link) => (
                <li key={link.href}>
                  <a href={resolve(link.href)} aria-current={onHome && active === link.href ? "true" : undefined}>
                    {link.label}
                  </a>
                </li>
              ))}
              <li><a href="/info/about" aria-current={infoActive ? "page" : undefined}>Information</a></li>
              {!signedIn && <li><a href={accountHref}>{accountLabel}</a></li>}
            </ul>
          </nav>
          <div className="kh-nav-end">
            <a className="kh-pill" href={registerHref} onClick={() => setOpen(false)}>
              {signedIn ? "My application" : "Register"}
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
                <a href={resolve(link.href)} onClick={() => setOpen(false)}>
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a href="/info/about" onClick={() => setOpen(false)}>
                Information
              </a>
            </li>
            <li>
              <a href={accountHref} onClick={() => setOpen(false)}>
                {accountLabel}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
