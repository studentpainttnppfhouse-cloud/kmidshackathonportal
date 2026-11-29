"use client";

import { useEffect, useId, useMemo, useState, useTransition, type ReactNode } from "react";
import { publishSite, revertSiteDraft, saveSiteDraft } from "@/lib/actions/website";
import { RichTextArea } from "@/components/rich-text-area";
import { ImageSlotEditor } from "@/components/site/image-slot-editor";
import { formatDateTime } from "@/lib/dates";
import {
  SECTION_LABEL,
  SITE_PATH,
  missingAlt,
  type ImageSlot,
  type LibraryImage,
  type Section,
  type SectionOf,
  type SiteContent,
} from "@/lib/site/content";

type Ctx = {
  rev: number;
  bump: () => void;
  library: LibraryImage[];
  onUploaded: (image: LibraryImage) => void;
};

// ---------------------------------------------------------------------------
// Small field pieces
// ---------------------------------------------------------------------------

function Text({
  label,
  value,
  onChange,
  max = 160,
  rows,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  rows?: number;
  hint?: string;
}) {
  const id = useId();
  return (
    <div>
      <label className="hs-label" htmlFor={id}>
        {label}
      </label>
      {rows ? (
        <textarea id={id} className="hs-input" rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="hs-input" maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/** Markdown text. Uncontrolled inside, so the parent remounts it (key) after a reorder. */
function Md({ label, value, onChange, rows = 8 }: { label: string; value: string; onChange: (value: string) => void; rows?: number }) {
  const id = useId();
  return (
    <div>
      <label className="hs-label" htmlFor={id}>
        {label}
      </label>
      <div
        onInput={(event) => {
          const target = event.target as HTMLElement;
          if (target.tagName === "TEXTAREA") onChange((target as HTMLTextAreaElement).value);
        }}
      >
        <RichTextArea id={id} name={id} defaultValue={value} rows={rows} maxLength={8000} label={label} />
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A list with add, remove and reorder. Items are remounted when the order changes. */
function List<T>({
  title,
  noun,
  items,
  set,
  blank,
  max,
  ctx,
  render,
}: {
  title: string;
  noun: string;
  items: T[];
  set: (next: T[]) => void;
  blank: () => T;
  max: number;
  ctx: Ctx;
  render: (item: T, update: (next: T) => void, index: number) => ReactNode;
}) {
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = items.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    set(next);
    ctx.bump();
  };
  return (
    <Group title={title}>
      {items.length === 0 ? <p className="text-sm text-muted">Nothing here yet.</p> : null}
      <ol className="space-y-3">
        {items.map((item, index) => (
          <li key={`${index}-${ctx.rev}`} className="space-y-3 rounded-lg bg-tint/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted">
                {noun} {index + 1}
              </span>
              <span className="flex gap-1">
                <button type="button" className="hs-btn hs-btn-ghost px-2 py-1 text-xs" aria-label={`Move ${noun} ${index + 1} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
                  Up
                </button>
                <button type="button" className="hs-btn hs-btn-ghost px-2 py-1 text-xs" aria-label={`Move ${noun} ${index + 1} down`} disabled={index === items.length - 1} onClick={() => move(index, index + 1)}>
                  Down
                </button>
                <button
                  type="button"
                  className="hs-btn hs-btn-ghost px-2 py-1 text-xs"
                  aria-label={`Remove ${noun} ${index + 1}`}
                  onClick={() => {
                    set(items.filter((_, i) => i !== index));
                    ctx.bump();
                  }}
                >
                  Remove
                </button>
              </span>
            </div>
            {render(item, (next) => set(items.map((x, i) => (i === index ? next : x))), index)}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="hs-btn hs-btn-secondary"
        disabled={items.length >= max}
        onClick={() => {
          set([...items, blank()]);
          ctx.bump();
        }}
      >
        Add {noun.toLowerCase()}
      </button>
    </Group>
  );
}

function Strings({ title, noun, items, set, max, ctx, maxLength = 100 }: { title: string; noun: string; items: string[]; set: (next: string[]) => void; max: number; ctx: Ctx; maxLength?: number }) {
  return (
    <List
      title={title}
      noun={noun}
      items={items}
      set={set}
      max={max}
      ctx={ctx}
      blank={() => ""}
      render={(item, update) => <Text label={noun} value={item} onChange={update} max={maxLength} />}
    />
  );
}

const blankImage = (): ImageSlot => ({ alt: "" });

function Pic({ label, ratio, slot, onChange, ctx }: { label: string; ratio: [number, number]; slot: ImageSlot; onChange: (next: ImageSlot) => void; ctx: Ctx }) {
  return <ImageSlotEditor label={label} ratio={ratio} slot={slot} onChange={onChange} library={ctx.library} onUploaded={ctx.onUploaded} />;
}

// ---------------------------------------------------------------------------
// One editor per section type
// ---------------------------------------------------------------------------

type P<T extends Section["type"]> = { s: SectionOf<T>; set: (next: SectionOf<T>) => void; ctx: Ctx };

function HeroFields({ s, set, ctx }: P<"hero">) {
  return (
    <div className="space-y-4">
      <Text label="Small line above the headline" value={s.eyebrow} onChange={(eyebrow) => set({ ...s, eyebrow })} />
      <Strings title="Headline lines (each one is its own line)" noun="Line" items={s.lines} set={(lines) => set({ ...s, lines })} max={5} ctx={ctx} maxLength={40} />
      <Text label="Subtitle" value={s.subtitle} onChange={(subtitle) => set({ ...s, subtitle })} rows={3} max={600} />
      <List
        title="Key facts"
        noun="Fact"
        items={s.facts}
        set={(facts) => set({ ...s, facts })}
        max={6}
        ctx={ctx}
        blank={() => ({ label: "", value: "" })}
        render={(fact, update) => (
          <div className="grid gap-3 sm:grid-cols-2">
            <Text label="Label" value={fact.label} onChange={(label) => update({ ...fact, label })} max={40} />
            <Text label="Value" value={fact.value} onChange={(value) => update({ ...fact, value })} max={120} />
          </div>
        )}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Text label="Button: KMIDS students" value={s.internalCta} onChange={(internalCta) => set({ ...s, internalCta })} max={60} hint="Goes to /register/internal" />
        <Text label="Button: other schools" value={s.externalCta} onChange={(externalCta) => set({ ...s, externalCta })} max={60} hint="Goes to /register/external" />
      </div>
      <Pic label="Hero image" ratio={[16, 9]} slot={s.image} onChange={(image) => set({ ...s, image })} ctx={ctx} />
    </div>
  );
}

function StatsFields({ s, set, ctx }: P<"stats">) {
  return (
    <List
      title="Numbers"
      noun="Number"
      items={s.items}
      set={(items) => set({ ...s, items })}
      max={6}
      ctx={ctx}
      blank={() => ({ value: "", label: "" })}
      render={(item, update) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label="Big number or word" value={item.value} onChange={(value) => update({ ...item, value })} max={24} />
          <Text label="Label" value={item.label} onChange={(label) => update({ ...item, label })} max={60} />
        </div>
      )}
    />
  );
}

function AboutFields({ s, set, ctx }: P<"about">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Md key={ctx.rev} label="Text" value={s.body} onChange={(body) => set({ ...s, body })} />
      <Pic label="About image" ratio={[4, 3]} slot={s.image} onChange={(image) => set({ ...s, image })} ctx={ctx} />
    </div>
  );
}

function ThemesFields({ s, set, ctx }: P<"themes">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => set({ ...s, intro })} rows={2} max={2000} />
      <List
        title="Challenge areas"
        noun="Area"
        items={s.items}
        set={(items) => set({ ...s, items })}
        max={12}
        ctx={ctx}
        blank={() => ({ title: "", body: "", image: blankImage() })}
        render={(item, update) => (
          <div className="space-y-3">
            <Text label="Title" value={item.title} onChange={(title) => update({ ...item, title })} />
            <Text label="Text" value={item.body} onChange={(body) => update({ ...item, body })} rows={3} max={2000} />
            <Pic label="Image" ratio={[3, 2]} slot={item.image} onChange={(image) => update({ ...item, image })} ctx={ctx} />
          </div>
        )}
      />
    </div>
  );
}

function TrackFields({ title, track, set, ctx }: { title: string; track: SectionOf<"tracks">["internal"]; set: (next: SectionOf<"tracks">["internal"]) => void; ctx: Ctx }) {
  return (
    <Group title={title}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Text label="Name" value={track.name} onChange={(name) => set({ ...track, name })} max={60} />
        <Text label="Who it is for" value={track.audience} onChange={(audience) => set({ ...track, audience })} />
        <Text label="Price" value={track.price} onChange={(price) => set({ ...track, price })} max={60} />
      </div>
      <Strings title="Points" noun="Point" items={track.points} set={(points) => set({ ...track, points })} max={8} ctx={ctx} maxLength={200} />
      <Pic label={`${track.name || "Track"} image`} ratio={[4, 3]} slot={track.image} onChange={(image) => set({ ...track, image })} ctx={ctx} />
    </Group>
  );
}

function TracksFields({ s, set, ctx }: P<"tracks">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => set({ ...s, intro })} rows={2} max={2000} />
      <TrackFields title="Internal track" track={s.internal} set={(internal) => set({ ...s, internal })} ctx={ctx} />
      <TrackFields title="External track" track={s.external} set={(external) => set({ ...s, external })} ctx={ctx} />
    </div>
  );
}

function TimelineFields({ s, set, ctx }: P<"timeline">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => set({ ...s, intro })} rows={2} max={2000} />
      <List
        title="Dates"
        noun="Date"
        items={s.items}
        set={(items) => set({ ...s, items })}
        max={20}
        ctx={ctx}
        blank={() => ({ date: "", title: "", body: "" })}
        render={(item, update) => (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Date" value={item.date} onChange={(date) => update({ ...item, date })} max={80} />
              <Text label="Title" value={item.title} onChange={(title) => update({ ...item, title })} />
            </div>
            <Text label="Text" value={item.body} onChange={(body) => update({ ...item, body })} rows={2} max={600} />
          </div>
        )}
      />
    </div>
  );
}

function PrizesFields({ s, set, ctx }: P<"prizes">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => set({ ...s, intro })} rows={2} max={2000} />
      <List
        title="Prizes"
        noun="Prize"
        items={s.items}
        set={(items) => set({ ...s, items })}
        max={12}
        ctx={ctx}
        blank={() => ({ title: "", value: "", body: "", image: blankImage() })}
        render={(item, update) => (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Title" value={item.title} onChange={(title) => update({ ...item, title })} />
              <Text label="Value" value={item.value} onChange={(value) => update({ ...item, value })} max={80} />
            </div>
            <Text label="Text" value={item.body} onChange={(body) => update({ ...item, body })} rows={2} max={600} />
            <Pic label="Image" ratio={[3, 2]} slot={item.image} onChange={(image) => update({ ...item, image })} ctx={ctx} />
          </div>
        )}
      />
    </div>
  );
}

function TitleBodyFields({ s, set, ctx, noun }: { s: SectionOf<"how"> | SectionOf<"judging">; set: (next: never) => void; ctx: Ctx; noun: string }) {
  const apply = set as (next: typeof s) => void;
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => apply({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => apply({ ...s, intro })} rows={2} max={2000} />
      <List
        title={`${noun}s`}
        noun={noun}
        items={s.items}
        set={(items) => apply({ ...s, items } as typeof s)}
        max={12}
        ctx={ctx}
        blank={() => ({ title: "", body: "" })}
        render={(item, update) => (
          <div className="space-y-3">
            <Text label="Title" value={item.title} onChange={(title) => update({ ...item, title })} />
            <Text label="Text" value={item.body} onChange={(body) => update({ ...item, body })} rows={3} max={1200} />
          </div>
        )}
      />
    </div>
  );
}

function FaqFields({ s, set, ctx }: P<"faq">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <List
        title="Questions"
        noun="Question"
        items={s.items}
        set={(items) => set({ ...s, items })}
        max={40}
        ctx={ctx}
        blank={() => ({ question: "", answer: "" })}
        render={(item, update) => (
          <div className="space-y-3">
            <Text label="Question" value={item.question} onChange={(question) => update({ ...item, question })} max={200} />
            <Md label="Answer" value={item.answer} onChange={(answer) => update({ ...item, answer })} rows={4} />
          </div>
        )}
      />
    </div>
  );
}

function PartnersFields({ s, set, ctx }: P<"partners">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Intro" value={s.intro} onChange={(intro) => set({ ...s, intro })} rows={2} max={2000} />
      <List
        title="Logos"
        noun="Partner"
        items={s.items}
        set={(items) => set({ ...s, items })}
        max={24}
        ctx={ctx}
        blank={() => ({ name: "", url: "", image: blankImage() })}
        render={(item, update) => (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="Name" value={item.name} onChange={(name) => update({ ...item, name })} max={80} />
              <Text label="Link (optional)" value={item.url} onChange={(url) => update({ ...item, url })} max={2048} hint="Starts with https://" />
            </div>
            <Pic label="Logo" ratio={[3, 2]} slot={item.image} onChange={(image) => update({ ...item, image })} ctx={ctx} />
          </div>
        )}
      />
    </div>
  );
}

function ContactFields({ s, set, ctx }: P<"contact">) {
  return (
    <div className="space-y-4">
      <Text label="Heading" value={s.heading} onChange={(heading) => set({ ...s, heading })} />
      <Text label="Text" value={s.body} onChange={(body) => set({ ...s, body })} rows={3} max={1200} hint="The two email links and the register buttons are added for you." />
      <Pic label="Contact image" ratio={[16, 9]} slot={s.image} onChange={(image) => set({ ...s, image })} ctx={ctx} />
    </div>
  );
}

function SectionFields({ section, replace, ctx }: { section: Section; replace: (next: Section) => void; ctx: Ctx }) {
  switch (section.type) {
    case "hero":
      return <HeroFields s={section} set={replace} ctx={ctx} />;
    case "stats":
      return <StatsFields s={section} set={replace} ctx={ctx} />;
    case "about":
      return <AboutFields s={section} set={replace} ctx={ctx} />;
    case "themes":
      return <ThemesFields s={section} set={replace} ctx={ctx} />;
    case "tracks":
      return <TracksFields s={section} set={replace} ctx={ctx} />;
    case "timeline":
      return <TimelineFields s={section} set={replace} ctx={ctx} />;
    case "prizes":
      return <PrizesFields s={section} set={replace} ctx={ctx} />;
    case "how":
      return <TitleBodyFields s={section} set={replace as (n: never) => void} ctx={ctx} noun="Step" />;
    case "judging":
      return <TitleBodyFields s={section} set={replace as (n: never) => void} ctx={ctx} noun="Criterion" />;
    case "faq":
      return <FaqFields s={section} set={replace} ctx={ctx} />;
    case "partners":
      return <PartnersFields s={section} set={replace} ctx={ctx} />;
    case "contact":
      return <ContactFields s={section} set={replace} ctx={ctx} />;
  }
}

// ---------------------------------------------------------------------------
// The editor
// ---------------------------------------------------------------------------

export function SiteEditor({
  initial,
  initialPublished,
  publishedAt,
  updatedAt,
  library: initialLibrary,
  canPublish,
}: {
  initial: SiteContent;
  /** The live content, or null when nothing has been published. */
  initialPublished: SiteContent | null;
  publishedAt: string | null;
  updatedAt: string | null;
  library: LibraryImage[];
  canPublish: boolean;
}) {
  const [content, setContent] = useState<SiteContent>(initial);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initial));
  const [publishedJson, setPublishedJson] = useState<string | null>(() => (initialPublished ? JSON.stringify(initialPublished) : null));
  const [savedAt, setSavedAt] = useState<string | null>(updatedAt);
  const [livePublishedAt, setLivePublishedAt] = useState<string | null>(publishedAt);
  const [library, setLibrary] = useState(initialLibrary);
  const [open, setOpen] = useState<Set<string>>(() => new Set(["meta"]));
  const [rev, setRev] = useState(0);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const json = useMemo(() => JSON.stringify(content), [content]);
  const dirty = json !== savedJson;
  const unpublished = publishedJson === null || savedJson !== publishedJson;
  const lacking = useMemo(() => missingAlt(content), [content]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const ctx: Ctx = {
    rev,
    bump: () => setRev((n) => n + 1),
    library,
    onUploaded: (image) => setLibrary((list) => (list.some((x) => x.id === image.id) ? list : [image, ...list])),
  };

  const toggleOpen = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const replace = (next: Section) =>
    setContent((c) => ({ ...c, sections: c.sections.map((s) => (s.id === next.id ? next : s)) }));

  const moveSection = (index: number, to: number) =>
    setContent((c) => {
      if (to < 0 || to >= c.sections.length) return c;
      const sections = c.sections.slice();
      const [item] = sections.splice(index, 1);
      sections.splice(to, 0, item);
      return { ...c, sections };
    });

  const save = () =>
    start(async () => {
      const sending = json;
      const result = await saveSiteDraft(sending);
      if (result.error) setMessage({ kind: "error", text: result.error });
      else {
        setSavedJson(sending);
        if (result.savedAt) setSavedAt(result.savedAt);
        setMessage({ kind: "ok", text: result.ok ?? "Draft saved." });
      }
    });

  const publish = () =>
    start(async () => {
      const result = await publishSite();
      if (result.error) setMessage({ kind: "error", text: result.error });
      else {
        setPublishedJson(savedJson);
        if (result.savedAt) setLivePublishedAt(result.savedAt);
        setMessage({ kind: "ok", text: result.ok ?? "Published." });
      }
    });

  const revert = () => {
    if (!window.confirm("Throw away your draft changes and go back to the published page?")) return;
    start(async () => {
      const result = await revertSiteDraft();
      if (result.error || !result.content) setMessage({ kind: "error", text: result.error ?? "Could not reset the draft." });
      else {
        setContent(result.content);
        setSavedJson(JSON.stringify(result.content));
        setRev((n) => n + 1);
        setMessage({ kind: "ok", text: result.ok ?? "Draft reset." });
      }
    });
  };

  const status = (
    <p className="text-sm text-muted" aria-live="polite">
      {dirty ? "You have changes that are not saved. " : savedAt ? `Draft saved at ${formatDateTime(new Date(savedAt))}. ` : "The draft has not been saved yet. "}
      {livePublishedAt ? `Published at ${formatDateTime(new Date(livePublishedAt))}. ` : "Not published yet. "}
      {publishedJson !== null && unpublished ? <strong className="text-[var(--hs-brand-deep)]">Unpublished changes.</strong> : null}
    </p>
  );

  return (
    <div className="space-y-5">
      <div className="hs-card space-y-3 p-4">
        {status}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="hs-btn hs-btn-primary" disabled={pending || !dirty} onClick={save}>
            {pending ? "Working..." : "Save draft"}
          </button>
          <a className="hs-btn hs-btn-secondary" href="/website/preview" target="_blank" rel="noopener">
            Preview draft
          </a>
          <a className="hs-btn hs-btn-secondary" href={SITE_PATH} target="_blank" rel="noopener">
            View live page
          </a>
          <a className="hs-btn hs-btn-secondary" href="/qr?download=1">
            Download QR code
          </a>
          {canPublish ? (
            <button
              type="button"
              className="hs-btn hs-btn-primary"
              disabled={pending || dirty || (publishedJson !== null && !unpublished)}
              onClick={publish}
              title={dirty ? "Save the draft first" : undefined}
            >
              Publish
            </button>
          ) : null}
          <button type="button" className="hs-btn hs-btn-ghost" disabled={pending || publishedJson === null} onClick={revert}>
            Revert draft to published
          </button>
        </div>
        {!canPublish ? <p className="text-xs text-muted">Only admins can publish. You can save the draft and preview it.</p> : null}
        {lacking.length > 0 ? (
          <p className="text-sm text-[var(--hs-danger-strong)]">
            Alt text is missing for: {lacking.join(", ")}. Publishing is blocked until it is added.
          </p>
        ) : null}
        {message ? (
          <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm ${message.kind === "error" ? "text-[var(--hs-danger-strong)]" : "text-ink"}`}>
            {message.text}
          </p>
        ) : null}
      </div>

      <section className="hs-card p-4" aria-label="Page details">
        <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={open.has("meta")} onClick={() => toggleOpen("meta")}>
          <span className="font-semibold text-ink">Page details and share image</span>
          <span className="text-sm text-muted">{open.has("meta") ? "Close" : "Edit"}</span>
        </button>
        {open.has("meta") ? (
          <div className="mt-4 space-y-4">
            <Text label="Page title" value={content.meta.title} onChange={(title) => setContent((c) => ({ ...c, meta: { ...c.meta, title } }))} max={120} />
            <Text label="Description (search results and link previews)" value={content.meta.description} onChange={(description) => setContent((c) => ({ ...c, meta: { ...c.meta, description } }))} rows={2} max={300} />
            <Text label="Rules and Information link" value={content.meta.rulesUrl} onChange={(rulesUrl) => setContent((c) => ({ ...c, meta: { ...c.meta, rulesUrl } }))} max={2048} hint="Optional. Starts with https://. Shown in About and the footer." />
            <Pic label="Share image" ratio={[16, 9]} slot={content.meta.ogImage} onChange={(ogImage) => setContent((c) => ({ ...c, meta: { ...c.meta, ogImage } }))} ctx={ctx} />
          </div>
        ) : null}
      </section>

      <ol className="space-y-3">
        {content.sections.map((section, index) => {
          const isOpen = open.has(section.id);
          return (
            <li key={section.id} className={`hs-card p-4 ${section.hidden ? "opacity-70" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={isOpen} aria-controls={`site-${section.id}`} onClick={() => toggleOpen(section.id)}>
                  <span className="font-semibold text-ink">{SECTION_LABEL[section.type]}</span>
                  {section.hidden ? <span className="hs-pill ml-2 bg-tint text-muted">Hidden</span> : null}
                  <span className="ml-2 text-sm text-muted">{isOpen ? "Close" : "Edit"}</span>
                </button>
                <span className="flex flex-wrap gap-1">
                  <button type="button" className="hs-btn hs-btn-ghost px-2 py-1 text-xs" aria-pressed={Boolean(section.hidden)} onClick={() => replace({ ...section, hidden: !section.hidden })}>
                    {section.hidden ? "Show" : "Hide"}
                  </button>
                  <button type="button" className="hs-btn hs-btn-ghost px-2 py-1 text-xs" disabled={index === 0} aria-label={`Move ${SECTION_LABEL[section.type]} up`} onClick={() => moveSection(index, index - 1)}>
                    Up
                  </button>
                  <button type="button" className="hs-btn hs-btn-ghost px-2 py-1 text-xs" disabled={index === content.sections.length - 1} aria-label={`Move ${SECTION_LABEL[section.type]} down`} onClick={() => moveSection(index, index + 1)}>
                    Down
                  </button>
                </span>
              </div>
              {isOpen ? (
                <div id={`site-${section.id}`} className="mt-4">
                  <SectionFields section={section} replace={replace} ctx={ctx} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="hs-btn hs-btn-primary" disabled={pending || !dirty} onClick={save}>
          {pending ? "Working..." : "Save draft"}
        </button>
      </div>
    </div>
  );
}
