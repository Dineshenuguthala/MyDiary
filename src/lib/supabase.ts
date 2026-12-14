import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const STORAGE_URL_KEY = 'vellum_supabase_url';
const STORAGE_ANON_KEY = 'vellum_supabase_anon_key';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function isAllowedSupabaseUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  if (envUrl && envKey && !envUrl.includes('your-project') && isAllowedSupabaseUrl(envUrl)) {
    return { url: envUrl.trim(), anonKey: envKey.trim() };
  }

  try {
    const localUrl = localStorage.getItem(STORAGE_URL_KEY);
    const localKey = localStorage.getItem(STORAGE_ANON_KEY);
    if (localUrl && localKey && isAllowedSupabaseUrl(localUrl)) {
      return { url: localUrl.trim(), anonKey: localKey.trim() };
    }
  } catch {
    // Ignore storage access errors
  }

  return null;
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  const trimmedUrl = url.trim();
  if (!isAllowedSupabaseUrl(trimmedUrl)) {
    throw new Error('Supabase URL must use https://');
  }
  localStorage.setItem(STORAGE_URL_KEY, trimmedUrl);
  localStorage.setItem(STORAGE_ANON_KEY, anonKey.trim());
  cachedClient = null;
  cachedSignature = '';
}

export function clearSupabaseConfig(): void {
  localStorage.removeItem(STORAGE_URL_KEY);
  localStorage.removeItem(STORAGE_ANON_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    cachedSignature = sig;
  }

  return cachedClient;
}
