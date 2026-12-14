import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appendSetCookie,
  AUTH_COOKIE_NAME,
  buildCookieString,
  decryptPayload,
  encryptPayload,
  getGoogleServerConfig,
  getRequestOrigin,
  isHttpsOrigin,
  parseCookies,
  sendJson,
  type StoredDriveAuth,
} from '../_lib/oauthCookie.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const cfg = getGoogleServerConfig();
  if (!cfg) {
    sendJson(res, 200, { configured: false, authenticated: false });
    return;
  }

  const origin = getRequestOrigin(req);
  const secure = isHttpsOrigin(origin);
  const cookies = parseCookies(req);
  const raw = cookies[AUTH_COOKIE_NAME];
  if (!raw) {
    sendJson(res, 200, { configured: true, authenticated: false });
    return;
  }

  const stored = decryptPayload<StoredDriveAuth>(raw, cfg.cookieSecret);
  if (!stored?.refreshToken) {
    appendSetCookie(res, buildCookieString(AUTH_COOKIE_NAME, '', { maxAge: 0, secure }));
    sendJson(res, 200, { configured: true, authenticated: false });
    return;
  }

  // Return cached access token if still valid for > 90 seconds
  if (stored.accessToken && stored.expiresAt && Date.now() < stored.expiresAt - 90_000) {
    sendJson(res, 200, {
      configured: true,
      authenticated: true,
      accessToken: stored.accessToken,
      email: stored.email,
      name: stored.name,
      expiresAt: stored.expiresAt,
    });
    return;
  }

  // Silently mint a fresh 1-hour access token using the stored Refresh Token
  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: stored.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!refreshRes.ok) {
    if (refreshRes.status === 400 || refreshRes.status === 401) {
      appendSetCookie(res, buildCookieString(AUTH_COOKIE_NAME, '', { maxAge: 0, secure }));
    }
    sendJson(res, 200, { configured: true, authenticated: false });
    return;
  }

  const refreshed = (await refreshRes.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!refreshed.access_token) {
    sendJson(res, 200, { configured: true, authenticated: false });
    return;
  }

  const expiresAt = Date.now() + (refreshed.expires_in || 3600) * 1000;
  const updated: StoredDriveAuth = {
    ...stored,
    accessToken: refreshed.access_token,
    expiresAt,
  };

  appendSetCookie(
    res,
    buildCookieString(AUTH_COOKIE_NAME, encryptPayload(updated, cfg.cookieSecret), {
      maxAge: 60 * 60 * 24 * 180,
      secure,
    })
  );

  sendJson(res, 200, {
    configured: true,
    authenticated: true,
    accessToken: refreshed.access_token,
    email: stored.email,
    name: stored.name,
    expiresAt,
  });
}
