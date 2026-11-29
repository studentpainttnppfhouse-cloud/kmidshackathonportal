import NewEvent from "../../calendar/new/page";
import { guardPage } from "@/lib/page-guard";
export default async function NewMeeting({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  await guardPage();
  const params = await searchParams;
  return NewEvent({
    searchParams: Promise.resolve({ ...params, kind: "meeting" }),
  });
}
