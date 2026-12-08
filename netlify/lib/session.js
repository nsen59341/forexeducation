import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';

const COOKIE = 'staff_session';
const HOURS = 8;
const MAX_FAILS = 5;
const WINDOW_MINUTES = 15;

const sign = (value) => createHmac('sha256', process.env.SESSION_SECRET).update(value).digest('hex');

function sameText(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export function passcodeMatches(given) {
  return sameText(given ?? '', process.env.STAFF_PASSCODE);
}

export function sessionCookie() {
  const expires = Date.now() + HOURS * 3600 * 1000;
  return `${COOKIE}=${expires}.${sign(String(expires))}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${HOURS * 3600}`;
}

export function isSignedIn(req) {
  const cookie = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!cookie) return false;
  const [expires, signature] = cookie.slice(COOKIE.length + 1).split('.');
  if (!expires || !signature || !/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  return sameText(signature, sign(expires));
}

export async function isLockedOut(ip) {
  const since = new Date(Date.now() - WINDOW_MINUTES * 60000).toISOString();
  const { data, error } = await db().from('login_attempts').select('id').eq('ip', ip).gte('created_at', since).limit(MAX_FAILS);
  if (error) throw error;
  return data.length >= MAX_FAILS;
}

export async function recordFailure(ip) {
  const { error } = await db().from('login_attempts').insert({ ip });
  if (error) throw error;
}
