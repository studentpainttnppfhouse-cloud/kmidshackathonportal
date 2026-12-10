"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  requestApplicantReset,
  resetApplicantPassword,
  signInApplicant,
  signUpApplicant,
  type ApplicantFormState,
} from "@/lib/actions/applicant";
import { BotFields, Feedback, PasswordField, SubmitButton } from "@/components/form-bits";
import { MIN_PASSWORD_LENGTH } from "@/lib/constants";

const initial: ApplicantFormState = {};

export function ApplicantSignInForm({ resetDone, track }: { resetDone: boolean; track?: string }) {
  const [state, action] = useActionState(signInApplicant, initial);
  return (
    <form action={action} className="space-y-4">
      <BotFields />
      <input type="hidden" name="track" value={track ?? ""} />
      {resetDone ? <Feedback state={{ ok: "Password changed. Sign in with the new one." }} /> : null}
      <div>
        <label className="hs-label" htmlFor="email">
          Email
        </label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false} className="hs-input" />
      </div>
      <PasswordField id="password" name="password" label="Password" autoComplete="current-password" />
      <Feedback state={state} />
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-base">
        <Link href="/applicant/forgot" className="font-semibold text-brand-deep">
          Forgot your password?
        </Link>
      </p>
    </form>
  );
}

export function ApplicantSignUpForm({track}: {track?: string}) {
  const [state, action] = useActionState(signUpApplicant, initial);
  return (
    <form action={action} className="space-y-4">
      <BotFields />
      <input type="hidden" name="track" value={track ?? ""} />
      <div>
        <label className="hs-label" htmlFor="name">
          Your name
        </label>
        <input id="name" name="name" type="text" required maxLength={100} autoComplete="name" className="hs-input" />
      </div>
      <div>
        <label className="hs-label" htmlFor="email">
          Email
        </label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} className="hs-input" />
      </div>
      <PasswordField
        id="password"
        name="password"
        label="Password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <PasswordField id="confirm" name="confirm" label="Repeat the password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} />
      <Feedback state={state} />
      <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
    </form>
  );
}

export function ApplicantForgotForm() {
  const [state, action] = useActionState(requestApplicantReset, initial);
  if (state.ok) return <Feedback state={state} />;
  return (
    <form action={action} className="space-y-4">
      <BotFields />
      <div>
        <label className="hs-label" htmlFor="email">
          Your account email
        </label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" spellCheck={false} className="hs-input" />
      </div>
      <Feedback state={state} />
      <SubmitButton pendingLabel="Sending…">Email me a reset link</SubmitButton>
    </form>
  );
}

export function ApplicantResetForm({ code }: { code: string }) {
  const [state, action] = useActionState(resetApplicantPassword, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="code" value={code} />
      <PasswordField
        id="password"
        name="password"
        label="New password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      />
      <PasswordField id="confirm" name="confirm" label="Repeat the new password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} />
      <Feedback state={state} />
      <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
    </form>
  );
}
