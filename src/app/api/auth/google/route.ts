import { NextResponse } from 'next/server';
import { OAUTH_STATE_COOKIE, googleConfigured, startFlow } from '@/lib/auth/google';

export const dynamic = 'force-dynamic';

/** Starts "Continue with Google": redirects the browser to Google's consent screen. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL('/signin?error=google_not_configured', url));
  }
  const next = url.searchParams.get('next');
  // Only same-site paths; "//evil.com" is protocol-relative, so refuse it.
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : undefined;

  const { url: target, cookie } = await startFlow(request, safeNext);
  const res = NextResponse.redirect(target);
  res.cookies.set(OAUTH_STATE_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: 600,
  });
  return res;
}
