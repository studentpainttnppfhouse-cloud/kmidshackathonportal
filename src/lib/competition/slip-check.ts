import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getGeminiConfig } from "@/lib/ai/config";
import { rateLimitShared } from "@/lib/rate-limit";
import { parseSettings, type CAnswers } from "@/lib/competition/schema";
import {
  SLIP_RESPONSE_SCHEMA,
  SLIP_STAGE,
  judgeSlip,
  parseExtracted,
  slipPrompt,
  summaryFor,
  type SlipCheck,
  type SlipExpected,
} from "@/lib/competition/slip-check-core";

/**
 * The AI payment slip check, built to be the least important thing in the
 * portal. It only runs after a registration is already saved (or when staff
 * press the button), every step is wrapped, and the outer function never
 * throws. If Gemini is down, slow, out of quota or has no key, the result is
 * just "skipped" or "error" on the staff page: registration, payment review
 * and everything else work exactly as before. It never changes payment status.
 */

const SLIP_QUESTION = "E-E06";
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 25_000;
/** Cost guard: at most this many Gemini slip checks a day across the portal. */
const DAILY = { limit: 250, windowMs: 24 * 3600 * 1000, blockMs: 3600 * 1000 };
const MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif", "application/pdf"]);

function result(status: SlipCheck["status"], summary: string, extra: Partial<SlipCheck> = {}): SlipCheck {
  return { status, verdict: null, summary, reasons: [], extracted: null, model: "", checkedAt: new Date().toISOString(), ...extra };
}

export async function readBytes(attachmentId: string): Promise<{ bytes: Buffer; mimeType: string } | string> {
  const file = await db.attachment.findUnique({
    where: { id: attachmentId },
    select: { mimeType: true, size: true, deletedAt: true, storage: true },
  });
  if (!file || file.deletedAt) return "The slip file is no longer there.";
  if (file.storage !== "db") return "The slip is stored outside the portal, so it was not checked.";
  if (file.size > MAX_BYTES) return "The slip file is too large to check.";
  const mimeType = file.mimeType.toLowerCase();
  if (!MIME.has(mimeType)) return "The slip is not an image or PDF the checker can read.";
  const chunks = await db.attachmentChunk.findMany({ where: { attachmentId }, orderBy: { idx: "asc" }, select: { bytes: true } });
  return { bytes: Buffer.concat(chunks.map((c) => Buffer.from(c.bytes))), mimeType };
}

async function askGemini(apiKey: string, model: string, prompt: string, bytes: Buffer, mimeType: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType, data: bytes.toString("base64") } }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: SLIP_RESPONSE_SCHEMA },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = `Gemini returned ${res.status}.`;
    try {
      message = JSON.parse(body)?.error?.message ?? message;
    } catch {}
    throw new Error(message.slice(0, 200));
  }
  const json = await res.json();
  const parts: { text?: string }[] = json?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

async function check(teamId: string): Promise<SlipCheck> {
  const team = await db.competitionTeam.findUnique({
    where: { id: teamId },
    select: { track: true, registration: true, workflow: { select: { settings: true } } },
  });
  if (!team || team.track !== "external") return result("skipped", "Only external teams pay a fee.");
  const reg = team.registration as { answers?: CAnswers; files?: Record<string, string> };
  const answers = reg.answers ?? {};
  const fileId = reg.files?.[SLIP_QUESTION];
  if (!fileId) {
    return result(
      "skipped",
      answers[`${SLIP_QUESTION}__link`] ? "The slip was given as a link. Open it and check it by hand." : "No slip file was uploaded.",
    );
  }

  const config = await getGeminiConfig();
  if (!config.apiKey) return result("skipped", "No Gemini key is set up, so the slip was not checked.");

  const budget = await rateLimitShared("competition-slip-check:daily", DAILY);
  if (!budget.ok) return result("skipped", "The daily limit for AI slip checks was reached. Check this slip by hand.");

  const file = await readBytes(fileId);
  if (typeof file === "string") return result("skipped", file);

  const settings = parseSettings(team.workflow.settings);
  const fee = Number.parseFloat(settings.expectedFee);
  const expected: SlipExpected = {
    amount: Number.isFinite(fee) ? fee : null,
    payeeName: settings.payeeName,
    bankName: settings.bankName,
    accountNumber: settings.accountNumber,
    claimedAmount: answers["E-E02"] ?? "",
    claimedDate: answers["E-E03"] ?? "",
    claimedTime: answers["E-E04"] ?? "",
    claimedReference: answers["E-E05"] ?? "",
    payerName: answers["E-E01"] ?? "",
  };
  const text = await askGemini(config.apiKey, config.model, slipPrompt(expected), file.bytes, file.mimeType);
  const extracted = parseExtracted(text);
  if (!extracted) return result("error", "Gemini's answer could not be read. Check this slip by hand.", { model: config.model });
  const { verdict, reasons } = judgeSlip(extracted, expected);
  return result("done", summaryFor(verdict), { verdict, reasons, extracted, model: config.model });
}

async function save(teamId: string, outcome: SlipCheck): Promise<void> {
  const payload = outcome as unknown as Prisma.InputJsonValue;
  await db.competitionSubmission.upsert({
    where: { teamId_stage: { teamId, stage: SLIP_STAGE } },
    create: { teamId, stage: SLIP_STAGE, status: "final", payload, schemaVersion: 1, finalizedAt: new Date() },
    update: { payload, finalizedAt: new Date() },
  });
}

/**
 * Runs the check and stores the outcome. Never throws, whatever happens:
 * the worst case is a stored "error" line, or nothing at all.
 */
export async function runSlipCheck(teamId: string): Promise<SlipCheck> {
  let outcome: SlipCheck;
  try {
    outcome = await check(teamId);
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "Gemini took too long." : error instanceof Error ? error.message : "Unknown error.";
    outcome = result("error", `The AI check did not finish (${reason}) Check this slip by hand.`);
  }
  try {
    await save(teamId, outcome);
  } catch {
    // Not even saving matters enough to surface: staff can press Check again.
  }
  return outcome;
}

/** The stored outcome for the staff page, or null. Never throws. */
export async function loadSlipCheck(teamId: string): Promise<SlipCheck | null> {
  try {
    const row = await db.competitionSubmission.findUnique({
      where: { teamId_stage: { teamId, stage: SLIP_STAGE } },
      select: { payload: true },
    });
    return (row?.payload as SlipCheck | undefined) ?? null;
  } catch {
    return null;
  }
}
