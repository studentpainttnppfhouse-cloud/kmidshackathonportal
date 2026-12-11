export const INFO_TABS = [
  { slug: "about", label: "About" },
  { slug: "how", label: "How it works" },
  { slug: "judging", label: "Judging" },
  { slug: "faq", label: "FAQ" },
] as const;

export type InfoSlug = (typeof INFO_TABS)[number]["slug"];

export function isInfoSlug(value: string): value is InfoSlug {
  return INFO_TABS.some((t) => t.slug === value);
}
