import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appendSetCookie,
  AUTH_COOKIE_NAME,
  buildCookieString,
  decryptPayload,
  getGoogleServerConfig,
  getRequestOrigin,
  isHttpsOrigin,
  parseCookies,
  sendJson,
  type StoredDriveAuth,
} from '../_lib/oauthCookie.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const origin = getRequestOrigin(req);
  const reqOrigin = req.headers.origin;
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site') {
    sendJson(res, 403, { error: 'Forbidden cross-origin logout' });
    return;
  }
  if (reqOrigin && reqOrigin !== origin) {
    // Also allow matching the raw Host header in case a proxy rewrote x-forwarded-host
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const rawHost = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || '').split(',')[0].trim();
    let reqHost = '';
    try {
      reqHost = new URL(reqOrigin).host;
    } catch {
      reqHost = '';
    }
    if (!rawHost || reqHost !== rawHost) {
      sendJson(res, 403, { error: 'Forbidden cross-origin logout' });
      return;
    }
  }

  const cfg = getGoogleServerConfig();
  const secure = isHttpsOrigin(origin);

  if (cfg) {
    const cookies = parseCookies(req);
    const raw = cookies[AUTH_COOKIE_NAME];
    const stored = raw ? decryptPayload<StoredDriveAuth>(raw, cfg.cookieSecret) : null;
    if (stored?.refreshToken) {
      try {
        await fetch('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: stored.refreshToken }),
        });
      } catch {
        // Ignore network revoke errors
      }
    }
  }

  appendSetCookie(res, buildCookieString(AUTH_COOKIE_NAME, '', { maxAge: 0, secure }));
  sendJson(res, 200, { ok: true });
}
