import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  appendSetCookie,
  buildCookieString,
  DRIVE_SCOPE,
  getGoogleServerConfig,
  getRequestOrigin,
  isHttpsOrigin,
  redirect,
  sendJson,
  STATE_COOKIE_NAME,
} from '../_lib/oauthCookie.js';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const cfg = getGoogleServerConfig();
  if (!cfg) {
    sendJson(res, 500, {
      error:
        'Server OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel.',
    });
    return;
  }

  const origin = getRequestOrigin(req);
  const redirectUri = `${origin}/api/auth/callback`;
  const state = crypto.randomBytes(24).toString('hex');

  appendSetCookie(
    res,
    buildCookieString(STATE_COOKIE_NAME, state, {
      maxAge: 600,
      secure: isHttpsOrigin(origin),
    })
  );

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', cfg.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', DRIVE_SCOPE);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('state', state);

  redirect(res, authUrl.toString());
}
