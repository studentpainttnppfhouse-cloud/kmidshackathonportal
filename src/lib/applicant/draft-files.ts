import "server-only";
import { db } from "@/lib/db";
import { CHUNK_BYTES, MAX_UPLOAD_BYTES, safeFileName, safeMimeType } from "@/lib/attachments";
import { checkDocumentFile, expandSection, fieldName, memberCountFrom, MAX_REGISTRATION_BYTES, type CSection } from "@/lib/competition/schema";

// Called only with a server-resolved application owned by the current applicant.
export async function draftNames(applicationId: string): Promise<Record<string, string>> {
  const rows = await db.applicantDraftChunk.findMany({ where: { applicationId, idx: 0 }, select: { question: true, name: true } });
  return Object.fromEntries(rows.map(r => [r.question, r.name]));
}

export async function restoreFiles(applicationId: string, data: FormData) {
  const chunks = await db.applicantDraftChunk.findMany({ where: { applicationId }, orderBy: { idx: "asc" } });
  const parts = new Map<string, ArrayBuffer[]>();
  for (const chunk of chunks) {
    const key = fieldName(chunk.question);
    const current = data.get(key);
    if ((current instanceof File && current.size) || data.has(key + "__link")) continue;
    const list = parts.get(chunk.question) ?? [];
    list.push(Uint8Array.from(chunk.bytes).buffer);
    parts.set(chunk.question, list);
  }
  for (const [id, buffers] of parts) {
    const meta = chunks.find(c => c.question === id)!;
    data.set(fieldName(id), new File(buffers, meta.name, { type: meta.mime }));
  }
}

export async function prepareFiles(applicationId: string, sections: CSection[], data: FormData) {
  const count = memberCountFrom(sections, name => String(data.get(name) ?? ""));
  const keep: string[] = [];
  const savedFiles: Record<string,string> = {};
  const rows = [];
  let bytes = 0;
  const existing = await draftNames(applicationId);
  for (const q of sections.flatMap(s => expandSection(s, count))) {
    if (q.type !== "document" && q.type !== "proof") continue;
    const key = fieldName(q.id);
    if (q.type === "proof" && data.has(key + "__link")) continue;
    const file = data.get(key);
    if (!(file instanceof File) || !file.size) {
      if (existing[q.id]) { keep.push(q.id); savedFiles[q.id] = existing[q.id]; }
      continue;
    }
    const error = checkDocumentFile(q.label, file, MAX_UPLOAD_BYTES);
    if (error) return { error };
    bytes += file.size;
    if (bytes > MAX_REGISTRATION_BYTES) return { error: "Choose smaller documents. The total upload limit is 20 MB." };
    const name = safeFileName(file.name);
    savedFiles[q.id] = name;
    const buffer = Buffer.from(await file.arrayBuffer());
    for (let pos = 0, idx = 0; pos < buffer.length; pos += CHUNK_BYTES, idx++) {
      rows.push({ applicationId, question: q.id, idx, name, mime: safeMimeType(file.type, name), bytes: buffer.subarray(pos, pos + CHUNK_BYTES) });
    }
  }
  if (keep.length) {
    const retained = await db.applicantDraftChunk.findMany({ where: { applicationId, question: { in: keep } }, select: { bytes: true } });
    for (const part of retained) bytes += part.bytes.length;
    if (bytes > MAX_REGISTRATION_BYTES) return { error: "Choose smaller documents. The total upload limit is 20 MB." };
  }
  return { rows, keep, savedFiles };
}
