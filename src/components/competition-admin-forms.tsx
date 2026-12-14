"use client";

import { useActionState, useState } from "react";
import { Feedback, SubmitButton } from "@/components/form-bits";
import {
  deleteTeam,
  recheckSlip,
  confirmPayment,
  issueTeamLink,
  recordArchive,
  reopenSubmission,
  reviewTeam,
  saveCompetitionSettings,
  type AdminState,
} from "@/lib/actions/competition-admin";
import type { CompetitionSettings, Track } from "@/lib/competition/schema";

const initial: AdminState = {};

const MAX_PAYMENT_IMAGES = 4;
const MAX_IMAGE_SIDE = 1600;
const MAX_IMAGE_DATA_URL = 900_000;

/** Shrinks a picture in the browser: at most 1600px on the long side, as a JPEG. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot resize pictures.");
  // JPEG has no transparency: put the picture on white.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.85);
}

// ---------------------------------------------------------------------------
// Organizer settings
// ---------------------------------------------------------------------------

export function SettingsForm({
  formId,
  track,
  settings,
  opensAt,
  closesAt,
  isOwner,
}: {
  formId: string;
  track: Track;
  settings: CompetitionSettings;
  opensAt: string;
  closesAt: string;
  isOwner: boolean;
}) {
  const [state, action] = useActionState(saveCompetitionSettings, initial);
  const [qr, setQr] = useState(settings.paymentQr);
  const [qrError, setQrError] = useState("");
  const [images, setImages] = useState<string[]>(settings.paymentImages);
  const [imageError, setImageError] = useState("");

  const addImages = async (files: FileList | null) => {
    setImageError("");
    if (!files || files.length === 0) return;
    const next = [...images];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PAYMENT_IMAGES) {
        setImageError(`You can add up to ${MAX_PAYMENT_IMAGES} images.`);
        break;
      }
      if (!file.type.startsWith("image/")) {
        setImageError("Use a picture file (PNG, JPG or WebP).");
        continue;
      }
      try {
        const dataUrl = await shrinkImage(file);
        if (dataUrl.length > MAX_IMAGE_DATA_URL) {
          setImageError("That picture is still too large after resizing. Try a simpler or smaller one.");
          continue;
        }
        next.push(dataUrl);
      } catch {
        setImageError("That picture could not be read. Try another file.");
      }
    }
    setImages(next);
  };

  const area = (name: keyof CompetitionSettings, label: string, rows: number, hint?: string) => (
    <div className="sm:col-span-2">
      <label htmlFor={`s-${name}`} className="hs-label">
        {label}
      </label>
      <textarea id={`s-${name}`} name={name} rows={rows} defaultValue={String(settings[name] ?? "")} className="hs-input" />
      {hint ? <p className="mt-1 text-xs text-faint">{hint}</p> : null}
    </div>
  );

  const pickQr = (file: File | undefined) => {
    setQrError("");
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setQrError("Use a PNG, JPG or WebP image.");
    if (file.size > 1_000_000) return setQrError("Keep the QR image under 1 MB.");
    const reader = new FileReader();
    reader.onload = () => setQr(String(reader.result));
    reader.readAsDataURL(file);
  };

  const text = (name: keyof CompetitionSettings, label: string, hint?: string, type = "text") => (
    <div>
      <label htmlFor={`s-${name}`} className="hs-label">
        {label}
      </label>
      <input
        id={`s-${name}`}
        name={name}
        type={type}
        defaultValue={String(settings[name] ?? "")}
        className="hs-input"
      />
      {hint ? <p className="mt-1 text-xs text-faint">{hint}</p> : null}
    </div>
  );
  const tick = (name: keyof CompetitionSettings | "approvePrivacy", label: string) => (
    <label className="flex items-start gap-2 text-sm text-ink">
      <input type="checkbox" name={name} defaultChecked={name !== "approvePrivacy" && Boolean(settings[name])} className="mt-1 accent-pink-500" />
      {label}
    </label>
  );

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="formId" value={formId} />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold text-ink">Opening and closing (Bangkok time)</legend>
        <div>
          <label htmlFor="s-opensAt" className="hs-label">
            Opens
          </label>
          <input id="s-opensAt" name="opensAt" type="datetime-local" step="1" defaultValue={opensAt} className="hs-input" />
        </div>
        <div>
          <label htmlFor="s-closesAt" className="hs-label">
            Closes (registration and Round 1)
          </label>
          <input id="s-closesAt" name="closesAt" type="datetime-local" step="1" defaultValue={closesAt} className="hs-input" />
        </div>
        <div className="sm:col-span-2 space-y-2">
          {tick("closeTimeConfirmed", "The closing date and time above match what is published.")}
          {track === "internal"
            ? tick("internalDeadlineConfirmed", "The internal deadline is confirmed (the same as external).")
            : null}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold text-ink">Published documents</legend>
        {text("rulesUrl", "Rules & Information link", "Optional if you paste the text below.")}
        {text("privacyUrl", "Approved privacy notice link", "Optional if you paste the text below.")}
        {text("promptUrl", "Round 1 prompt link")}
        {text("rubricUrl", "Rubric link")}
        {area(
          "rulesContent",
          "Rules & Information text",
          8,
          "Markdown. Shown in a pop-up and on its own page. Rules need either this text or a link before publishing.",
        )}
        {area(
          "privacyContent",
          "Privacy notice text",
          8,
          "Review this notice with the school before approval. Markdown. Shown in a pop-up and on its own page. Needs either this text or a link before publishing.",
        )}
        {settings.privacyPending && tick("approvePrivacy", "The school has approved the privacy notice above for publication.")}
      </fieldset>

      {track === "external" ? (
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-bold text-ink">Payment (shown in Part E)</legend>
          {text("payeeName", "Payee name")}
          {text("bankName", "Bank")}
          {text("accountNumber", "Account number")}
          {text("promptPayId", "PromptPay ID")}
          {text("expectedFee", "Fee in THB")}
          {area(
            "paymentInstructions",
            "Payment instructions",
            4,
            "Markdown. Shown above the payee details in Part E, for example how to pay and what to write on the slip.",
          )}
          <div className="sm:col-span-2">
            <p className="hs-label">Payment images (up to {MAX_PAYMENT_IMAGES})</p>
            <input type="hidden" name="paymentImages" value={JSON.stringify(images)} />
            {images.length > 0 ? (
              <ul className="mb-2 flex flex-wrap gap-3">
                {images.map((src, i) => (
                  <li key={i} className="text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Payment image ${i + 1}`} className="h-24 w-24 rounded border border-line bg-white object-contain" />
                    <button
                      type="button"
                      onClick={() => setImages(images.filter((_, j) => j !== i))}
                      className="mt-1 text-xs text-danger-strong"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {images.length < MAX_PAYMENT_IMAGES ? (
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(e) => {
                  void addImages(e.target.files);
                  e.target.value = "";
                }}
              />
            ) : null}
            <p className="mt-1 text-xs text-faint">Pictures are shrunk in your browser before they are saved.</p>
            {imageError ? <p className="mt-1 text-xs text-danger-strong">{imageError}</p> : null}
          </div>
          <div>
            <p className="hs-label">Payment QR image</p>
            <input type="hidden" name="paymentQr" value={qr} />
            <input type="hidden" name="paymentQrClear" value={qr ? "" : "1"} />
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Payment QR" className="mb-2 h-32 w-32 rounded border border-line bg-white object-contain" />
            ) : null}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickQr(e.target.files?.[0])} />
            {qr ? (
              <button type="button" onClick={() => setQr("")} className="ml-2 text-xs text-danger-strong">
                Remove
              </button>
            ) : null}
            {qrError ? <p className="mt-1 text-xs text-danger-strong">{qrError}</p> : null}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="s-refundPolicy" className="hs-label">
              Refund and withdrawal policy
            </label>
            <textarea
              id="s-refundPolicy"
              name="refundPolicy"
              rows={3}
              defaultValue={settings.refundPolicy}
              className="hs-input"
            />
            <p className="mt-1 text-xs text-faint">Markdown. Shown in a pop-up in Part E. Needed before publishing.</p>
          </div>
          {text("capacity", "Entry cap", "A whole number. Once this many teams hold a place, registration shows \"Registration is full\". Rejected and withdrawn teams free their place.")}
          <div>
            <label htmlFor="s-capacityNote" className="hs-label">
              How the cap is counted
            </label>
            <input id="s-capacityNote" name="capacityNote" defaultValue={settings.capacityNote} className="hs-input" />
          </div>
          <div className="sm:col-span-2">{tick("capacityDecided", "The cap and how it is counted are decided.")}</div>
        </fieldset>
      ) : null}

      <fieldset className="grid gap-4">
        <legend className="mb-2 text-sm font-bold text-ink">Needed later (not for Round 1)</legend>
        <div>
          <label htmlFor="s-guardianConsentText" className="hs-label">
            Approved guardian consent text (before stage H)
          </label>
          <textarea
            id="s-guardianConsentText"
            name="guardianConsentText"
            rows={2}
            defaultValue={settings.guardianConsentText}
            className="hs-input"
          />
        </div>
        {text("finalPromptNote", "Final prompt and stage AI rules")}
        {text("aiRulesNote", "Notes on assistance and AI rules")}
      </fieldset>

      {isOwner ? (
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-ink">Owner only</legend>
          {tick("publishDelegatedToAdmins", "Let admins publish and take down this form.")}
        </fieldset>
      ) : (
        <input type="hidden" name="publishDelegatedToAdmins" value={settings.publishDelegatedToAdmins ? "on" : ""} />
      )}

      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Saving…">
        Save settings
      </SubmitButton>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Reviewing one team
// ---------------------------------------------------------------------------

export function ReviewForm({
  team,
  canChooseFinalists,
}: {
  team: {
    id: string;
    track: string;
    paymentStatus: string;
    registrationStatus: string;
    accessChecked: boolean;
    finalist: boolean;
    staffNotes: string | null;
  };
  canChooseFinalists: boolean;
}) {
  const [state, action] = useActionState(reviewTeam, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="teamId" value={team.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="r-registration" className="hs-label">
            Registration
          </label>
          <select id="r-registration" name="registrationStatus" defaultValue={team.registrationStatus} className="hs-input">
            <option value="registered">Registered</option>
            <option value="accepted">Accepted</option>
            <option value="rejected">Rejected</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
        </div>
        {team.track === "external" ? (
          <div>
            <label htmlFor="r-payment" className="hs-label">
              Payment
            </label>
            <select id="r-payment" name="paymentStatus" defaultValue={team.paymentStatus} className="hs-input">
              <option value="pending">Not checked yet</option>
              <option value="verified">Verified</option>
              <option value="flagged">Problem, follow up</option>
            </select>
          </div>
        ) : null}
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="accessChecked" defaultChecked={team.accessChecked} className="accent-pink-500" />
        Round 1 folder access checked
      </label>
      <label className={`flex items-center gap-2 text-sm ${canChooseFinalists ? "text-ink" : "text-faint"}`}>
        <input
          type="checkbox"
          name="finalist"
          defaultChecked={team.finalist}
          disabled={!canChooseFinalists}
          className="accent-pink-500"
        />
        Selected finalist {canChooseFinalists ? "" : "(admins and the owner)"}
      </label>
      {!canChooseFinalists && team.finalist ? <input type="hidden" name="finalist" value="on" /> : null}
      <div>
        <label htmlFor="r-notes" className="hs-label">
          Staff notes (never shown to the team)
        </label>
        <textarea id="r-notes" name="staffNotes" rows={3} defaultValue={team.staffNotes ?? ""} className="hs-input" />
      </div>
      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-primary" pendingLabel="Saving…">
        Save review
      </SubmitButton>
    </form>
  );
}

export function ArchiveForm({ submissionId }: { submissionId: string }) {
  const [state, action] = useActionState(recordArchive, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="submissionId" value={submissionId} />
      <label htmlFor={`a-${submissionId}`} className="hs-label">
        Organizer copy made. Where is it kept?
      </label>
      <input id={`a-${submissionId}`} name="archiveNote" className="hs-input" placeholder="Organizer Drive › Round 1 › internal01" />
      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-secondary" pendingLabel="Saving…">
        Record archive
      </SubmitButton>
    </form>
  );
}

export function ReopenForm({ submissionId }: { submissionId: string }) {
  const [state, action] = useActionState(reopenSubmission, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="submissionId" value={submissionId} />
      <label htmlFor={`o-${submissionId}`} className="hs-label">
        Reason for reopening (logged)
      </label>
      <textarea id={`o-${submissionId}`} name="reason" rows={2} className="hs-input" />
      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-danger" pendingLabel="Reopening…">
        Reopen this locked entry
      </SubmitButton>
    </form>
  );
}

export function IssueLinkForm({ teamId }: { teamId: string }) {
  const [state, action] = useActionState(issueTeamLink, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="teamId" value={teamId} />
      <Feedback state={state} />
      {state.link ? (
        <p className="break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs text-ink">{state.link}</p>
      ) : null}
      <SubmitButton className="hs-btn hs-btn-secondary" pendingLabel="Making…">
        Make a new team link
      </SubmitButton>
    </form>
  );
}

/** Owner only: delete a team after typing its ID and a reason. */
export function DeleteTeamForm({ teamId, teamCode }: { teamId: string; teamCode: string }) {
  const [state, action] = useActionState(deleteTeam, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="teamId" value={teamId} />
      <label htmlFor={`del-code-${teamId}`} className="hs-label">
        Type {teamCode} to confirm
      </label>
      <input id={`del-code-${teamId}`} name="confirmCode" className="hs-input max-w-xs" autoComplete="off" required />
      <label htmlFor={`del-reason-${teamId}`} className="hs-label">
        Reason (logged)
      </label>
      <textarea id={`del-reason-${teamId}`} name="reason" rows={2} className="hs-input" required />
      <Feedback state={state} />
      <SubmitButton className="hs-btn hs-btn-danger" pendingLabel="Deleting…">
        Delete {teamCode}
      </SubmitButton>
    </form>
  );
}

/** Staff: run the AI slip check again. */
export function ConfirmPaymentForm({ teamId, note, verified }: { teamId: string; note: string; verified: boolean }) {
  const [state, action] = useActionState(confirmPayment, initial);
  if (verified) return <p className="text-sm font-semibold text-ok-strong">✓ Payment verified</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="note" value={note} />
      <SubmitButton className="hs-btn hs-btn-primary px-3 py-1.5 text-xs" pendingLabel="Saving…">
        Confirm payment successful
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function RecheckSlipForm({ teamId, label }: { teamId: string; label: string }) {
  const [state, action] = useActionState(recheckSlip, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="teamId" value={teamId} />
      <SubmitButton className="hs-btn hs-btn-secondary px-3 py-1.5 text-xs" pendingLabel="Checking… (up to 30 seconds)">
        {label}
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
