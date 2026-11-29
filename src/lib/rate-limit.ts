import "server-only";

/**
 * Throttling for the endpoints an outsider can reach without an account.
 *
 * The portal already locks an *account* after five bad passwords. That stops
 * somebody grinding one person's password; it does nothing about the two
 * attacks that do not target a single account:
 *
 *   1. Spraying one common password across every @kmids.ac.th address. Each
 *      account sees a single failure, so no lockout ever fires.
 *   2. Guessing invite and reset codes, which are not accounts at all and
 *      therefore have no lockout to hit.
 *
 * Worse, per-account lockout is itself a denial of service: anybody who knows a
 * teammate's email can lock them out of their own portal five requests later.
 * Throttling the *source* is what makes that expensive.
 *
 * Storage is process memory. The portal runs as a single Render instance, so
 * one process sees every request and this is accurate. If the service is ever
 * scaled to more than one instance the limit becomes per-instance — generous,
 * but still a bound. That trade is deliberate: a Redis dependency for a
 * six-person staff portal costs more than it protects, and the account lockout
 * underneath it does not depend on this at all.
 */

type Bucket = { hits: number[]; blockedUntil: number };

const buckets = new Map<string, Bucket>();

/** Nothing here is worth remembering for long; keeps the map from growing. */
const SWEEP_EVERY_MS = 5 * 60 * 1000;
let lastSweep = Date.now();

function sweep(now: number): void {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    const fresh = bucket.hits.some((at) => now - at < 60 * 60 * 1000);
    if (!fresh && bucket.blockedUntil < now) buckets.delete(key);
  }
}

export type RateLimitRule = {
  /** How many attempts are allowed inside the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** How long a breach locks the key out for. */
  blockMs: number;
};

export type RateLimitResult = {
  ok: boolean;
  /** Whole seconds until the caller may try again. */
  retryAfter: number;
  remaining: number;
};

/**
 * The tuning is deliberately gentle on people and harsh on scripts. A person
 * mistyping a password three times in a row is normal; twenty attempts from one
 * address in five minutes is not.
 */
export const RULES = {
  login: { limit: 12, windowMs: 5 * 60 * 1000, blockMs: 15 * 60 * 1000 },
  code: { limit: 10, windowMs: 10 * 60 * 1000, blockMs: 30 * 60 * 1000 },
  write: { limit: 60, windowMs: 60 * 1000, blockMs: 60 * 1000 },
  search: { limit: 90, windowMs: 60 * 1000, blockMs: 30 * 1000 },
  /**
   * Sending to Teams. Much tighter than `write`, because the unit of damage is
   * different: a mistyped document costs one person a correction, a mistyped
   * broadcast costs sixty people a notification each. Twelve in ten minutes is
   * far more than a head will ever need and far less than a loop would send.
   */
  notify: { limit: 12, windowMs: 10 * 60 * 1000, blockMs: 10 * 60 * 1000 },
  /** The public "I forgot my username / password / email" form. */
  recovery: { limit: 3, windowMs: 60 * 60 * 1000, blockMs: 60 * 60 * 1000 },
} as const satisfies Record<string, RateLimitRule>;

export function rateLimit(key: string, rule: RateLimitRule): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const bucket = buckets.get(key) ?? { hits: [], blockedUntil: 0 };

  if (bucket.blockedUntil > now) {
    buckets.set(key, bucket);
    return {
      ok: false,
      retryAfter: Math.ceil((bucket.blockedUntil - now) / 1000),
      remaining: 0,
    };
  }

  bucket.hits = bucket.hits.filter((at) => now - at < rule.windowMs);
  bucket.hits.push(now);

  if (bucket.hits.length > rule.limit) {
    bucket.blockedUntil = now + rule.blockMs;
    bucket.hits = [];
    buckets.set(key, bucket);
    return { ok: false, retryAfter: Math.ceil(rule.blockMs / 1000), remaining: 0 };
  }

  buckets.set(key, bucket);
  return { ok: true, retryAfter: 0, remaining: rule.limit - bucket.hits.length };
}

/** Wipes the record for a key — called after a sign-in actually succeeds. */
export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

export function retryMessage(retryAfter: number): string {
  const minutes = Math.ceil(retryAfter / 60);
  if (minutes <= 1) return "Too many attempts. Wait a minute and try again.";
  return `Too many attempts from this connection. Try again in ${minutes} minutes.`;
}

// ---------------------------------------------------------------------------
// Shared limits for the public endpoints
// ---------------------------------------------------------------------------

/**
 * The same limit, but counted in the database so it holds across every server
 * instance. On Vercel each request can land on a fresh instance with an empty
 * memory map, which made the in-memory limit above close to useless for the
 * endpoints an outsider can reach: sign-in, invite/reset/join codes, recovery,
 * competition registration, public forms and consent.
 *
 * Counting uses fixed windows: one row per key per window, incremented with a
 * single atomic `INSERT ... ON DUPLICATE KEY UPDATE`. Breaching the limit
 * writes a block row. If the database is unreachable the in-memory result is
 * used, so a database hiccup never locks everybody out.
 *
 * The in-memory check runs first and is kept as well: it is free, and it stops
 * a burst against one instance before it costs a query.
 */
export async function rateLimitShared(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const local = rateLimit(key, rule);
  if (!local.ok) return local;

  try {
    const { db } = await import("@/lib/db");
    const now = Date.now();
    const safeKey = key.slice(0, 150);
    const blockKey = `b:${safeKey}`;

    const block = await db.rateLimitHit.findUnique({ where: { key: blockKey } });
    if (block && block.expiresAt.getTime() > now) {
      return { ok: false, retryAfter: Math.ceil((block.expiresAt.getTime() - now) / 1000), remaining: 0 };
    }

    const bucket = Math.floor(now / rule.windowMs);
    const windowKey = `w:${safeKey}:${bucket}`;
    const windowEnds = new Date((bucket + 1) * rule.windowMs);
    await db.$executeRaw`INSERT INTO rate_limits (\`key\`, hits, expiresAt) VALUES (${windowKey}, 1, ${windowEnds}) ON DUPLICATE KEY UPDATE hits = hits + 1`;
    const row = await db.rateLimitHit.findUnique({ where: { key: windowKey }, select: { hits: true } });
    const hits = row?.hits ?? 1;

    if (hits > rule.limit) {
      const until = new Date(now + rule.blockMs);
      await db.$executeRaw`INSERT INTO rate_limits (\`key\`, hits, expiresAt) VALUES (${blockKey}, 1, ${until}) ON DUPLICATE KEY UPDATE expiresAt = ${until}`;
      return { ok: false, retryAfter: Math.ceil(rule.blockMs / 1000), remaining: 0 };
    }

    // Now and then, clear out rows that have run out.
    if (Math.random() < 0.02) {
      await db.rateLimitHit.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
    }

    return { ok: true, retryAfter: 0, remaining: Math.max(0, rule.limit - hits) };
  } catch {
    return local;
  }
}

/** Clears a key in both stores. */
export async function clearRateLimitShared(key: string): Promise<void> {
  clearRateLimit(key);
  try {
    const { db } = await import("@/lib/db");
    const safeKey = key.slice(0, 150);
    await db.rateLimitHit.deleteMany({
      where: { OR: [{ key: `b:${safeKey}` }, { key: { startsWith: `w:${safeKey}:` } }] },
    });
  } catch {
    // Nothing to clear if the table is unreachable.
  }
}
