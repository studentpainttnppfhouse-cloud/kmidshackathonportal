import "server-only";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/authorize";
import { canEmail, type EmailOp } from "@/lib/policy";

/** Every Email page starts here. Without access, the page does not exist. */
export async function requireEmail(op: EmailOp = "view") {
  const viewer = await requireViewer();
  if (!canEmail(viewer, op)) notFound();
  return viewer;
}
