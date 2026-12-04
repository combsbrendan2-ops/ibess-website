/**
 * Encrypts members' Google refresh tokens before they're stored, and signs the
 * short-lived "state" value that ties a Google consent screen to the person
 * who started it. The key comes from CALENDAR_TOKEN_KEY, or NEXTAUTH_SECRET
 * when that isn't set.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function key(purpose: string) {
  const secret = process.env.CALENDAR_TOKEN_KEY || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('Set CALENDAR_TOKEN_KEY or NEXTAUTH_SECRET to store calendar connections.');
  return createHash('sha256').update(`${purpose}:${secret}`).digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key('refresh-token'), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.');
}

export function decryptToken(stored: string): string {
  const [version, iv, tag, body] = stored.split('.');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('Unreadable stored token.');
  const decipher = createDecipheriv('aes-256-gcm', key('refresh-token'), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

const sign = (payload: string) => createHmac('sha256', key('oauth-state')).update(payload).digest('base64url');

/** A tamper-proof value naming the person and when it stops being valid. */
export function signState(email: string, ttlMs = 10 * 60_000, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ email, exp: now + ttlMs, n: randomBytes(8).toString('hex') })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** The email in a state value, or null if it was altered or has expired. */
export function verifyState(state: string, now = Date.now()): string | null {
  const [payload, signature] = state.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { email, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof email === 'string' && typeof exp === 'number' && exp > now ? email : null;
  } catch {
    return null;
  }
}
