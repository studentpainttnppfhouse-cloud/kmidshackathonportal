import { createHash } from "node:crypto";

// A purpose-scoped digest is enough to refuse the same staff identity after
// erasure. Do not retain the person's name, email or profile in this record.
export function staffBlockKey(email: string): string {
  return createHash("sha256")
    .update("staff-registration\0" + email.trim().toLowerCase())
    .digest("hex");
}
