import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { OAUTH_STATE_COOKIE, finishFlow, googleConfigured } from '@/lib/auth/google';
import { signInWithEmail } from '@/lib/auth/signin';
import { createDeviceSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

/** Google redirects here. Callback path: /api/auth/callback/google */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const fail = (code: string) => {
    const res = NextResponse.redirect(new URL(`/signin?error=${code}`, url));
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: '/api/auth' });
    return res;
  };

  if (!googleConfigured()) return fail('google_not_configured');
  if (url.searchParams.get('error')) return fail('google_denied');

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jar = await cookies();
  const flowCookie = jar.get(OAUTH_STATE_COOKIE)?.value;
  if (!code || !state || !flowCookie) return fail('google_failed');

  let identity;
  try {
    identity = await finishFlow(request, code, state, flowCookie);
  } catch (err) {
    console.error('[google-oauth]', err instanceof Error ? err.message : err);
    return fail('google_failed');
  }

  // The verified Google email is matched to the applicant/user record by
  // address, with the same invite / approval rules as email sign-in.
  const outcome = await signInWithEmail(identity.email);
  if (outcome.kind === 'refused') return fail('google_refused');

  await createDeviceSession(outcome.user.id);

  let dest = '/dashboard';
  if (outcome.kind === 'blocked') dest = `/blocked/${outcome.status}`;
  else if (!outcome.user.onboarded_at) dest = '/onboarding';
  else if (identity.next) dest = identity.next;

  const res = NextResponse.redirect(new URL(dest, url));
  res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: '/api/auth' });
  return res;
}
