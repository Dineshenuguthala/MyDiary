import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const AUTH_COOKIE_NAME = 'vellum_drive_auth';
export const STATE_COOKIE_NAME = 'vellum_oauth_state';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile';

export interface StoredDriveAuth {
  refreshToken: string;
  email: string;
  name: string;
  accessToken?: string;
  expiresAt?: number;
}

export function getGoogleServerConfig(): {
  clientId: string;
  clientSecret: string;
  cookieSecret: string;
} | null {
  const clientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    ''
  )
    .trim()
    .replace(/^["']|["']$/g, '');
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '')
    .trim()
    .replace(/^["']|["']$/g, '');
  const cookieSecret = (
    process.env.AUTH_COOKIE_SECRET ||
    clientSecret ||
    ''
  ).trim();

  if (!clientId || !clientSecret || !cookieSecret) {
    return null;
  }
  return { clientId, clientSecret, cookieSecret };
}

export function getRequestOrigin(req: IncomingMessage): string {
  const configuredOrigin = (process.env.APP_ORIGIN || '').trim().replace(/\/+$/, '');
  if (configuredOrigin && /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(configuredOrigin)) {
    return configuredOrigin;
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:5173';
  const rawHost = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader).split(',')[0].trim();
  const host = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : 'localhost:5173';
  const protoRaw = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto =
    protoRaw === 'http' || protoRaw === 'https'
      ? protoRaw
      : host.startsWith('localhost') || host.startsWith('127.')
        ? 'http'
        : 'https';
  return `${proto}://${host}`;
}

function deriveKey(secret: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      Buffer.from('vellum-quill-cookie-salt-v1', 'utf8'),
      Buffer.from('aes-256-gcm-auth-cookie', 'utf8'),
      32
    )
  );
}

export function encryptPayload(payload: unknown, secret: string): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptPayload<T>(token: string, secret: string): T | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = deriveKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function appendSetCookie(res: ServerResponse, cookieValue: string): void {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieValue);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(prev), cookieValue]);
  }
}

export function buildCookieString(
  name: string,
  value: string,
  opts: { maxAge: number; secure: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${opts.maxAge}`,
  ];
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export function isHttpsOrigin(origin: string): boolean {
  return origin.startsWith('https://');
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function redirect(res: ServerResponse, location: string): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}
