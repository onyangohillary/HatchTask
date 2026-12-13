import crypto from 'crypto';
import type { Request, Response } from 'express';

const SESSION_COOKIE_NAME = 'hatchtask_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

declare global {
  var _hatchtaskSessionSecret: string | undefined;
}

function getSessionSecret(): string {
  if (process.env['AUTH_SESSION_SECRET']) {
    return process.env['AUTH_SESSION_SECRET'];
  }
  if (!global._hatchtaskSessionSecret) {
    global._hatchtaskSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._hatchtaskSessionSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  uid: string;
  email: string;
  name: string | null;
}

export function signSessionToken(payload: SessionPayload): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'hatchtask-session' }),
  ).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({
      sub: payload.uid,
      email: payload.email,
      name: payload.name,
      iat: nowSec,
      exp: nowSec + SESSION_TTL_SECONDS,
    }),
  ).toString('base64url');

  const signingInput = `${header}.${body}`;
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts;
  if (!headerB64 || !bodyB64 || !sigB64) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256' || header.typ !== 'hatchtask-session') {
      return null;
    }

    const signingInput = `${headerB64}.${bodyB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(signingInput)
      .digest();
    const actualSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const claims = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      name?: string | null;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims.sub || !claims.email || typeof claims.exp !== 'number' || claims.exp <= nowSec) {
      return null;
    }

    return {
      uid: claims.sub,
      email: claims.email,
      name: typeof claims.name === 'string' ? claims.name : null,
    };
  } catch {
    return null;
  }
}

export function parseSessionCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0]?.trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const attributes = isHttpsRequest(req)
    ? `Path=/; HttpOnly; Max-Age=${SESSION_TTL_SECONDS}; SameSite=None; Secure; Partitioned`
    : `Path=/; HttpOnly; Max-Age=${SESSION_TTL_SECONDS}; SameSite=Lax`;
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encoded}; ${attributes}`);
}

export function clearSessionCookie(req: Request, res: Response): void {
  const attributes = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Max-Age=0; SameSite=None; Secure; Partitioned'
    : 'Path=/; HttpOnly; Max-Age=0; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${attributes}`);
}
