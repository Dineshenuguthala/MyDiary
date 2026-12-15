import { describe, expect, it } from 'vitest';
import {
  changeDiaryPin,
  CUSTOM_PIN_KEY,
  DEFAULT_DIARY_PIN,
  getActiveDiaryPin,
  verifyDiaryPin,
  verifyPinChangeSecretWord,
  type StorageLike,
} from '../diaryLock';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('diaryLock utilities', () => {
  it('uses the default PIN when no custom PIN is saved', () => {
    const storage = createMemoryStorage();
    expect(getActiveDiaryPin(storage)).toBe(DEFAULT_DIARY_PIN);
    expect(verifyDiaryPin(DEFAULT_DIARY_PIN, storage)).toBe(true);
    expect(verifyDiaryPin('9999', storage)).toBe(false);
  });

  it('verifies the secret word strictly while trimming whitespace', () => {
    expect(verifyPinChangeSecretWord('ivegaro_nagamochi')).toBe(true);
    expect(verifyPinChangeSecretWord('  ivegaro_nagamochi  ')).toBe(true);
    expect(verifyPinChangeSecretWord('')).toBe(false);
    expect(verifyPinChangeSecretWord('IVEGARO_NAGAMOCHI')).toBe(false);
    expect(verifyPinChangeSecretWord('wrong_secret')).toBe(false);
  });

  it('blocks PIN changes when the secret word is incorrect', () => {
    const storage = createMemoryStorage();
    const result = changeDiaryPin({
      secretWord: 'wrong_word',
      newPin: '1234',
      confirmPin: '1234',
      storage,
    });

    expect(result.ok).toBe(false);
    expect(storage.getItem(CUSTOM_PIN_KEY)).toBeNull();
    expect(getActiveDiaryPin(storage)).toBe(DEFAULT_DIARY_PIN);
  });

  it('validates new PIN length and confirmation after secret word verification', () => {
    const storage = createMemoryStorage();

    const tooShort = changeDiaryPin({
      secretWord: 'ivegaro_nagamochi',
      newPin: '123',
      confirmPin: '123',
      storage,
    });
    expect(tooShort.ok).toBe(false);

    const mismatch = changeDiaryPin({
      secretWord: 'ivegaro_nagamochi',
      newPin: '1234',
      confirmPin: '5678',
      storage,
    });
    expect(mismatch.ok).toBe(false);
    expect(getActiveDiaryPin(storage)).toBe(DEFAULT_DIARY_PIN);
  });

  it('updates the PIN only when the secret word is verified and inputs are valid', () => {
    const storage = createMemoryStorage();
    const result = changeDiaryPin({
      secretWord: 'ivegaro_nagamochi',
      newPin: '2468',
      confirmPin: '2468',
      storage,
    });

    expect(result).toEqual({ ok: true });
    expect(getActiveDiaryPin(storage)).toBe('2468');
    expect(verifyDiaryPin('2468', storage)).toBe(true);
    expect(verifyDiaryPin(DEFAULT_DIARY_PIN, storage)).toBe(false);
  });
});
