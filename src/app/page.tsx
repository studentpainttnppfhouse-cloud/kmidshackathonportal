import type { Metadata } from "next";
import { appOrigin } from "@/lib/request";
import { DEFAULT_CONTENT, SITE_PATH, siteImageUrl } from "@/lib/site/content";
import { loadPublished } from "@/lib/site/server";
import { SiteView } from "@/components/site/site-view";
import { ApplicantNavProvider } from "@/components/applicant-nav";
import { getApplicant } from "@/lib/applicant/session";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const content = (await loadPublished()) ?? DEFAULT_CONTENT;
  const { title, description, ogImage } = content.meta;
  const origin = await appOrigin();
  const image = ogImage.imageId ? [{ url: `${origin}${siteImageUrl(ogImage.imageId)}`, alt: ogImage.alt }] : undefined;
  return {
    metadataBase: new URL(origin),
    title: { absolute: title },
    description,
    alternates: { canonical: SITE_PATH },
    // The portal as a whole stays out of search engines. This one page is public.
    robots: { index: true, follow: true },
    openGraph: { type: "website", title, description, url: SITE_PATH, siteName: "KMIDS Hackathon 2027", images: image },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image?.map((i) => i.url) },
  };
}

export default async function PublicSitePage() {
  const content = await loadPublished();
  // Only a hint for the nav link (Login or Applications); never blocks the page.
  const applicant = await getApplicant().catch(() => null);
  return (
    <ApplicantNavProvider signedIn={applicant !== null}>
      <SiteView content={content ?? DEFAULT_CONTENT} />
    </ApplicantNavProvider>
  );
}
