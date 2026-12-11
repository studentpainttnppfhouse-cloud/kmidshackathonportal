import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

/**
 * "Continue with Google".
 *
 * Plain OAuth 2.0 authorization-code flow with PKCE and an OIDC nonce. Google
 * only proves *which email address* the person controls; everything after that
 * (invites, tiers, blocked screens, the long-lived device session) is the
 * existing email sign-in in signin.ts, keyed on that verified address.
 *
 * Callback path: /api/auth/callback/google
 */
export const GOOGLE_CALLBACK_PATH = '/api/auth/callback/google';
export const OAUTH_STATE_COOKIE = 'hs_oauth';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export function googleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && authSecret(),
  );
}

function authSecret(): string | undefined {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || undefined;
}

function secretKey(): Uint8Array {
  const s = authSecret();
  if (!s) throw new Error('AUTH_SECRET is not set.');
  return new TextEncoder().encode(s);
}

/**
 * The public origin used to build the redirect URI. AUTH_URL wins so the value
 * registered in Google Cloud is always the one sent; otherwise fall back to the
 * origin the request came in on (works on Vercel previews if registered).
 */
export function baseUrl(request: Request): string {
  const fixed = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  if (fixed) return fixed.replace(/\/+$/, '');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const proto = request.headers.get('x-forwarded-proto') ?? 'https';
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

interface FlowState {
  state: string;
  nonce: string;
  verifier: string;
  next?: string;
}

export async function startFlow(
  request: Request,
  next?: string,
): Promise<{ url: string; cookie: string }> {
  const state = randomBytes(16).toString('base64url');
  const nonce = randomBytes(16).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  const cookie = await new SignJWT({ state, nonce, verifier, next } satisfies FlowState)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('10m')
    .sign(secretKey());

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: baseUrl(request) + GOOGLE_CALLBACK_PATH,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { url: `${AUTH_ENDPOINT}?${params}`, cookie };
}

export interface GoogleIdentity {
  email: string;
  name?: string;
  next?: string;
}

/** Verifies state, exchanges the code, verifies the ID token. Throws on any failure. */
export async function finishFlow(
  request: Request,
  code: string,
  returnedState: string,
  cookieValue: string,
): Promise<GoogleIdentity> {
  const { payload } = await jwtVerify(cookieValue, secretKey());
  const flow = payload as unknown as FlowState;
  if (!returnedState || flow.state !== returnedState) throw new Error('state mismatch');

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: baseUrl(request) + GOOGLE_CALLBACK_PATH,
      grant_type: 'authorization_code',
      code_verifier: flow.verifier,
    }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`token exchange failed (${res.status})`);
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) throw new Error('no id_token');

  const { payload: claims } = await jwtVerify(id_token, JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: process.env.GOOGLE_CLIENT_ID!,
  });
  if (claims.nonce !== flow.nonce) throw new Error('nonce mismatch');
  if (claims.email_verified !== true || typeof claims.email !== 'string') {
    throw new Error('email not verified');
  }
  return {
    email: claims.email,
    name: typeof claims.name === 'string' ? claims.name : undefined,
    next: flow.next,
  };
}
