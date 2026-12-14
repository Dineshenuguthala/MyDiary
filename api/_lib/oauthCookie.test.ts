import { describe, expect, it } from 'vitest';
import { decryptPayload, encryptPayload, type StoredDriveAuth } from './oauthCookie.js';

describe('AES-256-GCM OAuth cookie sealing', () => {
  it('encrypts and decrypts StoredDriveAuth cleanly and rejects tampered tokens', () => {
    const secret = 'test-super-secret-key-32-chars!!';
    const data: StoredDriveAuth = {
      refreshToken: '1//0g_refresh_token',
      email: 'owner@gmail.com',
      name: 'Diary Owner',
      accessToken: 'ya29.access',
      expiresAt: 1799999999999,
    };

    const sealed = encryptPayload(data, secret);
    expect(sealed).not.toContain('owner@gmail.com');
    expect(sealed).not.toContain('1//0g_refresh_token');

    const unsealed = decryptPayload<StoredDriveAuth>(sealed, secret);
    expect(unsealed).toEqual(data);

    // Wrong secret or tampered string returns null
    expect(decryptPayload<StoredDriveAuth>(sealed, 'wrong-secret')).toBeNull();
    expect(decryptPayload<StoredDriveAuth>(sealed + 'x', secret)).toBeNull();
  });
});
