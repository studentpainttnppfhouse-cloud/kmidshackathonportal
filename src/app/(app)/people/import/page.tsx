import { redirect } from "next/navigation";
import { guardPage } from "@/lib/page-guard";

/** Import was retired; adding someone now happens from the People page. */
export default async function ImportRedirect() {
  await guardPage();
  redirect("/people?add=1");
}
