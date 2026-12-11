"use client";

import { useActionState, useRef, useState } from "react";
import { BotFields, Feedback, SubmitButton } from "@/components/form-bits";
import { signConsent, type ConsentState } from "@/lib/actions/competition-consent";
import { resendConsentEmail, type AdminState } from "@/lib/actions/competition-admin";
import { ADULT_AGE, PICKUP_OPTIONS } from "@/lib/competition/consent-options";

const initial: ConsentState = {};
const W = 500;
const H = 160;

/** A drawing box for a signature. Works with touch, pen and mouse. */
function SignaturePad({ name, label }: { name: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  // Held in state, not written into the input by hand: React re-renders the
  // hidden input on every state change and would reset a hand-set value.
  const [data, setData] = useState("");
  const empty = data === "";

  const prepare = () => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return null;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111111";
    return ctx;
  };

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = prepare();
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const { x, y } = point(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = prepare();
    if (!ctx) return;
    const { x, y } = point(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (canvas.current) setData(canvas.current.toDataURL("image/png"));
  };
  const clear = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    setData("");
  };

  return (
    <div>
      <p className="hs-label">{label}</p>
      <canvas
        ref={(el) => {
          canvas.current = el;
          if (el && !el.dataset.ready) {
            el.dataset.ready = "1";
            const ctx = el.getContext("2d");
            if (ctx) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, W, H);
            }
          }
        }}
        width={W}
        height={H}
        role="img"
        aria-label={`${label}: draw with your finger or mouse`}
        className="w-full rounded-xl border border-line bg-white"
        style={{ touchAction: "none", aspectRatio: `${W} / ${H}` }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
      />
      <input type="hidden" name={name} value={data} readOnly />
      <div className="mt-1 flex items-center justify-between text-xs text-faint">
        <span>{empty ? "Draw inside the box." : "Signature captured."}</span>
        <button type="button" onClick={clear} className="font-semibold text-brand-deep">
          Clear
        </button>
      </div>
    </div>
  );
}

/** Whole years from a YYYY-MM-DD birth date to today's date in Bangkok. The server checks again. */
function ageToday(dob: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).split("-").map(Number);
  let age = today[0] - Number(m[1]);
  if (today[1] < Number(m[2]) || (today[1] === Number(m[2]) && today[2] < Number(m[3]))) age -= 1;
  return age;
}

export function ConsentMemberForm({
  formId,
  token,
  part,
  member,
  studentName,
}: {
  formId: string;
  token: string;
  part: 1 | 2;
  member: number;
  studentName: string;
}) {
  const [state, action] = useActionState(signConsent, initial);
  const [dob, setDob] = useState("");
  const [pickup, setPickup] = useState("");
  const age = ageToday(dob);
  const adult = age !== null && age >= ADULT_AGE;
  const id = (name: string) => `${name}-${part}-${member}`;
  // Once signed, the card locks right away instead of waiting for a reload.
  if (state.ok) {
    return (
      <p role="status" className="hs-feedback hs-feedback-ok">
        <span aria-hidden="true">🔒</span> {state.ok}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="formId" value={formId} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="part" value={part} />
      <input type="hidden" name="member" value={member} />
      <BotFields />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="hs-label">Student full name</label>
          <input className="hs-input" value={studentName} readOnly />
        </div>
        <div>
          <label htmlFor={id("dob")} className="hs-label">
            Student date of birth
          </label>
          <input
            id={id("dob")}
            name="dateOfBirth"
            type="date"
            className="hs-input"
            required
            value={dob}
            onChange={(e) => setDob(e.target.value)}
          />
        </div>
      </div>
      {age === null ? (
        <p className="text-xs text-faint">
          Enter the date of birth first. Students under {ADULT_AGE} sign with a parent or guardian. Students who are{" "}
          {ADULT_AGE} or older may sign alone.
        </p>
      ) : adult ? (
        <p className="hs-feedback hs-feedback-ok text-sm">
          This student is {ADULT_AGE} or older, so they can sign alone. No guardian is needed.
        </p>
      ) : (
        <>
          <p className="text-sm font-semibold text-ink">Parent or guardian</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={id("g-name")} className="hs-label">
                Guardian full name
              </label>
              <input id={id("g-name")} name="guardianName" className="hs-input" required maxLength={200} autoComplete="off" />
            </div>
            <div>
              <label htmlFor={id("g-rel")} className="hs-label">
                Relationship to the student
              </label>
              <input id={id("g-rel")} name="relationship" className="hs-input" required maxLength={80} placeholder="Mother, father, guardian" />
            </div>
            <div>
              <label htmlFor={id("g-phone")} className="hs-label">
                Guardian phone
              </label>
              <input id={id("g-phone")} name="guardianPhone" type="tel" className="hs-input" required maxLength={30} placeholder="+66 81 234 5678" />
            </div>
            <div>
              <label htmlFor={id("g-email")} className="hs-label">
                Guardian email
              </label>
              <input id={id("g-email")} name="guardianEmail" type="email" className="hs-input" required maxLength={254} />
            </div>
          </div>
        </>
      )}

      {part === 2 ? (
        <div className="space-y-4 rounded-xl border border-line-soft p-3">
          <p className="text-sm font-semibold text-ink">On-site safety</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={id("em-name")} className="hs-label">
                Emergency contact during the event
              </label>
              <input id={id("em-name")} name="emergencyName" className="hs-input" required maxLength={200} placeholder="Name and relationship" />
            </div>
            <div>
              <label htmlFor={id("em-phone")} className="hs-label">
                Emergency contact phone
              </label>
              <input id={id("em-phone")} name="emergencyPhone" type="tel" className="hs-input" required maxLength={30} placeholder="+66 81 234 5678" />
            </div>
          </div>
          <fieldset>
            <legend className="hs-label">How does the student go home after each event day?</legend>
            <div className="space-y-1 text-sm text-ink">
              {(Object.entries(PICKUP_OPTIONS) as [string, string][]).map(([value, label]) => (
                <label key={value} className="flex items-start gap-2">
                  <input type="radio" name="pickup" value={value} required className="mt-1 accent-pink-500" onChange={() => setPickup(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {pickup === "other" ? (
            <div>
              <label htmlFor={id("pick-name")} className="hs-label">
                Name of the adult who picks the student up
              </label>
              <input id={id("pick-name")} name="pickupName" className="hs-input" required maxLength={200} />
            </div>
          ) : null}
          <fieldset>
            <legend className="hs-label">May the organizers use photos and video that show the student?</legend>
            <p className="mb-1 text-xs text-faint">For event recaps, the KMIDS Hackathon website and Instagram @kmidshack.</p>
            <div className="flex gap-4 text-sm text-ink">
              <label className="flex items-center gap-2">
                <input type="radio" name="media" value="yes" required className="accent-pink-500" /> Yes
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="media" value="no" required className="accent-pink-500" /> No
              </label>
            </div>
          </fieldset>
          <div>
            <label htmlFor={id("medical")} className="hs-label">
              Medical conditions, medication or allergies staff should know about (optional)
            </label>
            <textarea id={id("medical")} name="medical" rows={2} maxLength={1000} className="hs-input" />
            <p className="mt-1 text-xs text-faint">Only event staff who need it to keep the student safe can see this.</p>
          </div>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="firstAid" required className="mt-1 accent-pink-500" />
            If the student is hurt or unwell, staff may give first aid and call emergency services, then contact the
            emergency contact.
          </label>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="conduct" required className="mt-1 accent-pink-500" />
            The student will follow staff instructions, the venue rules and the Rules &amp; Information.
          </label>
        </div>
      ) : null}

      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="agreed" required className="mt-1 accent-pink-500" />I have read the text above and I agree.
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {age !== null && !adult ? <SignaturePad name="guardianSignature" label="Guardian signature" /> : null}
        <SignaturePad name="studentSignature" label="Student signature" />
      </div>
      <p className="text-xs text-faint">The date is recorded when you press Sign.</p>
      <Feedback state={state} />
      <SubmitButton pendingLabel="Saving…">Sign for {studentName}</SubmitButton>
    </form>
  );
}

/** Staff: email the consent link for one part to every member. */
export function ResendConsentButton({ teamId, part }: { teamId: string; part: 1 | 2 }) {
  const [state, action] = useActionState(resendConsentEmail, {} as AdminState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="part" value={part} />
      <SubmitButton className="hs-btn hs-btn-secondary px-3 py-1.5 text-xs" pendingLabel="Sending…">
        Email Part {part} link to all members
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
