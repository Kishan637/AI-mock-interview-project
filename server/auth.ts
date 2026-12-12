import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const COOKIE_NAME = 'intervue_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || 'intervueprep-local-dev-secret-key-change-in-prod';
}

interface SessionPayload {
  userId: number;
  email: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    name: string;
    email: string;
    role: 'candidate' | 'admin';
    isActive: boolean;
    targetRole: string;
    bio: string;
    createdAt: string;
  };
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function createAuthToken(userId: number, email: string): string {
  return signSessionToken({
    userId,
    email,
    exp: Date.now() + SESSION_TTL_MS,
  });
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.includes('https')) {
    return true;
  }
  return req.secure || process.env.NODE_ENV === 'production';
}

export function setSessionCookie(
  req: Request,
  res: Response,
  userId: number,
  email: string
): string {
  const token = createAuthToken(userId, email);
  const secure = isSecureRequest(req);

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });

  return token;
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  res.clearCookie(COOKIE_NAME, {
    path: '/',
    sameSite: secure ? 'none' : 'lax',
    secure,
  });
}

export function getUserById(userId: number) {
  const row = db
    .prepare(
      'SELECT id, name, email, role, is_active, target_role, bio, created_at FROM users WHERE id = ?'
    )
    .get(userId) as
    | {
        id: number;
        name: string;
        email: string;
        role: string;
        is_active: number;
        target_role: string;
        bio: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: (row.role === 'admin' ? 'admin' : 'candidate') as 'candidate' | 'admin',
    isActive: row.is_active !== 0,
    targetRole: row.target_role,
    bio: row.bio,
    createdAt: row.created_at,
  };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const cookieToken = req.cookies?.[COOKIE_NAME] as string | undefined;
  const token = bearerToken || cookieToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Your session expired. Please sign in again.' });
    return;
  }

  const user = getUserById(payload.userId);
  if (!user) {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Account not found. Please sign in again.' });
    return;
  }

  if (!user.isActive) {
    clearSessionCookie(req, res);
    res.status(403).json({
      error: 'This account has been deactivated by an administrator.',
    });
    return;
  }

  req.user = user;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
