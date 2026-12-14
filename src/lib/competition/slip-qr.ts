import "server-only";
import jsQR from "jsqr";
import sharp from "sharp";
import { db } from "@/lib/db";
import { parseSettings, type CAnswers } from "@/lib/competition/schema";
import { readBytes } from "@/lib/competition/slip-check";
import { judgeSlipQr, type SlipQrCheck } from "@/lib/competition/slip-qr-core";

/**
 * Reads the QR code on a team's payment slip. No AI and no outside service:
 * the image is decoded here and the QR text is checked with slip-qr-core.
 *
 * It runs when staff open a team, so registrations made before this existed
 * are checked too, and it writes nothing to the database. It never throws and
 * never changes payment status: staff press "Confirm payment" themselves.
 */

const SLIP_QUESTION = "E-E06";
const IMAGE = /^image\/(png|jpeg|webp|gif|avif|heic|heif)$/;

/** Every QR string jsQR can find, trying a few sizes (small QRs on big photos). */
export async function decodeQrs(bytes: Buffer): Promise<string[]> {
  const found = new Set<string>();
  const base = sharp(bytes, { failOn: "none" }).rotate();
  const meta = await base.metadata();
  const longest = Math.max(meta.width ?? 0, meta.height ?? 0);
  const sizes = [Math.min(longest, 1600), 1000, 2400].filter((s, i, a) => s > 0 && a.indexOf(s) === i);
  for (const size of sizes) {
    for (const gray of [false, true]) {
      let pipe = sharp(bytes, { failOn: "none" }).rotate().resize({ width: size, height: size, fit: "inside" });
      if (gray) pipe = pipe.grayscale().normalise().toColourspace("srgb");
      const { data, info } = await pipe.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (info.channels !== 4) continue;
      const hit = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, {
        inversionAttempts: "attemptBoth",
      });
      if (hit?.data) found.add(hit.data);
    }
    if (found.size) break;
  }
  return [...found];
}

export async function runSlipQrCheck(teamId: string): Promise<SlipQrCheck | null> {
  try {
    const team = await db.competitionTeam.findUnique({
      where: { id: teamId },
      select: { track: true, registration: true, workflow: { select: { settings: true } } },
    });
    if (!team || team.track !== "external") return null;
    const reg = team.registration as { answers?: CAnswers; files?: Record<string, string> };
    const answers = reg.answers ?? {};
    const settings = parseSettings(team.workflow.settings);
    const claim = { reference: answers["E-E05"] ?? "", amount: answers["E-E02"] ?? "", fee: settings.expectedFee };
    const skipped = (summary: string) => ({ ...judgeSlipQr(null, claim), summary });

    const fileId = reg.files?.[SLIP_QUESTION];
    if (!fileId) {
      return skipped(answers[`${SLIP_QUESTION}__link`] ? "The slip was given as a link. Open it and check the QR by hand." : "No slip file was uploaded.");
    }
    const file = await readBytes(fileId);
    if (typeof file === "string") return skipped(file);
    if (!IMAGE.test(file.mimeType)) return skipped("The slip is a PDF, so the QR was not read. Open it and check by hand.");
    const decoded = await decodeQrs(file.bytes).catch(() => null);
    if (decoded === null) return skipped("The slip image could not be opened. Check it by hand.");
    return judgeSlipQr(decoded, claim);
  } catch {
    return null;
  }
}
