import 'server-only';
import { NextResponse } from 'next/server';

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

// Best-effort per-instance rate limit. Enough to slow down scripted guessing.
const hits = new Map<string, { n: number; reset: number }>();
export function rateLimited(key: string, max = 40, windowMs = 10_000): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return false;
  }
  h.n++;
  return h.n > max;
}

export function clientKey(req: Request, userId?: string | null) {
  return userId ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'anon';
}

/** Signed-in player with a username, or null. Token and board features need both. */
export async function requirePlayer() {
  const { currentUser } = await import('./supabase/server');
  const { getProfile } = await import('./data');
  const user = await currentUser();
  if (!user) return null;
  const profile = await getProfile(user.id);
  if (!profile?.username) return null;
  return { user, profile };
}

export async function readJson(req: Request): Promise<any> {
  return req.json().catch(() => ({}));
}

/** Room and duel codes: letters only, no look-alikes (no I, L or O). */
export function makeCode(len = 5) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  let s = '';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  for (const n of buf) s += abc[n % abc.length];
  return s;
}
