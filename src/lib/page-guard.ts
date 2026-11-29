import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { canSeePage } from "@/lib/policy";
import { pageForPath } from "@/lib/pages";

/**
 * The owner's page grid, checked by each page itself.
 *
 * The (app) layout checks it too, but Next.js does not re-run a shared layout
 * when someone moves between pages inside the app. A member who could not see
 * /email could still open it by clicking a link from /dashboard, because only
 * the page segment was rendered. Every page under (app) calls this first.
 *
 * `x-pathname` is set by middleware on every request, overwriting anything the
 * browser sent, so it can be trusted.
 */
export async function guardPage(): Promise<void> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const here = pageForPath((await headers()).get("x-pathname") ?? "");
  if (here && !canSeePage(viewer, here.key)) redirect("/dashboard?denied=page");
}
