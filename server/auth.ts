import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const RUNTIME_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface SessionPayload {
  userId: string;
  exp: number;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function generateSalt(): string {
  return crypto.randomBytes(16).toString('base64');
}

export function hashPassword(password: string, saltBase64: string): string {
  const salt = Buffer.from(saltBase64, 'base64');
  const derived = crypto.pbkdf2Sync(password, salt, 65536, 32, 'sha256');
  return derived.toString('base64');
}

export function verifyPassword(password: string, saltBase64: string, expectedHashBase64: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltBase64), 'base64');
  const expected = Buffer.from(expectedHashBase64, 'base64');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function signSessionToken(userId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
  const payload: SessionPayload = {
    userId,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', RUNTIME_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', RUNTIME_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateFamilyCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `SGK-${suffix}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () => Array.from({ length: 4 }, () => chars[crypto.randomInt(0, chars.length)]).join('');
  return `INV-${seg()}-${seg()}`;
}

export function generateResetCode(): string {
  return String(100000 + crypto.randomInt(0, 900000));
}

export function hashResetCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('base64');
}

export function normalizeMobile(raw: string): string {
  return raw.trim().replace(/[\s-]/g, '');
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidMobile(mobile: string): boolean {
  const digits = mobile.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

export function sanitizeSafeImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new Error('Profile picture URL must be 500 characters or fewer.');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Profile picture URL must start with https:// or http://.');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof Error && err.message.includes('Profile picture URL')) throw err;
    throw new Error('Invalid profile picture URL.');
  }
}

export interface AuthedRequest extends Request {
  authUserId?: string;
}

export function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === 'sgk_session') {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    token = parseCookieToken(req.headers.cookie);
    usedCookie = token !== null;
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // CSRF check for cookie-authenticated state-changing requests
  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    if (req.headers['x-requested-with'] !== 'SmartGharKharcha') {
      res.status(403).json({ error: 'Missing required CSRF header.' });
      return;
    }
  }

  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }

  req.authUserId = verified.userId;
  next();
}
