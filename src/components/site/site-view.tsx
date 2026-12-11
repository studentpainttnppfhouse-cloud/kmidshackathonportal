import { Fragment, type ReactNode } from "react";
import "./site.css";
import { renderMarkdown } from "@/lib/markdown";
import { safeHref } from "@/lib/url";
import {
  HELP_EMAIL,
  REGISTER_EXTERNAL,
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
import { PrizePodium } from "@/components/site/prize-podium";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/competition/community";
import { Hero3D } from "@/components/site/hero-3d";
import { TimelineZigzag } from "@/components/site/timeline-zigzag";
import { JudgingChart } from "@/components/site/judging-chart";
import { AGREED_OPENS_AT } from "@/lib/competition/install";
import { GATE_PATH } from "@/lib/competition/kmids-gate";
import { fontVars } from "@/components/site/hero-fonts";
import { StatsMarquee } from "@/components/site/home/stats-marquee";
import { ThemesCarousel } from "@/components/site/home/themes-carousel";
import { MoreInfo } from "@/components/site/home/more-info";
import type { CSSProperties } from "react";
import "./home/home.css";

const OPENS_AT_ISO = AGREED_OPENS_AT.toISOString();

/**
 * "Hosted by" (the partners section) is off for now. Flip this to true to put
 * it back: the section, its editor and its content are all still there.
 */
const SHOW_HOSTED_BY = false;

/**
 * The whole competition runs in English. Published copy written before that
 * decision may still offer Thai for Round 1; this keeps the public page right
 * until the content is re-saved.
 */
function englishOnly(text: string): string {
  return text
    .replace(/Round 1 can be in English or Thai\. The on-site final is in English\./g, "English only. Round 1 and the on-site final are both in English.")
    .replace(/Use English or Thai\./g, "All work is in English.")
    .replace(/in English or Thai/g, "in English only");
}

/** A huge title behind the section, one letter per span (About and Timeline). */
export function Watermark({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`kh-about-mark ${className}`} aria-hidden="true">
      {Array.from(text).map((ch, i) => (
        <span key={i} className="kh-about-letter">
          {ch}
        </span>
      ))}
    </span>
  );
}

/**
 * The public page. One component renders both the live page and the staff
 * preview, so what a head checks is what visitors get. It is a server
 * component: the only client code is the top bar.
 */

/**
 * Homepage order. About sits near the bottom so people read the prompt and
 * themes first. "More information" follows About, and Contact ("Ready to
 * build?") closes the page as the last call to action.
 */
const HOME_ORDER: Section["type"][] = ["hero", "stats", "themes", "tracks", "timeline", "prizes", "partners", "about", "contact"];
const HOME_HIDDEN = new Set<Section["type"]>(["how", "judging", "faq"]);
const homeRank = (t: Section["type"]) => {
  const i = HOME_ORDER.indexOf(t);
  return i < 0 ? HOME_ORDER.length : i;
};

/** Three nav groups. Each links to the first of its sections that is on the page. */
const NAV_GROUPS: { label: string; types: Section["type"][] }[] = [
  { label: "Challenge", types: ["themes"] },
  { label: "Timeline", types: ["timeline"] },
  { label: "Prizes", types: ["prizes"] },
  { label: "Information", types: [] },
  { label: "Contact", types: ["contact"] },
];

/** The sections the homepage shows, in homepage order. */
export function homeSections(content: SiteContent, showHostedBy = SHOW_HOSTED_BY): Section[] {
  return visibleSections(content)
    .filter((s) => showHostedBy || s.type !== "partners")
    // How, Judging and FAQ live on their own /info pages now.
    .filter((s) => !HOME_HIDDEN.has(s.type))
    .sort((a, b) => homeRank(a.type) - homeRank(b.type));
}

/**
 * The top bar links. Used by the homepage and by the /info pages so both show
 * the same links. On /info pass prefix "/" so each anchor points back to the
 * homepage section ("/#about").
 */
export function buildNavLinks(sections: Section[], prefix = ""): SiteNavLink[] {
  return NAV_GROUPS.flatMap(({ label, types }) => {
    if (label === "Information") return [{ href: "/info/about", label }];
    const type = types.find((t) => sections.some((s) => s.type === t));
    return type ? [{ href: `${prefix}#${SECTION_ANCHOR[type]}`, label }] : [];
  });
}

/** A picture, or a dashed placeholder that shows where one will go. */
export function Slot({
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

export function Markdown({ source, className = "kh-prose" }: { source: string; className?: string }) {
  // renderMarkdown escapes before it interprets, so its output is safe to inject.
  return <div className={className} dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />;
}

/** The public page promotes the external track only. */
function RegisterButtons({ external }: { external: string }) {
  return (
    <div className="kh-actions">
      <a className="kh-pill" href={REGISTER_EXTERNAL}>
        {external}
      </a>
    </div>
  );
}

function Opens({ external }: { external: string }) {
  return <Countdown targetIso={OPENS_AT_ISO} openContent={<RegisterButtons external={external} />} />;
}

export function Heading({ eyebrow, children, intro }: { eyebrow?: string; children: string; intro?: string }) {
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
    <Hero3D
      eyebrow={s.eyebrow}
      subtitle={s.subtitle}
      facts={s.facts}
      countdown={<Countdown targetIso={OPENS_AT_ISO} variant="reel" />}
      registerHref="/applications"
    />
  );
}

function Stats({ s }: { s: SectionOf<"stats"> }) {
  return (
    <section id={SECTION_ANCHOR.stats} className="kh-stats-band kh-light" aria-label="Key numbers">
      <div className="kh-wrap">
        <StatsMarquee items={s.items} />
      </div>
    </section>
  );
}

export function About({ s, rulesUrl }: { s: SectionOf<"about">; rulesUrl: string | null }) {
  return (
    <section id={SECTION_ANCHOR.about} className="kh-section kh-light kh-about">
      <Watermark text={s.heading} />
      <div className="kh-wrap kh-about-wrap">
        <h2 className="kh-sr-only">{s.heading}</h2>
        <div className="kh-split kh-about-split">
          <div className="kh-about-copy">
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
        <ThemesCarousel
          slides={s.items.map((item) => ({
            title: item.title,
            body: item.body,
            image: item.image.imageId ? <Slot slot={item.image} label="challenge area" ratio={[3, 2]} /> : undefined,
          }))}
        />
      </div>
    </section>
  );
}

/** "599 BAHT per team": the amount very large, the unit small on the line below. */
function Price({ value, label = false }: { value: string; label?: boolean }) {
  const m = /^(.+?)\s+(per\s+.+)$/i.exec(value.trim());
  return (
    <p className={label ? "kh-track-price kh-track-price--label" : "kh-track-price"}>
      <span className="kh-price-big">{m ? m[1] : value}</span>
      {m ? <span className="kh-price-unit">{m[2]}</span> : null}
    </p>
  );
}

function TrackPanel({ card, href, cta, note, label = false }: { card: SectionOf<"tracks">["external"]; href: string; cta: string; note?: string; label?: boolean }) {
  return (
    <article className="kh-track-panel">
      <div className="kh-track-main">
        <h3>{card.name}</h3>
        <p className="kh-track-desc">{card.audience}</p>
        <Price value={card.price} label={label} />
      </div>
      <div className="kh-track-side">
        <ul className="kh-points">
          {card.points.map((point, i) => (
            <li key={i}>{point}</li>
          ))}
        </ul>
        {note ? <p className="kh-track-note">{note}</p> : null}
        <div className="kh-actions kh-track-cta">
          <a className="kh-pill" href={href}>
            {cta}
          </a>
        </div>
      </div>
    </article>
  );
}

/**
 * The internal panel never shows a price or extra rules, whatever older saved
 * copy says: only that it is for teams made up entirely of KMIDS students.
 */
const INTERNAL_LABEL = "Internal only";
const INTERNAL_POINTS = ["Teams made up entirely of KMIDS students."];

/**
 * Both tracks, same design. Internal goes through the two KMIDS questions
 * (GATE_PATH) before any form; external goes straight to registration.
 */
function Tracks({ s, externalCta, internalCta }: { s: SectionOf<"tracks">; externalCta: string; internalCta: string }) {
  return (
    <section id={SECTION_ANCHOR.tracks} className="kh-section kh-pale">
      <div className="kh-wrap">
        <Heading intro="Teams of 2 to 4 students can apply. Each student may join one team only.">Registration</Heading>
        <div className="kh-tracks kh-tracks--panels">
          <TrackPanel
            card={{ ...s.internal, price: INTERNAL_LABEL, points: INTERNAL_POINTS }}
            href={GATE_PATH}
            cta={internalCta}
            note="KMIDS students only. Teams with students from other schools are disqualified."
            label
          />
          <TrackPanel card={s.external} href={REGISTER_EXTERNAL} cta={externalCta} />
        </div>
      </div>
    </section>
  );
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The last "D Month YYYY" in a date label, as a UTC day number. Null if none. */
function endDay(label: string): number | null {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$/.exec(label.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (!m || month < 0) return null;
  return Math.floor(Date.UTC(Number(m[3]), month, Number(m[1])) / 86_400_000);
}

function Timeline({ s }: { s: SectionOf<"timeline"> }) {
  const today = Math.floor(Date.now() / 86_400_000);
  const next = s.items.findIndex((item) => {
    const d = endDay(item.date);
    return d !== null && d >= today;
  });
  const items = s.items.map((item, i) => ({
    ...item,
    state: (next < 0 || i < next ? "past" : i === next ? "next" : "later") as "past" | "next" | "later",
  }));
  return (
    <section id={SECTION_ANCHOR.timeline} className="kh-section kh-tl">
      <Watermark text={s.heading} className="kh-tl-mark" />
      <div className="kh-wrap kh-tl-wrap">
        <h2 className="kh-sr-only">{s.heading}</h2>
        {s.intro ? <p className="kh-lead">{s.intro}</p> : null}
        <TimelineZigzag items={items} />
      </div>
    </section>
  );
}

/** Shown under the podium when the published content has no fourth item yet. */
const DEFAULT_AWARD = { title: "Start-Up Innovation Award", value: "TBA", body: "Most commercially viable project across all tiers." };

function Prizes({ s }: { s: SectionOf<"prizes"> }) {
  // The first three items are 1st, 2nd and 3rd. The next one is the Start-Up award.
  const places = s.items.slice(0, 3);
  const award = s.items[3] ?? DEFAULT_AWARD;
  return (
    <section id={SECTION_ANCHOR.prizes} className="kh-section kh-pale kh-prizes">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <PrizePodium places={places} award={award} />
      </div>
    </section>
  );
}

// The homepage shows both tracks again. Saved copy is shown as written,
// except that the internal track is never described as free.
function publicRegistrationCopy(text: string) {
  // The public site never calls the internal track free.
  return englishOnly(text)
    .replace(" KMIDS teams are free and need no ID uploads.", "")
    .replace("The Internal track is free. The External track costs", "The External track costs");
}

export function How({ s }: { s: SectionOf<"how"> }) {
  return (
    <section id={SECTION_ANCHOR.how} className="kh-section kh-light kh-how">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        <ol className="kh-steps">
          {s.items.map((item, i) => (
            <li key={i} className="kh-card kh-step">
              <h3>{item.title}</h3>
              <p>{publicRegistrationCopy(item.body)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Judging({ s }: { s: SectionOf<"judging"> }) {
  return (
    <section id={SECTION_ANCHOR.judging} className="kh-section kh-pale kh-judging">
      <div className="kh-wrap">
        <Heading intro={s.intro}>{s.heading}</Heading>
        {s.items.length ? <JudgingChart items={s.items.map(({ title, body }) => ({ title, body }))} /> : null}
      </div>
    </section>
  );
}

export function Faq({ s }: { s: SectionOf<"faq"> }) {
  return (
    <section id={SECTION_ANCHOR.faq} className="kh-section kh-light kh-faq-section">
      <div className="kh-wrap">
        <Heading>{s.heading}</Heading>
        <div className="kh-faq">
          {s.items.map((item, i) => (
            <details key={i}>
              <summary>{item.question}</summary>
              <Markdown source={publicRegistrationCopy(item.answer)} />
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Partners({ s }: { s: SectionOf<"partners"> }) {
  // Nothing to show publicly until a partner has a logo or a name.
  if (!s.items.some((item) => item.image.imageId || item.name)) return null;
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

function Contact({ s, externalCta }: { s: SectionOf<"contact">; externalCta: string }) {
  return (
    <section id={SECTION_ANCHOR.contact} className="kh-section kh-pale kh-contact">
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
          <li>
            <span>Instagram</span>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
              @{INSTAGRAM_HANDLE}
            </a>
          </li>
        </ul>
        <RegisterButtons external={externalCta} />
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="kh-footer-logo" src="/brand/hack-logo-white.png" alt="KMIDS HACK" width={477} height={200} loading="lazy" />
        <ul>
          <li>
            <a href={REGISTER_EXTERNAL}>Register your team</a>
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
          <li>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
              Instagram @{INSTAGRAM_HANDLE}
            </a>
          </li>
        </ul>
        <p className="kh-footer-meta">
          &copy; 2027 KMIDS Hackathon
        </p>
        <p className="kh-footer-admin">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/login">Admin Login</a>
        </p>
      </div>
    </footer>
  );
}

/** Shown until the first publish. Branded, with the register buttons. */
export function ComingSoon() {
  return (
    <div className="kh-site" id="top-of-page" style={fontVars as CSSProperties}>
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
          <Opens external="Register your team" />
        </div>
      </section>
      <Footer rulesUrl={null} />
    </div>
  );
}

export function SiteView({
  content,
  preview = false,
}: {
  content: SiteContent;
  preview?: boolean;
}) {
  const sections = homeSections(content);
  const hero = sections.find((s): s is SectionOf<"hero"> => s.type === "hero");
  const externalCta = hero?.externalCta || "Register: other schools";
  const internalCta = hero?.internalCta || "Register: KMIDS students";
  const rulesUrl = content.meta.rulesUrl ? (safeHref(content.meta.rulesUrl) ?? "/rules") : "/rules";

  const links = buildNavLinks(sections);
  const registerHref = "/applications";
  // Where "More information" goes: after About, else before Contact, else last.
  const moreInfoAfter: Section["type"] | null = sections.some((s) => s.type === "about")
    ? "about"
    : (sections.find((s, i) => sections[i + 1]?.type === "contact")?.type ?? null);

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
        return <Tracks s={s} externalCta={externalCta} internalCta={internalCta} />;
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
        return <Contact s={s} externalCta={externalCta} />;
    }
  };

  return (
    <div className="kh-site" id="top" style={fontVars as CSSProperties} data-preview={preview ? "true" : undefined} data-hero={sections[0]?.type === "hero" ? "3d" : undefined}>
      <a className="kh-skip" href="#kh-main">
        Skip to content
      </a>
      <SiteNav
        links={links}
        registerHref={registerHref}
        floating={sections[0]?.type === "hero"}
      />
      <main id="kh-main">
        {sections.map((section) => (
          <Fragment key={section.id}>
            <div>{render(section)}</div>
            {/* "More information" sits right after About, before the closing contact block. */}
            {section.type === moreInfoAfter ? (
              <div>
                <MoreInfo />
              </div>
            ) : null}
          </Fragment>
        ))}
        {moreInfoAfter === null ? (
          <div>
            <MoreInfo />
          </div>
        ) : null}
      </main>
      <Footer rulesUrl={rulesUrl} />
      {preview ? <p className="kh-ribbon">Draft preview</p> : null}
    </div>
  );
}
