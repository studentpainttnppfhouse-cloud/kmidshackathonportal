import { db } from "@/lib/db";
import { staffBlockKey } from "@/lib/staff-block-policy";

export const STAFF_BLOCK_MESSAGE = "This address is not eligible for staff access. Contact the organizer.";

// Staff-only: competitor/applicant accounts deliberately do not consult this.
// Read on every attempt so a block does not depend on deployment or cache age.
export async function isStaffEmailBlocked(email: string): Promise<boolean> {
  return !!(await db.setting.findUnique({
    where: { key: staffBlockKey(email) },
    select: { key: true },
  }));
}
