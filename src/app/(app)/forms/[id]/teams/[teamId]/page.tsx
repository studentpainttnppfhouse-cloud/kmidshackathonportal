import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/authorize";
import { audit } from "@/lib/audit";
import { canCompetition } from "@/lib/policy";
import { formatBytes } from "@/lib/attachments";
import { bangkokTimestamp, loadWorkflow } from "@/lib/competition/server";
import { expandSection, type CAnswers, type CSection } from "@/lib/competition/schema";
import { ArchiveForm, ConfirmPaymentForm, DeleteTeamForm, IssueLinkForm, RecheckSlipForm, ReopenForm, ReviewForm } from "@/components/competition-admin-forms";
import { loadSlipCheck } from "@/lib/competition/slip-check";
import { runSlipQrCheck } from "@/lib/competition/slip-qr";
import { Card, SectionTitle } from "@/components/ui";
import { ResendConsentButton } from "@/components/competition-consent";
import {
  CONSENT_STAGE,
  PICKUP_OPTIONS,
  consentPartState,
  consentStatus,
  type ConsentPart,
  type ConsentPayload,
} from "@/lib/competition/consent";
import { guardPage } from "@/lib/page-guard";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

type Stored = { answers?: CAnswers; files?: Record<string, string>; shown?: string[]; flags?: string[] };

/**
 * One team, every answer, and the staff controls. Identity documents are only
 * linked for admins and the owner; for heads they are listed as "uploaded"
 * without a link, and the file endpoint refuses them too.
 */
export default async function TeamDetailPage({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  await guardPage();
  const viewer = await requireViewer();
  const { id, teamId } = await params;
  const loaded = await loadWorkflow(id);
  if (!loaded || !canCompetition(viewer, "view")) notFound();

  const team = await db.competitionTeam.findUnique({ where: { id: teamId }, include: { submissions: true } });
  if (!team || team.workflowId !== loaded.workflow.id) notFound();

  const seeIdentity = canCompetition(viewer, "view_identity");
  const files = await db.attachment.findMany({
    where: { parentId: team.id, parentType: { in: ["competition_team", "competition_identity"] }, deletedAt: null },
    select: { id: true, name: true, size: true, parentType: true },
  });
  const fileById = new Map(files.map((f) => [f.id, f]));

  await audit(viewer.id, "competition.team.viewed", {
    type: "form",
    id: loaded.form.id,
    detail: `Opened ${team.teamCode}${seeIdentity ? " (with identity documents)" : ""}`,
  });

  const reg = team.registration as Stored;
  const [slip, qrCheck] =
    team.track === "external" ? await Promise.all([loadSlipCheck(team.id), runSlipQrCheck(team.id)]) : [null, null];
  const { definition, workflow } = loaded;

  const answerList = (sections: CSection[], stored: Stored) => {
    const shown = new Set(stored.shown ?? []);
    return sections.map((section) => {
      const rows = expandSection(section, team.memberCount).filter((q) => shown.has(q.id) && q.type !== "display");
      if (rows.length === 0) return null;
      return (
        <div key={section.key} className="space-y-2">
          <p className="text-sm font-bold text-brand-deep">{section.title}</p>
          <dl className="space-y-2 text-sm">
            {rows.map((q) => {
              const fileId = stored.files?.[q.id];
              const file = fileId ? fileById.get(fileId) : undefined;
              const identity = file?.parentType === "competition_identity";
              return (
                <div key={q.id} className="grid gap-0.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
                  <dt className="text-faint">
                    <span className="font-mono text-[10px]">{q.id}</span> {q.label}
                  </dt>
                  <dd className="break-words text-ink">
                    {file ? (
                      identity && !seeIdentity ? (
                        <span className="text-muted">Uploaded (admins and the owner can open it)</span>
                      ) : (
                        <a href={`/api/attachments/${file.id}`} className="text-brand-deep underline">
                          {file.name} · {formatBytes(file.size)}
                        </a>
                      )
                    ) : (
                      (stored.answers?.[q.id] ?? "—")
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      );
    });
  };

  const f = team.submissions.find((s) => s.stage === "F");
  const h = team.submissions.find((s) => s.stage === "H");

  return (
    <div className="hs-enter space-y-5">
      <Link href={`/forms/${loaded.form.id}`} className="text-sm font-semibold text-brand-deep">
        ← {definition.title}
      </Link>

      <Card>
        <p className="hs-eyebrow">{workflow.track === "internal" ? "Internal track" : "External track"}</p>
        <h1 className="hs-h1 mt-1">
          <span className="font-mono text-brand-deep">{team.teamCode}</span> · {team.teamName}
        </h1>
        <p className="mt-2 text-sm text-muted">
          Registered {bangkokTimestamp(team.registeredAt)} · {team.memberCount} member
          {team.memberCount === 1 ? "" : "s"} · schema version {team.schemaVersion}
        </p>
        {reg.flags?.length ? (
          <p className="hs-feedback hs-feedback-error mt-3">Check: {reg.flags.join("; ")}</p>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Review</SectionTitle>
        {/* Only the fields the form shows. Passing the whole row sent every
            stage's answers (health, guardian contacts) to the browser. */}
        {canCompetition(viewer, "review") ? (
          <ReviewForm
            team={{
              id: team.id,
              track: team.track,
              paymentStatus: team.paymentStatus,
              registrationStatus: team.registrationStatus,
              accessChecked: team.accessChecked,
              finalist: team.finalist,
              staffNotes: team.staffNotes,
            }}
            canChooseFinalists={canCompetition(viewer, "edit")} />
        ) : (
          <p className="text-sm text-muted">You can read this registration but not change its status.</p>
        )}
      </Card>

      {workflow.track === "external" ? (
        <Card>
          <SectionTitle>Payment slip QR check (no AI)</SectionTitle>
          <p className="mb-3 text-xs text-faint">
            Reads the QR code that Thai bank apps print on every transfer slip and checks its format and checksum. The QR
            holds the sending bank and the transaction reference, not the amount, so still find this reference in the
            school account before confirming.
          </p>
          {qrCheck ? (
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-ink">
                {qrCheck.verdict === "valid"
                  ? "✓ Real bank slip QR"
                  : qrCheck.verdict === "bad_checksum"
                    ? "⚠ QR checksum is wrong (possible fake)"
                    : qrCheck.verdict === "not_slip_qr"
                      ? "⚠ Not a bank slip QR"
                      : qrCheck.verdict === "no_qr"
                        ? "⚠ No QR found"
                        : "Not checked"}
              </p>
              <p className="text-muted">{qrCheck.summary}</p>
              {qrCheck.qr?.slipFormat ? (
                <dl className="grid gap-1 text-sm sm:grid-cols-[10rem_1fr]">
                  <dt className="text-faint">Sending bank</dt>
                  <dd className="text-ink">{qrCheck.qr.bankName}</dd>
                  <dt className="text-faint">Transaction ref (QR)</dt>
                  <dd className="font-mono text-ink">{qrCheck.qr.transRef}</dd>
                  <dt className="text-faint">Ref the team typed</dt>
                  <dd className="text-ink">
                    {(reg.answers?.["E-E05"] as string | undefined) || "—"}
                    {qrCheck.referenceMatches === true ? " ✓ matches" : qrCheck.referenceMatches === false ? " ✗ differs" : ""}
                  </dd>
                  <dt className="text-faint">Amount the team typed</dt>
                  <dd className="text-ink">
                    {(reg.answers?.["E-E02"] as string | undefined) || "—"} THB
                    {qrCheck.amountMatches === true ? " ✓ equals the fee" : qrCheck.amountMatches === false ? " ✗ not the fee" : ""}
                  </dd>
                </dl>
              ) : qrCheck.qr ? (
                <p className="break-all font-mono text-xs text-faint">QR text: {qrCheck.qr.raw}</p>
              ) : null}
              {qrCheck.notes.length ? (
                <ul className="list-disc space-y-0.5 pl-5 text-muted">
                  {qrCheck.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">The QR check could not run. Check the slip by hand.</p>
          )}
          {canCompetition(viewer, "review") ? (
            <div className="mt-3">
              <ConfirmPaymentForm
                teamId={team.id}
                verified={team.paymentStatus === "verified"}
                note={qrCheck?.qr?.transRef ? `ref ${qrCheck.qr.transRef}` : ""}
              />
            </div>
          ) : null}
        </Card>
      ) : null}

      {workflow.track === "external" ? (
        <Card>
          <SectionTitle>Payment slip check (AI)</SectionTitle>
          <p className="mb-3 text-xs text-faint">
            A hint from Gemini, not proof. It never changes the payment status. Always confirm the money arrived in the
            school account.
          </p>
          {slip ? (
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-ink">
                {slip.verdict === "looks_ok"
                  ? "✓ Looks consistent"
                  : slip.verdict === "check_carefully"
                    ? "⚠ Check carefully"
                    : slip.verdict === "not_a_slip"
                      ? "⚠ Not a payment slip"
                      : slip.status === "error"
                        ? "Check did not finish"
                        : "Not checked"}
                <span className="ml-2 text-xs font-normal text-faint">{bangkokTimestamp(new Date(slip.checkedAt))}</span>
              </p>
              <p className="text-muted">{slip.summary}</p>
              {slip.reasons.length ? (
                <ul className="list-disc space-y-0.5 pl-5 text-muted">
                  {slip.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : null}
              {slip.extracted ? (
                <p className="text-xs text-faint">
                  Read from the slip: {slip.extracted.amount ?? "?"} {slip.extracted.currency || ""} to{" "}
                  {slip.extracted.recipientName || "?"} ({slip.extracted.recipientAccount || "?"}) on{" "}
                  {slip.extracted.transferDate || "?"} {slip.extracted.transferTime} · ref {slip.extracted.reference || "?"}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted">Not checked yet.</p>
          )}
          {canCompetition(viewer, "review") ? (
            <div className="mt-3">
              <RecheckSlipForm teamId={team.id} label={slip ? "Check again" : "Check slip with AI"} />
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Registration answers</SectionTitle>
        <div className="space-y-6">{answerList(definition.sections, reg)}</div>
      </Card>

      <Card>
        <SectionTitle>Round 1 submission (F)</SectionTitle>
        {f ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              {f.status === "final" ? "Final and locked" : "Reopened by the owner, waiting for the team"} · reference{" "}
              <span className="font-mono text-ink">{f.reference}</span>
              {f.finalizedAt ? ` · ${bangkokTimestamp(f.finalizedAt)}` : ""}
            </p>
            <div className="space-y-6">{answerList(definition.f.sections, f.payload as Stored)}</div>
            {f.archiveStatus === "archived" ? (
              <p className="text-sm text-ok-strong">
                Organizer copy recorded {f.archivedAt ? bangkokTimestamp(f.archivedAt) : ""}: {f.archiveNote}
              </p>
            ) : f.status === "final" && canCompetition(viewer, "review") ? (
              <div className="rounded-xl border border-line p-3">
                <p className="mb-2 text-xs text-muted">
                  A saved folder link does not freeze the files. Make an organizer-owned copy of the folder, then
                  record where it is.
                </p>
                <ArchiveForm submissionId={f.id} />
              </div>
            ) : null}
            {f.status === "final" && canCompetition(viewer, "correct") ? (
              <details className="hs-disclosure">
                <summary>Owner: reopen this locked entry</summary>
                <div className="pt-3">
                  <ReopenForm submissionId={f.id} />
                </div>
              </details>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-faint">Not submitted.</p>
        )}
      </Card>

      <Card>
        <SectionTitle>Consent forms</SectionTitle>
        <div className="space-y-5">
          {([1, 2] as ConsentPart[]).map((part) => {
            const state = consentPartState(part, loaded.settings, team);
            const row = team.submissions.find((s) => s.stage === CONSENT_STAGE[part]);
            const members = ((row?.payload as ConsentPayload | undefined)?.members ?? {}) as NonNullable<ConsentPayload["members"]>;
            const status = consentStatus(row?.payload, team.memberCount);
            return (
              <div key={part} className="space-y-2">
                <p className="text-sm font-bold text-brand-deep">
                  Part {part}: {part === 1 ? "Round 1" : "Round 2 (on-site final)"} · {status.signedCount} of {team.memberCount} signed
                </p>
                {!state.open ? <p className="text-sm text-faint">Not open: {state.reason}</p> : null}
                <ul className="space-y-2 text-sm">
                  {status.perMember.map((m) => {
                    const e = members[String(m.n)];
                    return (
                      <li key={m.n} className="rounded-xl border border-line-soft p-3">
                        <p className="font-semibold text-ink">
                          Member {m.n}: {e ? e.studentName : "not signed yet"}
                        </p>
                        {e ? (
                          <div className="mt-1 space-y-0.5 text-muted">
                            <p>Signed {bangkokTimestamp(new Date(e.signedAt))}</p>
                            {e.adult ? (
                              <p>Signed alone: 20 or older on the day of signing.</p>
                            ) : (
                              <p>
                                Guardian: {e.guardianName} ({e.relationship}) · {e.guardianPhone} · {e.guardianEmail}
                              </p>
                            )}
                            {seeIdentity && e.dateOfBirth ? <p>Date of birth: {e.dateOfBirth}</p> : null}
                            {seeIdentity && e.round2 ? (
                              <div className="space-y-0.5">
                                <p>
                                  Emergency contact: {e.round2.emergencyName} · {e.round2.emergencyPhone}
                                </p>
                                <p>
                                  Going home: {PICKUP_OPTIONS[e.round2.pickup]}
                                  {e.round2.pickupName ? ` (${e.round2.pickupName})` : ""}
                                </p>
                                <p>Photos and video: {e.round2.media === "yes" ? "allowed" : "not allowed"}</p>
                                {e.round2.medical ? <p>Medical notes: {e.round2.medical}</p> : null}
                              </div>
                            ) : null}
                            {seeIdentity ? (
                              <p>
                                {e.guardianSignatureId ? (
                                  <>
                                    <a href={`/api/attachments/${e.guardianSignatureId}`} className="text-brand-deep underline">
                                      Guardian signature
                                    </a>{" "}
                                    ·{" "}
                                  </>
                                ) : null}
                                <a href={`/api/attachments/${e.studentSignatureId}`} className="text-brand-deep underline">
                                  Student signature
                                </a>
                              </p>
                            ) : (
                              <p className="text-faint">Signatures, date of birth and safety details: admins and the owner can see them.</p>
                            )}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {canCompetition(viewer, "review") && state.open ? <ResendConsentButton teamId={team.id} part={part} /> : null}
              </div>
            );
          })}
          {canCompetition(viewer, "review") ? (
            <p className="text-xs text-faint">Sending makes a new link; older links stop working.</p>
          ) : null}
        </div>
      </Card>

      {h ? (
        <Card>
          <SectionTitle>Finalist confirmation (H)</SectionTitle>
          {canCompetition(viewer, "edit") ? (
            <div className="space-y-6">{answerList(definition.h.sections, h.payload as Stored)}</div>
          ) : (
            <p className="text-sm text-muted">Received. Admins and the owner can read the details.</p>
          )}
        </Card>
      ) : null}

      {canCompetition(viewer, "edit") ? (
        <Card>
          <SectionTitle>Team link</SectionTitle>
          <p className="mb-3 text-sm text-muted">
            If the team lost its link and email is not working, make a new one here and send it to Member 1 only.
          </p>
          <IssueLinkForm teamId={team.id} />
        </Card>
      ) : null}

      {canCompetition(viewer, "correct") ? (
        <Card>
          <SectionTitle>Delete team</SectionTitle>
          <p className="mb-3 text-sm text-muted">
            Owner only. Use this for a test or duplicate registration. The team, its entries, consent records and judge
            scores are removed, and its files are hidden. A linked applicant account goes back to an editable draft. This
            is logged and cannot be undone.
          </p>
          <DeleteTeamForm teamId={team.id} teamCode={team.teamCode} />
        </Card>
      ) : null}
    </div>
  );
}
