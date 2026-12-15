export const DEFAULT_DIARY_PIN = '04102005';
export const CUSTOM_PIN_KEY = 'vellum_diary_pin_v1';
const DEFAULT_PIN_SECRET_WORD = 'ivegaro_nagamochi';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function resolveStorage(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  if (typeof localStorage !== 'undefined') return localStorage;
  return undefined;
}

export function getPinChangeSecretWord(): string {
  const configured = import.meta.env.VITE_DIARY_SECRET_WORD as string | undefined;
  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  return DEFAULT_PIN_SECRET_WORD;
}

export function verifyPinChangeSecretWord(candidate: string): boolean {
  return candidate.trim() === getPinChangeSecretWord();
}

export function getActiveDiaryPin(storage?: StorageLike): string {
  const target = resolveStorage(storage);
  if (!target) return DEFAULT_DIARY_PIN;
  try {
    const saved = target.getItem(CUSTOM_PIN_KEY);
    if (saved && saved.trim().length >= 4) {
      return saved.trim();
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_DIARY_PIN;
}

export function verifyDiaryPin(candidate: string, storage?: StorageLike): boolean {
  return candidate.trim() === getActiveDiaryPin(storage);
}

export function changeDiaryPin(params: {
  secretWord: string;
  newPin: string;
  confirmPin?: string;
  storage?: StorageLike;
}): { ok: true } | { ok: false; error: string } {
  if (!verifyPinChangeSecretWord(params.secretWord)) {
    return {
      ok: false,
      error: 'Incorrect secret word. Only the diary owner can change the PIN.',
    };
  }

  const trimmedNew = params.newPin.trim();
  if (trimmedNew.length < 4) {
    return {
      ok: false,
      error: 'New PIN must be at least 4 characters.',
    };
  }

  if (params.confirmPin !== undefined && trimmedNew !== params.confirmPin.trim()) {
    return {
      ok: false,
      error: 'New PIN and confirmation do not match.',
    };
  }

  const target = resolveStorage(params.storage);
  if (!target) {
    return {
      ok: false,
      error: 'Could not save new PIN in browser storage.',
    };
  }

  try {
    target.setItem(CUSTOM_PIN_KEY, trimmedNew);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Could not save new PIN in browser storage.',
    };
  }
}
