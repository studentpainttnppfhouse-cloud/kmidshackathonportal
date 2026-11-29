import type { ReactNode } from "react";
import "./site.css";
import { renderMarkdown } from "@/lib/markdown";
import { safeHref } from "@/lib/url";
import {
  HELP_EMAIL,
  REGISTER_EXTERNAL,
  REGISTER_INTERNAL,
  SECTION_ANCHOR,
  SUPPORT_EMAIL,
  siteImageUrl,
  visibleSections,
  type ImageSlot,
  type Section,
  type SectionOf,
  type SiteContent,
} from "@/lib/site/content";
import { SiteNav, type SiteNavLink } from "@/components/site/site-nav";
import { Countdown } from "@/components/site/countdown";
import { AGREED_OPENS_AT } from "@/lib/competition/install";

const OPENS_AT_ISO = AGREED_OPENS_AT.toISOString();

/**
 * The public page. One component renders both the live page and the staff
 * preview, so what a head checks is what visitors get. It is a server
 * component: the only client code is the top bar.
 */

const NAV_LABEL: Partial<Record<Section["type"], string>> = {
  about: "About",
  tracks: "Tracks",
  timeline: "Timeline",
  prizes: "Prizes",
  how: "How it works",
  faq: "FAQ",
  contact: "Contact",
};
const NAV_ORDER: Section["type"][] = ["about", "tracks", "timeline", "prizes", "how", "faq", "contact"];

/** A picture, or a dashed placeholder that shows where one will go. */
function Slot({
  slot,
  label,
  ratio,
  eager = false,
  contain = false,
}: {
  slot: ImageSlot;
  label: string;
  ratio: [number, number];
  eager?: boolean;
  contain?: boolean;
}) {
  const [w, h] = ratio;
  if (slot.imageId) {
    return (
      <figure className={`kh-media${contain ? " kh-media--contain" : ""}`} style={{ aspectRatio: `${w} / ${h}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={siteImageUrl(slot.imageId)}
          alt={slot.alt}
          width={w * 100}
          height={h * 100}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
      </figure>
    );
  }
  return (
    <div className="kh-placeholder" style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={`Placeholder. ${label}`}>
      {`Image: ${label}, ${w}:${h}`}
    </div>
  );
}

function Markdown({ source, className = "kh-prose" }: { source: string; className?: string }) {
  // renderMarkdown escapes before it interprets, so its output is safe to inject.
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />;
}

function RegisterButtons({ internal, external }: { internal: string; external: string }) {
  return (
    <div className="kh-actions">
      <a className="kh-pill" href={REGISTER_INTERNAL}>
        {internal}
      </a>
      <a className="kh-pill kh-pill--ghost" href={REGISTER_EXTERNAL}>
        {external}
      </a>
    </div>
  );
}

function Ecg() {
  return (
    <svg className="kh-ecg" viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 12h130l8-9 10 18 10-14 8 5h226" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Opens({ internal, external }: { internal: string; external: string }) {
  return <Countdown targetIso={OPENS_AT_ISO} openContent={<RegisterButtons internal={internal} external={external} />} />;
}

function Heading({ eyebrow, children, intro }: { eyebrow?: string; children: string; intro?: string }) {
  return (
    <>
      {eyebrow ? <p className="kh-eyebrow">{eyebrow}</p> : null}
      <h2 className="kh-display kh-h2">{children}</h2>
      {intro ? <p className="kh-lead">{intro}</p> : null}
    </>
  );
}

function Hero({ s }: { s: SectionOf<"hero"> }) {
  return (
    <section className="kh-section kh-pale kh-hero" aria-label="Introduction">
      <div className="kh-wrap kh-wrap--wide">
        {s.eyebrow ? <p className="kh-eyebrow">{s.eyebrow}</p> : null}
        <h1 className="kh-display kh-hero-title">
          {s.lines.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </h1>
        {s.subtitle ? <p className="kh-hero-sub">{s.subtitle}</p> : null}
        {s.facts.length > 0 ? (
          <dl className="kh-facts">
            {s.facts.map((fact, i) => (
              <div className="kh-fact" key={i}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <Opens internal={s.internalCta} external={s.externalCta} />
        <Ecg />
        <div className="kh-hero-media">
          <Slot slot={s.image} label="hero" ratio={[16, 9]} eager />
        </div>
      </div>
    </section>
  );
}

function Stats({ s }: { s: SectionOf<"stats"> }) {
  return (
    <section id={SECTION_ANCHOR.stats} className="kh-stats-band kh-light" aria-label="Key numbers">
      <div className="kh-wrap">
        <ul className="kh-stats">
          {s.items.map((item, i) => (
            <li key={i}>
              <span className="kh-stat-value">{item.value}</span>
              <span className="kh-stat-label">{item.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function About({ s, rulesUrl }: { s: SectionOf<"about">; rulesUrl: string | null }) {
  return (
    <section id={SECTION_ANCHOR.about} className="kh-section kh-light">
      <div className="kh-wrap">
        <Heading>{s.heading}</Heading>
        <div className="kh-split">
          <div>
            <Markdown source={s.body} />
            {rulesUrl ? (
              <a className="kh-rules-link" href={rulesUrl} rel="noopener noreferrer">
                Read the Rules and Information
              </a>
            ) : null}
          </div>
          <Slot slot={s.image} label="about" ratio={[4, 3]} />
        </div>
      </div>
    </section>
  );
}

function Themes({ s }: { s: SectionOf<"themes"> }) {
  return (
    <section id={SECTION_ANCHOR.themes} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ul className="kh-grid kh-grid--3">
          {s.items.map((item, i) => (
            <li key={i} className="kh-card">
              <Slot slot={item.image} label="challenge area" ratio={[3, 2]} />
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Tracks({ s, internalCta, externalCta }: { s: SectionOf<"tracks">; internalCta: string; externalCta: string }) {
  const cards = [
    { card: s.internal, href: REGISTER_INTERNAL, cta: internalCta, key: "internal" },
    { card: s.external, href: REGISTER_EXTERNAL, cta: externalCta, key: "external" },
  ];
  return (
    <section id={SECTION_ANCHOR.tracks} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <div className="kh-tracks">
          {cards.map(({ card, href, cta, key }) => (
            <article key={key} className="kh-card kh-track">
              <Slot slot={card.image} label={`${key} track`} ratio={[4, 3]} />
              <div>
                <span className="kh-tag">{card.audience}</span>
              </div>
              <h3>{card.name}</h3>
              <p className="kh-track-price">{card.price}</p>
              <ul className="kh-points">
                {card.points.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
              <div className="kh-actions">
                <a className="kh-pill" href={href}>
                  {cta}
                </a>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Timeline({ s }: { s: SectionOf<"timeline"> }) {
  return (
    <section id={SECTION_ANCHOR.timeline} className="kh-section kh-light">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ol className="kh-timeline">
          {s.items.map((item, i) => (
            <li key={i} className="kh-t-item">
              <span className="kh-t-date">{item.date}</span>
              <div>
                <h3 className="kh-t-title">{item.title}</h3>
                {item.body ? <p className="kh-t-body">{item.body}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Prizes({ s }: { s: SectionOf<"prizes"> }) {
  return (
    <section id={SECTION_ANCHOR.prizes} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ul className="kh-grid kh-grid--3">
          {s.items.map((item, i) => (
            <li key={i} className="kh-card">
              <Slot slot={item.image} label="prize" ratio={[3, 2]} />
              <h3>{item.title}</h3>
              {item.value ? <span className="kh-value">{item.value}</span> : null}
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function How({ s }: { s: SectionOf<"how"> }) {
  return (
    <section id={SECTION_ANCHOR.how} className="kh-section kh-light">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ol className="kh-steps">
          {s.items.map((item, i) => (
            <li key={i} className="kh-card kh-step">
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Judging({ s }: { s: SectionOf<"judging"> }) {
  return (
    <section id={SECTION_ANCHOR.judging} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ul className="kh-grid">
          {s.items.map((item, i) => (
            <li key={i} className="kh-card">
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Faq({ s }: { s: SectionOf<"faq"> }) {
  return (
    <section id={SECTION_ANCHOR.faq} className="kh-section kh-light">
      <div className="kh-wrap">
        <Heading>{s.heading}</Heading>
        <div className="kh-faq">
          {s.items.map((item, i) => (
            <details key={i}>
              <summary>{item.question}</summary>
              <Markdown source={item.answer} />
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Partners({ s }: { s: SectionOf<"partners"> }) {
  return (
    <section id={SECTION_ANCHOR.partners} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ul className="kh-logos">
          {s.items.map((item, i) => {
            const href = item.url ? safeHref(item.url) : null;
            const slot = <Slot slot={item.image} label="logo" ratio={[3, 2]} contain />;
            return (
              <li key={i}>
                {href ? (
                  <a href={href} rel="noopener noreferrer nofollow" target="_blank" aria-label={item.name || "Partner"}>
                    {slot}
                  </a>
                ) : (
                  slot
                )}
                {item.name ? <span className="kh-logo-name">{item.name}</span> : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Contact({ s, internalCta, externalCta }: { s: SectionOf<"contact">; internalCta: string; externalCta: string }) {
  return (
    <section id={SECTION_ANCHOR.contact} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading>{s.heading}</Heading>
        {s.body ? <p className="kh-lead">{s.body}</p> : null}
        <ul className="kh-mail-list">
          <li>
            <span>Questions about registration</span>
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </li>
          <li>
            <span>Anything else</span>
            <a href={`mailto:${HELP_EMAIL}`}>{HELP_EMAIL}</a>
          </li>
        </ul>
        <RegisterButtons internal={internalCta} external={externalCta} />
        <div className="kh-contact-media">
          <Slot slot={s.image} label="contact" ratio={[16, 9]} />
        </div>
      </div>
    </section>
  );
}

function Footer({ rulesUrl }: { rulesUrl: string | null }) {
  return (
    <footer className="kh-footer">
      <div className="kh-wrap kh-footer-inner">
        <ul>
          <li>
            <a href={REGISTER_INTERNAL}>Register: KMIDS students</a>
          </li>
          <li>
            <a href={REGISTER_EXTERNAL}>Register: other schools</a>
          </li>
          {rulesUrl ? (
            <li>
              <a href={rulesUrl} rel="noopener noreferrer">
                Rules and Information
              </a>
            </li>
          ) : null}
          <li>
            <a href={`mailto:${SUPPORT_EMAIL}`}>Contact</a>
          </li>
        </ul>
        <p style={{ margin: 0 }}>&copy; 2027 KMIDS Hackathon</p>
      </div>
    </footer>
  );
}

/** Shown until the first publish. Branded, with the register buttons. */
export function ComingSoon() {
  return (
    <div className="kh-site" id="top-of-page">
      <section className="kh-section kh-pale kh-hero kh-soon" aria-label="Coming soon">
        <div className="kh-wrap kh-wrap--wide">
          <p className="kh-eyebrow">KMIDS Hackathon 2027</p>
          <h1 className="kh-display kh-hero-title">
            <span>MEDTECH</span>
            <span>& DIGITAL</span>
            <span>HEALTH</span>
          </h1>
          <p className="kh-hero-sub">
            Coming soon. The full event page is on its way. You can register now.
          </p>
          <Opens internal="Register: KMIDS students" external="Register: other schools" />
        </div>
      </section>
      <Footer rulesUrl={null} />
    </div>
  );
}

export function SiteView({
  content,
  preview = false,
  signedIn = false,
}: {
  content: SiteContent;
  preview?: boolean;
  /** True when a staff member is signed in: the nav shows "Staff dashboard". */
  signedIn?: boolean;
}) {
  const sections = visibleSections(content);
  const hero = sections.find((s): s is SectionOf<"hero"> => s.type === "hero");
  const internalCta = hero?.internalCta || "Register: KMIDS students";
  const externalCta = hero?.externalCta || "Register: other schools";
  const rulesUrl = content.meta.rulesUrl ? (safeHref(content.meta.rulesUrl) ?? null) : null;
  const hasTracks = sections.some((s) => s.type === "tracks");

  const links: SiteNavLink[] = NAV_ORDER.filter((type) => sections.some((s) => s.type === type)).map((type) => ({
    href: `#${SECTION_ANCHOR[type]}`,
    label: NAV_LABEL[type] ?? type,
  }));
  const registerHref = hasTracks ? `#${SECTION_ANCHOR.tracks}` : REGISTER_INTERNAL;

  const render = (s: Section): ReactNode => {
    switch (s.type) {
      case "hero":
        return <Hero s={s} />;
      case "stats":
        return <Stats s={s} />;
      case "about":
        return <About s={s} rulesUrl={rulesUrl} />;
      case "themes":
        return <Themes s={s} />;
      case "tracks":
        return <Tracks s={s} internalCta={internalCta} externalCta={externalCta} />;
      case "timeline":
        return <Timeline s={s} />;
      case "prizes":
        return <Prizes s={s} />;
      case "how":
        return <How s={s} />;
      case "judging":
        return <Judging s={s} />;
      case "faq":
        return <Faq s={s} />;
      case "partners":
        return <Partners s={s} />;
      case "contact":
        return <Contact s={s} internalCta={internalCta} externalCta={externalCta} />;
    }
  };

  return (
    <div className="kh-site" id="top">
      <a className="kh-skip" href="#kh-main">
        Skip to content
      </a>
      <SiteNav
        links={links}
        registerHref={registerHref}
        staffHref={signedIn ? "/dashboard" : "/login"}
        staffLabel={signedIn ? "Staff dashboard" : "Staff login"}
        floating={sections[0]?.type === "hero"} />
      <main id="kh-main">
        {sections.map((section) => (
          <div key={section.id}>{render(section)}</div>
        ))}
      </main>
      <Footer rulesUrl={rulesUrl} />
      {preview ? <p className="kh-ribbon">Draft preview</p> : null}
    </div>
  );
}
