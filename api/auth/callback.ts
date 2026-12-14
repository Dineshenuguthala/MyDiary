import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appendSetCookie,
  AUTH_COOKIE_NAME,
  buildCookieString,
  encryptPayload,
  getGoogleServerConfig,
  getRequestOrigin,
  isHttpsOrigin,
  parseCookies,
  redirect,
  STATE_COOKIE_NAME,
  type StoredDriveAuth,
} from '../_lib/oauthCookie.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const cfg = getGoogleServerConfig();
  const origin = getRequestOrigin(req);
  const secure = isHttpsOrigin(origin);

  const clearStateCookie = () => {
    appendSetCookie(
      res,
      buildCookieString(STATE_COOKIE_NAME, '', { maxAge: 0, secure })
    );
  };

  if (!cfg) {
    clearStateCookie();
    redirect(res, '/?drive_auth=error&reason=missing_server_env');
    return;
  }

  const url = new URL(req.url || '/', origin);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const errParam = url.searchParams.get('error');

  if (errParam) {
    clearStateCookie();
    redirect(res, `/?drive_auth=error&reason=${encodeURIComponent(errParam)}`);
    return;
  }

  const cookies = parseCookies(req);
  if (!code || !state || cookies[STATE_COOKIE_NAME] !== state) {
    clearStateCookie();
    redirect(res, '/?drive_auth=error&reason=invalid_state');
    return;
  }

  const redirectUri = `${origin}/api/auth/callback`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    clearStateCookie();
    redirect(res, '/?drive_auth=error&reason=token_exchange_failed');
    return;
  }

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  if (!tokenData.access_token || !tokenData.refresh_token) {
    clearStateCookie();
    redirect(res, '/?drive_auth=error&reason=missing_refresh_token');
    return;
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = userRes.ok
    ? ((await userRes.json()) as { email?: string; name?: string })
    : {};

  const stored: StoredDriveAuth = {
    refreshToken: tokenData.refresh_token,
    email: profile.email || 'Google Account',
    name: profile.name || profile.email || 'Diary Owner',
    accessToken: tokenData.access_token,
    expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
  };

  const sealed = encryptPayload(stored, cfg.cookieSecret);
  clearStateCookie();
  appendSetCookie(
    res,
    buildCookieString(AUTH_COOKIE_NAME, sealed, {
      maxAge: 60 * 60 * 24 * 180, // 180 days
      secure,
    })
  );

  redirect(res, '/?drive_auth=connected');
}
