import { z } from "zod";

/**
 * The public event website, as data.
 *
 * Pure on purpose: no database, no server-only imports. The editor (a client
 * component), the public page and the tests all load this same file, so what
 * a head can type is exactly what the page can render.
 *
 * A page is a `meta` block plus an ordered list of sections. Each section has
 * a stable `id`, a `type` that picks its shape, and an optional `hidden` flag.
 * Editors can hide and reorder sections. They cannot add or remove one, so
 * every anchor link on the page keeps working.
 */

/** Database key for the page row and its images. Not a URL: keep it stable. */
export const SITE_SLUG = "medtech-and-digitalhealth";
/** Public URL of the site: the homepage. */
export const SITE_PATH = "/";
export const SUPPORT_EMAIL = "support@kmidshackportal.com";
export const HELP_EMAIL = "help@kmidshackportal.com";
export const REGISTER_INTERNAL = "/register/internal";
export const REGISTER_EXTERNAL = "/register/external";
export const SITE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const SITE_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "avif"] as const;

/** Where a stored site image is served from. */
export function siteImageUrl(imageId: string): string {
  return `/site-media/${encodeURIComponent(imageId)}`;
}

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const short = (max = 160) => z.string().max(max);
const long = (max = 2000) => z.string().max(max);
const markdown = z.string().max(8000);
const optionalUrl = z
  .string()
  .max(2048)
  .refine((value) => value === "" || /^https?:\/\/[^\s]+$/i.test(value), "Use a link that starts with http:// or https://");

export const imageSlotSchema = z.object({
  imageId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,40}$/)
    .optional(),
  alt: short(200),
});
export type ImageSlot = z.infer<typeof imageSlotSchema>;

/** A picture already uploaded for the site, for the editor's library. */
export type LibraryImage = { id: string; name: string };

const base = {
  id: z.string().min(1).max(40),
  hidden: z.boolean().optional(),
};

const heroSection = z.object({
  ...base,
  type: z.literal("hero"),
  eyebrow: short(),
  lines: z.array(short(40)).min(1).max(5),
  subtitle: long(600),
  facts: z.array(z.object({ label: short(40), value: short(120) })).max(6),
  internalCta: short(60),
  externalCta: short(60),
  image: imageSlotSchema,
});

const statsSection = z.object({
  ...base,
  type: z.literal("stats"),
  items: z.array(z.object({ value: short(24), label: short(60) })).min(1).max(6),
});

const aboutSection = z.object({
  ...base,
  type: z.literal("about"),
  heading: short(),
  body: markdown,
  image: imageSlotSchema,
});

const themesSection = z.object({
  ...base,
  type: z.literal("themes"),
  heading: short(),
  intro: long(),
  items: z.array(z.object({ title: short(), body: long(), image: imageSlotSchema })).max(12),
});

const trackCard = z.object({
  name: short(60),
  audience: short(),
  price: short(60),
  points: z.array(short(200)).max(8),
  image: imageSlotSchema,
});

const tracksSection = z.object({
  ...base,
  type: z.literal("tracks"),
  heading: short(),
  intro: long(),
  internal: trackCard,
  external: trackCard,
});

const timelineSection = z.object({
  ...base,
  type: z.literal("timeline"),
  heading: short(),
  intro: long(),
  items: z.array(z.object({ date: short(80), title: short(), body: long(600) })).max(20),
});

const prizesSection = z.object({
  ...base,
  type: z.literal("prizes"),
  heading: short(),
  intro: long(),
  items: z
    .array(z.object({ title: short(), value: short(80), body: long(600), image: imageSlotSchema }))
    .max(12),
});

const howSection = z.object({
  ...base,
  type: z.literal("how"),
  heading: short(),
  intro: long(),
  items: z.array(z.object({ title: short(), body: long(1200) })).max(10),
});

const judgingSection = z.object({
  ...base,
  type: z.literal("judging"),
  heading: short(),
  intro: long(),
  items: z.array(z.object({ title: short(), body: long(600) })).max(12),
});

const faqSection = z.object({
  ...base,
  type: z.literal("faq"),
  heading: short(),
  items: z.array(z.object({ question: short(200), answer: markdown })).max(40),
});

const partnersSection = z.object({
  ...base,
  type: z.literal("partners"),
  heading: short(),
  intro: long(),
  items: z
    .array(z.object({ name: short(80), url: optionalUrl, image: imageSlotSchema }))
    .max(24),
});

const contactSection = z.object({
  ...base,
  type: z.literal("contact"),
  heading: short(),
  body: long(1200),
  image: imageSlotSchema,
});

export const sectionSchema = z.discriminatedUnion("type", [
  heroSection,
  statsSection,
  aboutSection,
  themesSection,
  tracksSection,
  timelineSection,
  prizesSection,
  howSection,
  judgingSection,
  faqSection,
  partnersSection,
  contactSection,
]);

export const contentSchema = z
  .object({
    meta: z.object({
      title: short(120),
      description: long(300),
      ogImage: imageSlotSchema,
      /** The published Rules & Information, linked from About and the footer. */
      rulesUrl: optionalUrl,
    }),
    sections: z.array(sectionSchema).min(1).max(24),
  })
  .superRefine((value, ctx) => {
    const ids = new Set<string>();
    const types = new Set<string>();
    value.sections.forEach((section, index) => {
      if (ids.has(section.id) || types.has(section.type)) {
        ctx.addIssue({
          code: "custom",
          path: ["sections", index],
          message: "Each section may appear once.",
        });
      }
      ids.add(section.id);
      types.add(section.type);
    });
  });

export type SiteContent = z.infer<typeof contentSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type SectionType = Section["type"];
export type SectionOf<T extends SectionType> = Extract<Section, { type: T }>;

export const SECTION_LABEL: Record<SectionType, string> = {
  hero: "Hero",
  stats: "Numbers",
  about: "About",
  themes: "Challenge areas",
  tracks: "Tracks",
  timeline: "Timeline",
  prizes: "Prizes and awards",
  how: "How it works",
  judging: "Judging criteria",
  faq: "FAQ",
  partners: "Partners and sponsors",
  contact: "Contact",
};

/** Anchor ids, one per section type. The nav links to these. */
export const SECTION_ANCHOR: Partial<Record<SectionType, string>> = {
  stats: "numbers",
  about: "about",
  themes: "themes",
  tracks: "tracks",
  timeline: "timeline",
  prizes: "prizes",
  how: "how-it-works",
  judging: "judging",
  faq: "faq",
  partners: "partners",
  contact: "contact",
};

// ---------------------------------------------------------------------------
// First draft
// ---------------------------------------------------------------------------

const none = (): ImageSlot => ({ alt: "" });
const TBA = "To be announced";

export const DEFAULT_CONTENT: SiteContent = {
  meta: {
    title: "KMIDS Hackathon 2027 | MedTech & Digital Health",
    description:
      "KMIDS Hackathon 2027 is a MedTech & Digital Health competition for secondary school students in Thailand, with an online Round 1 and a two-day final on 20 to 21 March 2027.",
    ogImage: none(),
    rulesUrl: "",
  },
  sections: [
    {
      id: "hero",
      type: "hero",
      eyebrow: "KMIDS Hackathon 2027",
      lines: ["MEDTECH", "& DIGITAL", "HEALTH"],
      subtitle:
        "The third KMIDS hackathon, for secondary school students in Thailand. Bring an idea that could make healthcare better. Build it with a team of 1 to 4.",
      facts: [
        { label: "Final", value: "20 to 21 March 2027" },
        { label: "Team size", value: "1 to 4 students" },
        { label: "Where", value: "Round 1 online. Final at KMIDS Building, 7th floor." },
      ],
      internalCta: "Register: KMIDS students",
      externalCta: "Register: other schools",
      image: none(),
    },
    {
      id: "stats",
      type: "stats",
      items: [
        { value: "1 to 4", label: "team size" },
        { value: "150", label: "external team places" },
        { value: "23", label: "finalist teams" },
        { value: "2 days", label: "on-site final" },
      ],
    },
    {
      id: "about",
      type: "about",
      heading: "About",
      body:
        "KMIDS Hackathon 2027 is the third hackathon at King Mongkut's Institute of Technology Ladkrabang International Demonstration School (KMIDS). The theme is MedTech & Digital Health. It is hosted by KMIDS Community Services and the Student Council.\n\nRound 1 is an online qualifier. Round 2 is a two-day on-site final: 23 finalist teams, made up of the top 20 external teams and the top 3 KMIDS teams.\n\nThe final is on Saturday 20 and Sunday 21 March 2027, 8:00 to 17:00 both days, at the KMIDS Building, 7th floor (Auditorium and Gymnasium).\n\nIdeas must be the team's own. Using AI to generate or help generate ideas is prohibited and leads to disqualification.",
      image: none(),
    },
    {
      id: "themes",
      type: "themes",
      heading: "Challenge areas",
      intro:
        "Choose a problem in one of these areas. Your solution can be an app, platform, system, wearable or digital tool.",
      items: [
        {
          title: "Access and hospital efficiency",
          body: "Queues, wait times, telemedicine and triage.",
          image: none(),
        },
        {
          title: "Ageing and chronic care",
          body: "Elderly home care, fall detection, remote monitoring, diabetes and hypertension, and medication adherence.",
          image: none(),
        },
        {
          title: "Prevention and wellbeing",
          body: "Mental health, PM2.5 health, nutrition, accessibility for patients with disabilities, and emergency first aid.",
          image: none(),
        },
      ],
    },
    {
      id: "tracks",
      type: "tracks",
      heading: "Tracks",
      intro: "Pick the track that fits your team. Every team has 1 to 4 students, and each student joins one team only.",
      internal: {
        name: "Internal",
        audience: "KMIDS students",
        price: "Free",
        points: [
          "Teams made entirely of KMIDS students.",
          "KMIDS teams may not mix with other schools.",
          "The top 3 KMIDS teams advance to the final.",
        ],
        image: none(),
      },
      external: {
        name: "External",
        audience: "Other schools in Thailand",
        price: "599 THB per team",
        points: [
          "Secondary school students in Thailand.",
          "Teams may mix schools.",
          "Up to 150 teams.",
          "The top 20 external teams advance to the final.",
        ],
        image: none(),
      },
    },
    {
      id: "timeline",
      type: "timeline",
      heading: "Timeline",
      intro: "Key dates for 2027.",
      items: [
        {
          date: "11 December 2026",
          title: "Registration opens",
          body: "Register your team on the track that fits you.",
        },
        {
          date: "14 February 2027",
          title: "Round 1 closes",
          body: "Send your Round 1 work before this date.",
        },
        {
          date: "17 to 28 February 2027",
          title: "Round 1 judging",
          body: "Judges score every entry.",
        },
        {
          date: "8 March 2027",
          title: "Finalists announced",
          body: "We tell the teams that move on to the final.",
        },
        {
          date: "17 March 2027",
          title: "Team confirmation deadline",
          body: "Finalist teams confirm their place by this date.",
        },
        {
          date: "20 to 21 March 2027",
          title: "On-site final at KMIDS",
          body: "Two days of building, pitching and judging.",
        },
      ],
    },
    {
      id: "prizes",
      type: "prizes",
      heading: "Prizes and awards",
      intro:
        "Every finalist receives a Bronze, Silver or Gold medal (10 / 8 / 5 medals). A Start-Up Excellence Award of 2,000 THB goes to one team from any tier. Every Round 1 entrant gets a certificate.",
      items: [
        { title: "1st place", value: "7,500 THB", body: "Cash prize and a plaque.", image: none() },
        { title: "2nd place", value: "5,000 THB", body: "Cash prize and a plaque.", image: none() },
        { title: "3rd place", value: "3,500 THB", body: "Cash prize and a plaque.", image: none() },
        { title: "Start-Up Excellence Award", value: "2,000 THB", body: "One team from any tier.", image: none() },
      ],
    },
    {
      id: "how",
      type: "how",
      heading: "How it works",
      intro: "Two rounds. One online, one on site.",
      items: [
        {
          title: "Register your team",
          body: "Registration opens 11 December 2026. Choose your track and register a team of 1 to 4 students. External teams pay 599 THB per team. KMIDS teams are free.",
        },
        {
          title: "Round 1, online",
          body: "Round 1 closes on 14 February 2027. Send a video pitch of up to 4 minutes (unlisted YouTube or Google Drive link), a pitch deck of 6 to 10 slides as one PDF, and a one-page Impact Brief PDF (problem, who it affects, solution, intended impact). Use English or Thai. No prototype is required.",
        },
        {
          title: "Finalists are chosen",
          body: "Finalists are announced on 8 March 2027 and confirm by 17 March 2027. The top 20 external teams and the top 3 KMIDS teams advance.",
        },
        {
          title: "The final, on site",
          body: "On 20 to 21 March 2027 at KMIDS. A new, narrower prompt is revealed on Saturday morning. Submit a PDF through a Google Form by 17:00 on Saturday. There are no late or edited submissions. On Sunday each team pitches for 6 minutes, then 4 minutes of Q&A. The final is in English. The team must be the same as in Round 1, with no substitutions.",
        },
      ],
    },
    {
      id: "judging",
      type: "judging",
      heading: "Judging criteria",
      intro:
        `Four judges score each team independently on a 0 to 5 scale. Judges: ${TBA}.`,
      items: [
        { title: "Novelty & Innovation (30%)", body: "How new and original the idea is." },
        { title: "Business Model & Commercial Viability (25%)", body: "Whether the idea could work as a real product or service." },
        { title: "Effectiveness & Impact (20%)", body: "How well it solves the problem and who it helps." },
        { title: "Technology (15%)", body: "How well the technology fits and works." },
        { title: "Presentation (10%)", body: "How clearly the team pitches and answers questions." },
      ],
    },
    {
      id: "faq",
      type: "faq",
      heading: "Questions and answers",
      items: [
        {
          question: "Who can enter?",
          answer:
            "Secondary school students in Thailand. KMIDS students enter the Internal track. Students from other schools enter the External track.",
        },
        {
          question: "How big can a team be?",
          answer:
            "A team has 1 to 4 students. Each student can be in one team only. External teams may mix schools. KMIDS teams may not mix with other schools.",
        },
        {
          question: "Does it cost anything?",
          answer:
            "The Internal track is free. The External track costs 599 THB per team, and there is room for up to 150 teams.",
        },
        {
          question: "Can we use AI to come up with our idea?",
          answer:
            "No. Using AI to generate or help generate ideas is prohibited and leads to disqualification.",
        },
        {
          question: "Who can help us?",
          answer: "Only registered team members and official mentors may help with your work.",
        },
        {
          question: "Do we need to build a prototype?",
          answer:
            "No. A digital prototype (Figma, CAD or a short program) is recommended, but it does not earn extra points.",
        },
        {
          question: "Which language do we use?",
          answer: "Round 1 can be in English or Thai. The on-site final is in English.",
        },
        {
          question: "What do teams receive?",
          answer:
            "Every Round 1 entrant gets a certificate. Every finalist gets a medal. See Prizes and awards for details.",
        },
        {
          question: "Can I get a refund or withdraw?",
          answer: [
            "The Round 1 registration fee of 599 THB is **non-refundable**, and registrations **cannot be withdrawn**.",
            "",
            "- Once a team has registered and paid, the fee is not returned for any reason, including a team deciding not to take part.",
            "- A registered team cannot withdraw its registration or transfer it to another team.",
            "- Paying the fee does not guarantee a place in the finals.",
            "- If the organizers cancel the event entirely, they will contact teams directly.",
          ].join("\n"),
        },
        {
          question: "Who can I ask for help?",
          answer: `For questions about registration, write to ${SUPPORT_EMAIL}. For anything else, write to ${HELP_EMAIL}.`,
        },
      ],
    },
    {
      id: "partners",
      type: "partners",
      heading: "Hosted by",
      intro: "KMIDS Community Services and the Student Council.",
      items: [
        { name: "KMIDS Connect", url: "", image: none() },
        { name: "UniLang", url: "", image: none() },
        { name: "Step by Step", url: "", image: none() },
        { name: "Operation Smile", url: "", image: none() },
        { name: "KMIDS Student Council", url: "", image: none() },
      ],
    },
    {
      id: "contact",
      type: "contact",
      heading: "Ready to build?",
      body: "Register your team today. If you have a question, write to us. We are happy to help.",
      image: none(),
    },
  ],
};

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/** Validates stored JSON. Anything that does not fit becomes the first draft. */
export function parseContent(raw: unknown): SiteContent {
  const result = contentSchema.safeParse(raw);
  return result.success ? result.data : structuredClone(DEFAULT_CONTENT);
}

/** Same check, but keeps the reason so the editor can show it. */
export function validateContent(
  raw: unknown,
): { ok: true; content: SiteContent } | { ok: false; error: string } {
  const result = contentSchema.safeParse(raw);
  if (result.success) return { ok: true, content: result.data };
  const issue = result.error.issues[0];
  const where = issue?.path.join(" > ") ?? "content";
  return { ok: false, error: `${where}: ${issue?.message ?? "Not valid."}` };
}

/** Every image slot in the page, with a label for where it sits. */
export function imageSlots(content: SiteContent): { label: string; slot: ImageSlot }[] {
  const out: { label: string; slot: ImageSlot }[] = [{ label: "Share image", slot: content.meta.ogImage }];
  for (const section of content.sections) {
    const name = SECTION_LABEL[section.type];
    switch (section.type) {
      case "hero":
      case "about":
      case "contact":
        out.push({ label: name, slot: section.image });
        break;
      case "tracks":
        out.push({ label: `${name}: Internal`, slot: section.internal.image });
        out.push({ label: `${name}: External`, slot: section.external.image });
        break;
      case "themes":
      case "prizes":
      case "partners":
        section.items.forEach((item, i) => out.push({ label: `${name} ${i + 1}`, slot: item.image }));
        break;
      default:
        break;
    }
  }
  return out;
}

/** Slots that hold a picture but have no alt text. These block publishing. */
export function missingAlt(content: SiteContent): string[] {
  return imageSlots(content)
    .filter(({ slot }) => slot.imageId && slot.alt.trim().length === 0)
    .map(({ label }) => label);
}

/** Sections that are shown, in their stored order. */
export function visibleSections(content: SiteContent): Section[] {
  return content.sections.filter((section) => !section.hidden);
}
