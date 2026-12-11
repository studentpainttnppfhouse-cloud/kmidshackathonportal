'use client';

import { useActionState, useState } from 'react';
import { Heart, LogIn, KeyRound, Loader2 } from 'lucide-react';
import { EcgLine } from '@/components/ecg';
import { signInAction, type SignInState } from './actions';

const initialState: SignInState = { error: null };

const OAUTH_ERRORS: Record<string, string> = {
  google_denied: 'Google sign-in was cancelled.',
  google_failed: 'Google sign-in could not be completed. Please try again.',
  google_refused: 'That Google account is not allowed. Use your school address, or ask the event Owner for an invite.',
  google_not_configured: 'Google sign-in is not set up on this deployment.',
};

export function SignInForm({
  next,
  domain,
  googleEnabled = false,
  oauthError,
}: {
  next?: string;
  domain: string;
  googleEnabled?: boolean;
  oauthError?: string;
}) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);
  const [showKey, setShowKey] = useState(false);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-6"
      style={{
        background:
          'radial-gradient(120% 90% at 50% -10%, var(--surface) 0%, var(--wash) 55%, var(--surface-3) 100%)',
      }}
    >
      <div className="absolute inset-x-0 top-0 opacity-50">
        <EcgLine width={1200} height={90} animate />
      </div>

      <div className="relative w-full max-w-[420px] animate-fadeup rounded-3xl border border-line bg-surface p-9 shadow-raised">
        <div className="mb-7 flex items-center gap-2.5">
          <div className="grid h-[38px] w-[38px] place-items-center rounded-[11px] bg-pink text-white">
            <Heart size={20} strokeWidth={1.75} />
          </div>
          <div className="text-[16px] font-extrabold tracking-[-0.02em]">Hackathon Studio</div>
        </div>

        <h1 className="mb-1.5 text-2xl font-extrabold tracking-[-0.02em]">Staff sign-in</h1>
        <p className="mb-6 text-muted-2">
          KMIDS Hackathon 2027 · MedTech &amp; Digital Health
        </p>

        {oauthError && OAUTH_ERRORS[oauthError] ? (
          <p role="alert" className="mb-3 rounded-md bg-danger-soft px-3 py-2.5 text-[12.5px] font-medium text-danger">
            {OAUTH_ERRORS[oauthError]}
          </p>
        ) : null}

        {googleEnabled ? (
          <>
            <a
              href={`/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`}
              className="btn-secondary mb-4 flex w-full items-center justify-center gap-2 py-3"
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
                <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
              </svg>
              Continue with Google
            </a>
            <div className="mb-4 flex items-center gap-3 text-[11.5px] text-muted-2">
              <div className="h-px flex-1 bg-line" /> or <div className="h-px flex-1 bg-line" />
            </div>
          </>
        ) : null}

        <form action={formAction} className="flex flex-col gap-3">
          {next ? <input type="hidden" name="next" value={next} /> : null}

          <div>
            <label className="label" htmlFor="email">
              School email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              required
              placeholder={`yourname@${domain}`}
              className="input"
              aria-describedby={state.error ? 'signin-error' : 'signin-hint'}
            />
          </div>

          {showKey ? (
            <div>
              <label className="label" htmlFor="inviteCode">
                Invite key
              </label>
              <input
                id="inviteCode"
                name="inviteCode"
                type="text"
                autoComplete="off"
                placeholder="e.g. OPS-2027-A7F3"
                className="input font-mono uppercase tracking-[0.08em]"
              />
            </div>
          ) : null}

          {state.error ? (
            <p
              id="signin-error"
              role="alert"
              className="rounded-md bg-danger-soft px-3 py-2.5 text-[12.5px] font-medium text-danger"
            >
              {state.error}
            </p>
          ) : null}

          <button type="submit" disabled={pending} className="btn-primary mt-1 w-full py-3">
            {pending ? (
              <>
                <Loader2 size={16} className="animate-[spin_1s_linear_infinite]" />
                Signing you in…
              </>
            ) : (
              <>
                <LogIn size={16} />
                Sign in
              </>
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setShowKey((v) => !v)}
          className="btn-tertiary mt-3 w-full"
        >
          <KeyRound size={14} />
          {showKey ? 'I do not have a key' : 'I have an invite key'}
        </button>

        <div className="my-5 h-px bg-line" />

        <p id="signin-hint" className="text-[12.5px] leading-relaxed text-muted-2">
          No password needed — just your <strong className="text-ink">@{domain}</strong> address.
          This device stays signed in, so you will not have to do this again on event morning.
        </p>
      </div>
    </div>
  );
}
