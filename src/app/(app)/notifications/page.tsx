import { redirect } from "next/navigation";
import { guardPage } from "@/lib/page-guard";

export default async function NotificationsPage() {
  await guardPage();
  redirect("/announcements/automatic");
}
