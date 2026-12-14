import type {
  DiaryEntry,
  DiaryMetadata,
  DiaryPageData,
  VoiceNoteMeta,
} from '../types/diary';
import { formatWritingTime } from './dateUtils';
import { extractPlainText } from './pagination';
import { getLocalVoiceBlob } from './storage';

const GOOGLE_CLIENT_ID_KEY = 'vellum_google_client_id';
const GOOGLE_SESSION_KEY = 'vellum_google_session';
const READABLE_SYNC_CACHE_KEY = 'vellum_drive_readable_stamps';
const DRIVE_FOLDER_NAME = 'Vellum & Quill Diary';
const DRIVE_BOOK_FILENAME = 'diary-book.json';
const DRIVE_VOICE_FOLDER = 'Voice Notes';
const DRIVE_PHOTOS_FOLDER = 'Photos';
const DRIVE_READABLE_FOLDER = 'Readable Pages';
const DRIVE_SCOPES = 'https://www.googleapis.com/auth/drive.file openid email profile';

export interface GoogleSession {
  accessToken: string;
  email: string;
  name: string;
  expiresAt: number;
}

export interface DriveBookPayload {
  schemaVersion: 1;
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
  updatedAt: string;
}

interface DriveFileMeta {
  id: string;
  name: string;
  mimeType?: string;
}

let gisLoadPromise: Promise<void> | null = null;
let serverOAuthConfigured: boolean | null = null;

export function isServerOAuthConfigured(): boolean {
  return serverOAuthConfigured === true;
}

export function startServerGoogleLogin(): void {
  window.location.href = '/api/auth/login';
}

export async function restoreServerGoogleSession(): Promise<{
  serverConfigured: boolean;
  session: GoogleSession | null;
}> {
  try {
    const res = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      serverOAuthConfigured = false;
      return { serverConfigured: false, session: null };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      serverOAuthConfigured = false;
      return { serverConfigured: false, session: null };
    }
    const data = (await res.json()) as {
      configured?: boolean;
      authenticated?: boolean;
      accessToken?: string;
      email?: string;
      name?: string;
      expiresAt?: number;
    };
    serverOAuthConfigured = Boolean(data.configured);
    if (data.configured && data.authenticated && data.accessToken) {
      const session: GoogleSession = {
        accessToken: data.accessToken,
        email: data.email || 'Google Account',
        name: data.name || data.email || 'Diary Owner',
        expiresAt: data.expiresAt || Date.now() + 3600_000,
      };
      saveGoogleSession(session);
      return { serverConfigured: true, session };
    }
    if (data.configured && !data.authenticated) {
      saveGoogleSession(null);
    }
    return { serverConfigured: Boolean(data.configured), session: null };
  } catch {
    serverOAuthConfigured = false;
    return { serverConfigured: false, session: null };
  }
}

export async function getValidGoogleSession(): Promise<GoogleSession | null> {
  const existing = getStoredGoogleSession();
  if (existing) return existing;

  if (serverOAuthConfigured !== false) {
    const restored = await restoreServerGoogleSession();
    if (restored.session) return restored.session;
  }
  return null;
}

export function getGoogleClientId(): string | null {
  const rawEnv = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const envId = rawEnv?.trim().replace(/^["']|["']$/g, '');
  if (envId && !envId.includes('your-google-oauth-client-id')) {
    return envId;
  }
  try {
    const saved = localStorage.getItem(GOOGLE_CLIENT_ID_KEY);
    return saved ? saved.trim().replace(/^["']|["']$/g, '') : null;
  } catch {
    return null;
  }
}

export function saveGoogleClientId(clientId: string): void {
  localStorage.setItem(GOOGLE_CLIENT_ID_KEY, clientId.trim());
}

export function clearGoogleClientId(): void {
  localStorage.removeItem(GOOGLE_CLIENT_ID_KEY);
}

export function getStoredGoogleSession(): GoogleSession | null {
  try {
    const raw = sessionStorage.getItem(GOOGLE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleSession;
    if (!parsed.accessToken || Date.now() >= parsed.expiresAt - 30_000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveGoogleSession(session: GoogleSession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(GOOGLE_SESSION_KEY);
    } else {
      sessionStorage.setItem(GOOGLE_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  const existing = getStoredGoogleSession();
  saveGoogleSession(null);
  if (serverOAuthConfigured) {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore network logout errors
    }
    return;
  }
  const g = (window as any).google;
  if (existing?.accessToken && g?.accounts?.oauth2?.revoke) {
    try {
      g.accounts.oauth2.revoke(existing.accessToken);
    } catch {
      // Ignore revoke errors
    }
  }
}

function loadGoogleIdentityScript(): Promise<void> {
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

export async function connectGoogleDrive(
  interactive = true
): Promise<GoogleSession> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Google OAuth Client ID is not configured.');
  }

  await loadGoogleIdentityScript();
  const google = (window as any).google;
  if (!google?.accounts?.oauth2) {
    throw new Error('Google Identity Services unavailable.');
  }

  const tokenResp = await new Promise<{ access_token: string; expires_in: number }>(
    (resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPES,
        callback: (resp: any) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error));
            return;
          }
          resolve(resp);
        },
        error_callback: (err: any) => {
          reject(new Error(err?.message || 'Google sign-in popup was closed or blocked.'));
        },
      });
      client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
    }
  );

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenResp.access_token}` },
  });
  if (!userRes.ok) {
    throw new Error('Unable to read Google profile email.');
  }
  const profile = (await userRes.json()) as { email?: string; name?: string };

  const session: GoogleSession = {
    accessToken: tokenResp.access_token,
    email: profile.email ?? 'Google Account',
    name: profile.name ?? profile.email ?? 'Diary Owner',
    expiresAt: Date.now() + (tokenResp.expires_in || 3600) * 1000,
  };
  saveGoogleSession(session);
  return session;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) {
    saveGoogleSession(null);
    throw new Error('Google Drive session expired. Please reconnect.');
  }
  return res;
}

async function readGoogleError(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) return `${fallback}: ${json.error.message}`;
  } catch {
    // Ignore non-JSON error bodies
  }
  return `${fallback} (HTTP ${res.status})`;
}

function isValidDriveId(id: string | undefined): id is string {
  return Boolean(id && /^[A-Za-z0-9_-]+$/.test(id));
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function listFilesInFolder(
  accessToken: string,
  parentId: string,
  nameFilter?: string
): Promise<DriveFileMeta[]> {
  const clauses = [
    `'${escapeDriveQueryValue(parentId)}' in parents`,
    'trashed = false',
  ];
  if (nameFilter) {
    clauses.push(`name = '${escapeDriveQueryValue(nameFilter)}'`);
  }
  const q = encodeURIComponent(clauses.join(' and '));
  const orderBy = encodeURIComponent('modifiedTime desc');
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=${orderBy}&pageSize=1000&fields=files(id,name,mimeType)&spaces=drive`,
    accessToken
  );
  if (!res.ok) throw new Error(await readGoogleError(res, 'Failed to list Google Drive folder'));
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files ?? [];
}

async function findFileInDrive(
  accessToken: string,
  name: string,
  parentId?: string,
  mimeType?: string
): Promise<DriveFileMeta | null> {
  const clauses = [
    `name = '${escapeDriveQueryValue(name)}'`,
    'trashed = false',
  ];
  if (parentId) clauses.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  if (mimeType) clauses.push(`mimeType = '${escapeDriveQueryValue(mimeType)}'`);

  const q = encodeURIComponent(clauses.join(' and '));
  const orderBy = encodeURIComponent('modifiedTime desc');
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=${orderBy}&fields=files(id,name,mimeType)&spaces=drive`,
    accessToken
  );
  if (!res.ok) throw new Error(await readGoogleError(res, 'Failed to query Google Drive'));
  const data = (await res.json()) as { files?: DriveFileMeta[] };
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<DriveFileMeta> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];

  const res = await driveFetch('https://www.googleapis.com/drive/v3/files', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    throw new Error(await readGoogleError(res, `Failed to create "${name}" folder in Google Drive`));
  }
  return (await res.json()) as DriveFileMeta;
}

interface DiaryFolderIds {
  diaryFolderId: string;
  voiceFolderId: string;
  photosFolderId: string;
  readableFolderId: string;
}

let cachedFolders: { token: string; ids: DiaryFolderIds } | null = null;

async function ensureSubfolder(
  accessToken: string,
  name: string,
  parentId: string
): Promise<string> {
  const existing = await findFileInDrive(
    accessToken,
    name,
    parentId,
    'application/vnd.google-apps.folder'
  );
  if (existing) return existing.id;
  const created = await createDriveFolder(accessToken, name, parentId);
  return created.id;
}

async function ensureDiaryFolders(accessToken: string): Promise<DiaryFolderIds> {
  if (cachedFolders && cachedFolders.token === accessToken) {
    return cachedFolders.ids;
  }

  let rootFolder = await findFileInDrive(
    accessToken,
    DRIVE_FOLDER_NAME,
    'root',
    'application/vnd.google-apps.folder'
  );
  if (!rootFolder) {
    rootFolder = await createDriveFolder(accessToken, DRIVE_FOLDER_NAME);
  }

  const [voiceFolderId, photosFolderId, readableFolderId] = await Promise.all([
    ensureSubfolder(accessToken, DRIVE_VOICE_FOLDER, rootFolder.id),
    ensureSubfolder(accessToken, DRIVE_PHOTOS_FOLDER, rootFolder.id),
    ensureSubfolder(accessToken, DRIVE_READABLE_FOLDER, rootFolder.id),
  ]);

  const ids: DiaryFolderIds = {
    diaryFolderId: rootFolder.id,
    voiceFolderId,
    photosFolderId,
    readableFolderId,
  };
  cachedFolders = { token: accessToken, ids };
  return ids;
}

async function sendMultipartUpload(
  accessToken: string,
  opts: {
    existingFileId?: string;
    name: string;
    parentId?: string;
    mimeType: string;
    body: Blob | string;
  }
): Promise<Response> {
  const boundary = 'vellum_quill_boundary_' + Math.random().toString(36).slice(2);
  const metadata: Record<string, unknown> = {
    name: opts.name,
    mimeType: opts.mimeType,
  };
  if (!opts.existingFileId && opts.parentId) {
    metadata.parents = [opts.parentId];
  }

  const contentBlob =
    typeof opts.body === 'string'
      ? new Blob([opts.body], { type: opts.mimeType })
      : opts.body;

  const multipartBody = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`,
    contentBlob,
    `\r\n--${boundary}--`,
  ]);

  const url =
    opts.existingFileId && isValidDriveId(opts.existingFileId)
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          opts.existingFileId
        )}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  return driveFetch(url, accessToken, {
    method: opts.existingFileId && isValidDriveId(opts.existingFileId) ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });
}

async function uploadMultipartFile(
  accessToken: string,
  opts: {
    existingFileId?: string;
    name: string;
    parentId?: string;
    mimeType: string;
    body: Blob | string;
  }
): Promise<DriveFileMeta> {
  let res = await sendMultipartUpload(accessToken, opts);

  // Recover automatically when an existing Drive file ID was deleted/trashed (HTTP 404)
  if (res.status === 404 && opts.existingFileId) {
    const existingByName = opts.parentId
      ? await findFileInDrive(accessToken, opts.name, opts.parentId).catch(() => null)
      : null;
    res = await sendMultipartUpload(accessToken, {
      ...opts,
      existingFileId: existingByName?.id,
    });
  }

  if (!res.ok) {
    throw new Error(await readGoogleError(res, `Failed to upload ${opts.name} to Google Drive`));
  }
  return (await res.json()) as DriveFileMeta;
}

function isPristineOrEmptyPage(p: DiaryPageData): boolean {
  const plain = extractPlainText(p.contentJson).trim();
  const textBlankOrStarter =
    plain.length === 0 ||
    plain.startsWith('Begin writing here. As your thoughts fill this page');
  return (
    textBlankOrStarter &&
    p.handwritingStrokes.length === 0 &&
    (p.images?.length ?? 0) === 0 &&
    (p.stickyNotes?.length ?? 0) === 0
  );
}

function normalizeMergedPage(p: DiaryPageData): DiaryPageData {
  return {
    ...p,
    handwritingStrokes: p.handwritingStrokes ?? [],
    images: p.images ?? [],
    stickyNotes: p.stickyNotes ?? [],
  };
}

/**
 * Pure merge helper for local vs remote Drive book payloads.
 */
export function mergeBookPayloads(
  local: {
    meta: DiaryMetadata;
    entries: DiaryEntry[];
    pages: DiaryPageData[];
    voiceNotes: VoiceNoteMeta[];
  },
  remote: DriveBookPayload | null
): {
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
} {
  if (!remote || !Array.isArray(remote.pages)) return local;

  const deletedPageSet = new Set<string>([
    ...(local.meta.deletedPageIds ?? []),
    ...(remote.meta.deletedPageIds ?? []),
  ]);
  const deletedVoiceSet = new Set<string>([
    ...(local.meta.deletedVoiceNoteIds ?? []),
    ...(remote.meta.deletedVoiceNoteIds ?? []),
  ]);

  const localPristine =
    local.pages.every((p) => isPristineOrEmptyPage(p)) &&
    local.voiceNotes.length === 0 &&
    (local.meta.deletedPageIds?.length ?? 0) === 0;

  const remoteNewerMeta =
    new Date(remote.meta.updatedAt) > new Date(local.meta.updatedAt) || localPristine;

  const mergedMeta: DiaryMetadata = {
    ...(remoteNewerMeta
      ? { ...local.meta, ...remote.meta }
      : { ...remote.meta, ...local.meta }),
    deletedPageIds: Array.from(deletedPageSet),
    deletedVoiceNoteIds: Array.from(deletedVoiceSet),
  };

  const entryMap = new Map<string, DiaryEntry>();
  if (!localPristine) {
    for (const e of local.entries) entryMap.set(e.id, e);
  }
  for (const re of remote.entries ?? []) {
    const existing = entryMap.get(re.id);
    if (!existing || new Date(re.updatedAt) > new Date(existing.updatedAt)) {
      entryMap.set(re.id, re);
    }
  }

  const localById = new Map<string, DiaryPageData>();
  const pageByNum = new Map<number, DiaryPageData>();
  if (!localPristine) {
    for (const p of local.pages) {
      if (!deletedPageSet.has(p.id)) {
        const normalized = normalizeMergedPage(p);
        pageByNum.set(p.pageNumber, normalized);
        localById.set(p.id, normalized);
      }
    }
  }
  for (const rp of remote.pages) {
    if (deletedPageSet.has(rp.id)) continue;
    // If this page ID already shifted to a different pageNumber locally (e.g. after burning a page),
    // do not resurrect it at its old remote pageNumber.
    const localSameId = localById.get(rp.id);
    if (localSameId && localSameId.pageNumber !== rp.pageNumber) {
      continue;
    }
    const existing = pageByNum.get(rp.pageNumber);
    const existingEmpty = existing ? isPristineOrEmptyPage(existing) : true;
    const remoteHasContent = !isPristineOrEmptyPage(rp);

    const existingImages = new Map(
      (existing?.images ?? []).map((img) => [img.id, img])
    );
    const mergedRemoteImages = (rp.images ?? []).map((img) => {
      const localMatch = existingImages.get(img.id);
      return {
        ...img,
        dataUrl: img.dataUrl || localMatch?.dataUrl || '',
        driveFileId: img.driveFileId ?? localMatch?.driveFileId,
      };
    });

    if (
      !existing ||
      new Date(rp.updatedAt) > new Date(existing.updatedAt) ||
      (existingEmpty && remoteHasContent)
    ) {
      pageByNum.set(
        rp.pageNumber,
        normalizeMergedPage({
          ...rp,
          images: mergedRemoteImages,
          stickyNotes: rp.stickyNotes ?? [],
          readableDriveFileId: rp.readableDriveFileId ?? existing?.readableDriveFileId,
        })
      );
    } else if (existing) {
      // Preserve driveFileIds discovered from remote even when local edit is newer
      const remoteImagesById = new Map((rp.images ?? []).map((i) => [i.id, i]));
      pageByNum.set(
        rp.pageNumber,
        normalizeMergedPage({
          ...existing,
          readableDriveFileId: existing.readableDriveFileId ?? rp.readableDriveFileId,
          images: (existing.images ?? []).map((img) => ({
            ...img,
            driveFileId: img.driveFileId ?? remoteImagesById.get(img.id)?.driveFileId,
          })),
        })
      );
    }
  }

  // Fallback to local pages if remote had zero non-deleted pages
  if (pageByNum.size === 0) {
    for (const p of local.pages) {
      pageByNum.set(p.pageNumber, normalizeMergedPage(p));
    }
  }

  const voiceMap = new Map<string, VoiceNoteMeta>();
  if (!localPristine) {
    for (const v of local.voiceNotes) {
      if (!deletedVoiceSet.has(v.id)) voiceMap.set(v.id, v);
    }
  }
  for (const rv of remote.voiceNotes ?? []) {
    if (deletedVoiceSet.has(rv.id)) continue;
    const existing = voiceMap.get(rv.id);
    voiceMap.set(
      rv.id,
      existing ? { ...rv, ...existing, driveFileId: rv.driveFileId ?? existing.driveFileId } : rv
    );
  }

  const sortedPages = Array.from(pageByNum.values()).sort(
    (a, b) => a.pageNumber - b.pageNumber
  );

  return {
    meta: mergedMeta,
    entries: Array.from(entryMap.values()),
    pages: sortedPages,
    voiceNotes: Array.from(voiceMap.values()),
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function buildReadablePageText(page: DiaryPageData): string {
  const timeStr = page.writtenAt ? ` · ${formatWritingTime(page.writtenAt)}` : '';
  const headerLine = page.heading
    ? `Page ${page.pageNumber} — ${page.heading}${timeStr}`
    : `Page ${page.pageNumber} (${page.entryDate}${timeStr})`;
  const lines: string[] = [headerLine, '='.repeat(headerLine.length), ''];

  const body = extractPlainText(page.contentJson).trim();
  if (body) {
    lines.push(body, '');
  }

  const stickies = (page.stickyNotes ?? []).filter((s) => s.text.trim().length > 0);
  if (stickies.length > 0) {
    lines.push('--- Sticky Notes ---');
    for (const s of stickies) {
      lines.push(`• ${s.text.trim()}`);
    }
    lines.push('');
  }

  const imgs = page.images ?? [];
  if (imgs.length > 0) {
    lines.push('--- Attached Photos ---');
    for (const img of imgs) {
      lines.push(`• ${img.caption.trim() || `Photo (${img.id.slice(0, 8)}.jpg)`}`);
    }
    lines.push('');
  }

  if (page.handwritingStrokes.length > 0) {
    lines.push(`[Contains ${page.handwritingStrokes.length} freehand ink stroke(s)]`, '');
  }

  return lines.join('\n');
}

function loadReadableStamps(): Record<string, string> {
  try {
    const raw = localStorage.getItem(READABLE_SYNC_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveReadableStamps(stamps: Record<string, string>): void {
  try {
    localStorage.setItem(READABLE_SYNC_CACHE_KEY, JSON.stringify(stamps));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncWithGoogleDrive(
  local: {
    meta: DiaryMetadata;
    entries: DiaryEntry[];
    pages: DiaryPageData[];
    voiceNotes: VoiceNoteMeta[];
  },
  forceLocalOverwrite = false
): Promise<{
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
  email: string;
  folderId: string;
}> {
  const session = await getValidGoogleSession();
  if (!session) {
    throw new Error('Google Drive is not connected.');
  }

  const runSyncAttempt = async () => {
    const { diaryFolderId, voiceFolderId, photosFolderId, readableFolderId } =
      await ensureDiaryFolders(session.accessToken);
    const bookFiles = await listFilesInFolder(
      session.accessToken,
      diaryFolderId,
      DRIVE_BOOK_FILENAME
    );
    const existingFile = bookFiles[0] ?? null;
    // Remove any duplicate diary-book.json files created by past concurrent syncs
    for (const dupBook of bookFiles.slice(1)) {
      await deleteDriveFile(dupBook.id).catch(() => {});
    }

    let remotePayload: DriveBookPayload | null = null;
    if (existingFile && !forceLocalOverwrite) {
      const dl = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFile.id)}?alt=media`,
        session.accessToken
      );
      if (dl.ok) {
        const parsed = (await dl.json()) as Partial<DriveBookPayload>;
        if (parsed && parsed.meta && Array.isArray(parsed.pages)) {
          remotePayload = parsed as DriveBookPayload;
        }
      }
    }

    const merged = mergeBookPayloads(local, remotePayload);

    // 1. Upload any newly added photos to Drive /Photos/ (reusing existing files if present)
    const pendingPhotoUpload = merged.pages.some((p) =>
      (p.images ?? []).some((img) => !img.driveFileId && img.dataUrl.startsWith('data:image/'))
    );
    const existingPhotosByName = pendingPhotoUpload
      ? new Map(
          (await listFilesInFolder(session.accessToken, photosFolderId)).map((f) => [f.name, f])
        )
      : null;

    for (const page of merged.pages) {
      if (!page.images || page.images.length === 0) continue;
      for (const img of page.images) {
        if (!img.driveFileId && img.dataUrl.startsWith('data:image/')) {
          const photoName = `${img.id}.jpg`;
          const alreadyUploaded = existingPhotosByName?.get(photoName);
          if (alreadyUploaded) {
            img.driveFileId = alreadyUploaded.id;
          } else {
            const blob = dataUrlToBlob(img.dataUrl);
            const uploaded = await uploadMultipartFile(session.accessToken, {
              name: photoName,
              parentId: photosFolderId,
              mimeType: blob.type || 'image/jpeg',
              body: blob,
            });
            img.driveFileId = uploaded.id;
          }
        }
      }
    }

    // 2. Upload any local voice notes missing from Google Drive (reusing existing files if present)
    const pendingVoiceUpload = merged.voiceNotes.some((vn) => !vn.driveFileId);
    const existingVoicesByName = pendingVoiceUpload
      ? new Map(
          (await listFilesInFolder(session.accessToken, voiceFolderId)).map((f) => [f.name, f])
        )
      : null;

    for (const vn of merged.voiceNotes) {
      if (!vn.driveFileId) {
        const voiceName = `${vn.id}.webm`;
        const alreadyUploaded = existingVoicesByName?.get(voiceName);
        if (alreadyUploaded) {
          vn.driveFileId = alreadyUploaded.id;
        } else {
          const blob = await getLocalVoiceBlob(vn.id);
          if (blob) {
            const uploaded = await uploadMultipartFile(session.accessToken, {
              name: voiceName,
              parentId: voiceFolderId,
              mimeType: vn.mimeType || 'audio/webm',
              body: blob,
            });
            vn.driveFileId = uploaded.id;
          }
        }
      }
    }

    // 3. Mirror non-empty pages as unique .txt files in /Readable Pages/ and prune duplicates
    const existingReadableFiles = await listFilesInFolder(session.accessToken, readableFolderId);
    const readableById = new Map(existingReadableFiles.map((f) => [f.id, f]));
    const readableByName = new Map<string, DriveFileMeta>();
    for (const f of existingReadableFiles) {
      if (!readableByName.has(f.name)) {
        readableByName.set(f.name, f);
      }
    }
    const keptReadableIds = new Set<string>();
    const stamps = loadReadableStamps();

    for (const page of merged.pages) {
      if (isPristineOrEmptyPage(page)) {
        page.readableDriveFileId = undefined;
        continue;
      }
      const padNum = String(page.pageNumber).padStart(3, '0');
      const filename = `Page-${padNum} (${page.entryDate}).txt`;
      const stampKey = `${page.id}:${page.pageNumber}`;

      let targetFileId: string | undefined;
      if (
        page.readableDriveFileId &&
        readableById.has(page.readableDriveFileId) &&
        !keptReadableIds.has(page.readableDriveFileId)
      ) {
        targetFileId = page.readableDriveFileId;
      } else {
        const byName = readableByName.get(filename);
        if (byName && !keptReadableIds.has(byName.id)) {
          targetFileId = byName.id;
        }
      }

      if (
        !forceLocalOverwrite &&
        targetFileId &&
        page.readableDriveFileId === targetFileId &&
        stamps[stampKey] === page.updatedAt &&
        readableById.get(targetFileId)?.name === filename
      ) {
        keptReadableIds.add(targetFileId);
        continue;
      }

      const readableText = buildReadablePageText(page);
      const uploadedReadable = await uploadMultipartFile(session.accessToken, {
        existingFileId: targetFileId,
        name: filename,
        parentId: readableFolderId,
        mimeType: 'text/plain',
        body: readableText,
      });
      page.readableDriveFileId = uploadedReadable.id;
      keptReadableIds.add(uploadedReadable.id);
      stamps[stampKey] = page.updatedAt;
    }
    saveReadableStamps(stamps);

    // Delete any duplicate or obsolete .txt files in /Readable Pages/
    for (const f of existingReadableFiles) {
      if (!keptReadableIds.has(f.id) && f.name.endsWith('.txt')) {
        await deleteDriveFile(f.id).catch(() => {});
      }
    }

    // 4. Strip heavy base64 dataUrls from diary-book.json whenever photo exists in Drive /Photos/
    const slimPagesForDrive: DiaryPageData[] = merged.pages.map((p) => ({
      ...p,
      images: (p.images ?? []).map((img) => ({
        ...img,
        dataUrl: img.driveFileId ? '' : img.dataUrl,
      })),
    }));

    const payload: DriveBookPayload = {
      schemaVersion: 1,
      meta: merged.meta,
      entries: merged.entries,
      pages: slimPagesForDrive,
      voiceNotes: merged.voiceNotes,
      updatedAt: new Date().toISOString(),
    };

    await uploadMultipartFile(session.accessToken, {
      existingFileId: existingFile?.id,
      name: DRIVE_BOOK_FILENAME,
      parentId: diaryFolderId,
      mimeType: 'application/json',
      body: JSON.stringify(payload),
    });

    return {
      ...merged,
      email: session.email,
      folderId: diaryFolderId,
    };
  };

  try {
    return await runSyncAttempt();
  } catch (err) {
    // If cached folder IDs were deleted/trashed in Drive, invalidate cache and retry once
    if (err instanceof Error && /File not found/i.test(err.message)) {
      cachedFolders = null;
      return await runSyncAttempt();
    }
    throw err;
  }
}

export async function downloadDriveImageAsDataUrl(driveFileId: string): Promise<string | null> {
  if (!isValidDriveId(driveFileId)) return null;
  const session = await getValidGoogleSession();
  if (!session) return null;
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    session.accessToken
  );
  if (!res.ok) return null;
  const blob = await res.blob();
  if (blob.type && !blob.type.startsWith('image/')) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function downloadVoiceFromGoogleDrive(driveFileId: string): Promise<Blob | null> {
  if (!isValidDriveId(driveFileId)) return null;
  const session = await getValidGoogleSession();
  if (!session) return null;
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    session.accessToken
  );
  if (!res.ok) return null;
  return res.blob();
}

export async function deleteDriveFile(driveFileId: string): Promise<void> {
  if (!isValidDriveId(driveFileId)) return;
  const session = await getValidGoogleSession();
  if (!session) return;
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    session.accessToken,
    {
      method: 'DELETE',
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(await readGoogleError(res, 'Failed to delete file from Google Drive'));
  }
}

export async function deleteReadablePageFromDrive(
  pageNumber: number,
  entryDate: string,
  readableDriveFileId?: string
): Promise<void> {
  if (readableDriveFileId) {
    await deleteDriveFile(readableDriveFileId).catch(() => {});
  }
  const session = await getValidGoogleSession();
  if (!session) return;
  const { readableFolderId } = await ensureDiaryFolders(session.accessToken);
  const padNum = String(pageNumber).padStart(3, '0');
  const filename = `Page-${padNum} (${entryDate}).txt`;
  const matching = await listFilesInFolder(session.accessToken, readableFolderId, filename);
  for (const file of matching) {
    await deleteDriveFile(file.id).catch(() => {});
  }
}

export async function burnBookInGoogleDrive(
  pages: DiaryPageData[],
  voiceNotes: VoiceNoteMeta[]
): Promise<void> {
  const session = await getValidGoogleSession();
  if (!session) return;
  const { diaryFolderId, voiceFolderId, photosFolderId, readableFolderId } =
    await ensureDiaryFolders(session.accessToken);

  const folderDeletes = await Promise.all([
    listFilesInFolder(session.accessToken, diaryFolderId, DRIVE_BOOK_FILENAME).catch(() => []),
    listFilesInFolder(session.accessToken, readableFolderId).catch(() => []),
    listFilesInFolder(session.accessToken, photosFolderId).catch(() => []),
    listFilesInFolder(session.accessToken, voiceFolderId).catch(() => []),
  ]);
  const idsToDelete = new Set<string>();
  for (const group of folderDeletes) {
    for (const f of group) idsToDelete.add(f.id);
  }
  for (const p of pages) {
    if (p.readableDriveFileId) idsToDelete.add(p.readableDriveFileId);
    for (const img of p.images ?? []) {
      if (img.driveFileId) idsToDelete.add(img.driveFileId);
    }
  }
  for (const vn of voiceNotes) {
    if (vn.driveFileId) idsToDelete.add(vn.driveFileId);
  }
  for (const id of idsToDelete) {
    await deleteDriveFile(id).catch(() => {});
  }
  saveReadableStamps({});
}
