import type { JSONContent } from '@tiptap/react';
import type {
  DiaryEntry,
  DiaryMetadata,
  DiaryPageData,
  InkColor,
  ScriptMode,
  VoiceNoteMeta,
} from '../types/diary';
import { formatDiaryDate, generateUuid, getTodayIsoDate } from './dateUtils';
import { downloadVoiceFromGoogleDrive } from './googleDrive';
import { getSupabaseClient } from './supabase';

const DB_NAME = 'vellum_quill_diary_v1';
const DB_VERSION = 1;

const STORES = {
  meta: 'meta',
  entries: 'entries',
  pages: 'pages',
  voiceNotes: 'voice_notes',
  voiceBlobs: 'voice_blobs',
} as const;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.meta)) {
        db.createObjectStore(STORES.meta, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.entries)) {
        db.createObjectStore(STORES.entries, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.pages)) {
        const store = db.createObjectStore(STORES.pages, { keyPath: 'id' });
        store.createIndex('pageNumber', 'pageNumber', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.voiceNotes)) {
        db.createObjectStore(STORES.voiceNotes, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.voiceBlobs)) {
        db.createObjectStore(STORES.voiceBlobs);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName: string, value: unknown, key?: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    if (key !== undefined) {
      store.put(value, key);
    } else {
      store.put(value);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createEmptyDoc(initialText?: string): JSONContent {
  if (initialText) {
    return {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: initialText }],
        },
      ],
    };
  }
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function createStarterBook(): {
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
} {
  const diaryId = generateUuid();
  const entryId = generateUuid();
  const today = getTodayIsoDate();
  const now = new Date().toISOString();

  const meta: DiaryMetadata = {
    id: diaryId,
    title: 'Personal Journal',
    lastPageNumber: 1,
    stoppedAtPage: 1,
    activeInkColor: 'blue-black',
    scriptMode: 'english',
    showQuill: true,
    updatedAt: now,
  };

  const entry: DiaryEntry = {
    id: entryId,
    diaryId,
    entryDate: today,
    title: formatDiaryDate(today),
    createdAt: now,
    updatedAt: now,
  };

  const page1: DiaryPageData = {
    id: generateUuid(),
    diaryId,
    entryId,
    pageNumber: 1,
    entryDate: today,
    heading: formatDiaryDate(today),
    contentJson: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Begin writing here. As your thoughts fill this page, they will flow gracefully onto the facing leaf and turn into fresh pages automatically.',
            },
          ],
        },
        {
          type: 'paragraph',
        },
      ],
    },
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor: 'blue-black',
    bookmarked: false,
    paperSeed: 17,
    updatedAt: now,
  };

  const page2: DiaryPageData = {
    id: generateUuid(),
    diaryId,
    entryId,
    pageNumber: 2,
    entryDate: today,
    heading: '',
    contentJson: createEmptyDoc(),
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor: 'blue-black',
    bookmarked: false,
    paperSeed: 42,
    updatedAt: now,
  };

  const page3: DiaryPageData = {
    id: generateUuid(),
    diaryId,
    entryId: null,
    pageNumber: 3,
    entryDate: today,
    heading: '',
    contentJson: createEmptyDoc(),
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor: 'blue-black',
    bookmarked: false,
    paperSeed: 73,
    updatedAt: now,
  };

  const page4: DiaryPageData = {
    id: generateUuid(),
    diaryId,
    entryId: null,
    pageNumber: 4,
    entryDate: today,
    heading: '',
    contentJson: createEmptyDoc(),
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor: 'blue-black',
    bookmarked: false,
    paperSeed: 91,
    updatedAt: now,
  };

  return { meta, entries: [entry], pages: [page1, page2, page3, page4] };
}

export function createBlankPage(
  diaryId: string,
  pageNumber: number,
  entryId: string | null,
  entryDate: string,
  inkColor: InkColor,
  heading = ''
): DiaryPageData {
  return {
    id: generateUuid(),
    diaryId,
    entryId,
    pageNumber,
    entryDate,
    heading,
    contentJson: createEmptyDoc(),
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor,
    bookmarked: false,
    paperSeed: ((pageNumber * 37 + 13) % 97) + 1,
    updatedAt: new Date().toISOString(),
  };
}

export function isSafeImageDataUrl(url: string): boolean {
  return /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(url.trim());
}

function hasPageContent(p: DiaryPageData): boolean {
  const txt = JSON.stringify(p.contentJson ?? {});
  return (
    txt.length > 90 ||
    (p.handwritingStrokes?.length ?? 0) > 0 ||
    (p.images?.length ?? 0) > 0 ||
    (p.stickyNotes?.length ?? 0) > 0
  );
}

export function deduplicatePagesByNumber(pages: DiaryPageData[]): DiaryPageData[] {
  const byNum = new Map<number, DiaryPageData>();
  for (const raw of pages) {
    const p: DiaryPageData = {
      ...raw,
      handwritingStrokes: raw.handwritingStrokes ?? [],
      images: raw.images ?? [],
      stickyNotes: raw.stickyNotes ?? [],
    };
    const existing = byNum.get(p.pageNumber);
    if (!existing) {
      byNum.set(p.pageNumber, p);
      continue;
    }
    const existingHas = hasPageContent(existing);
    const candidateHas = hasPageContent(p);
    if (
      (!existingHas && candidateHas) ||
      (existingHas === candidateHas && new Date(p.updatedAt) > new Date(existing.updatedAt))
    ) {
      byNum.set(p.pageNumber, p);
    }
  }
  return Array.from(byNum.values()).sort((a, b) => a.pageNumber - b.pageNumber);
}

export function ensureEvenPages(
  pages: DiaryPageData[],
  meta: DiaryMetadata
): DiaryPageData[] {
  const sorted = deduplicatePagesByNumber(pages);
  if (sorted.length === 0) return sorted;
  if (sorted.length % 2 === 0) return sorted;
  const last = sorted[sorted.length - 1];
  const extra = createBlankPage(
    meta.id,
    last.pageNumber + 1,
    last.entryId,
    last.entryDate,
    meta.activeInkColor
  );
  return [...sorted, extra];
}

export async function loadLocalBookState(): Promise<{
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
}> {
  const metas = await idbGetAll<DiaryMetadata>(STORES.meta);
  const rawPages = await idbGetAll<DiaryPageData>(STORES.pages);
  const pages = deduplicatePagesByNumber(rawPages);
  // Prune any duplicate-pageNumber rows left in IndexedDB
  if (pages.length !== rawPages.length) {
    const keepIds = new Set(pages.map((p) => p.id));
    for (const rp of rawPages) {
      if (!keepIds.has(rp.id)) {
        await idbDelete(STORES.pages, rp.id);
      }
    }
  }
  const entries = await idbGetAll<DiaryEntry>(STORES.entries);
  const voiceNotes = await idbGetAll<VoiceNoteMeta>(STORES.voiceNotes);

  if (metas.length === 0 || pages.length === 0) {
    const starter = createStarterBook();
    await idbPut(STORES.meta, starter.meta);
    for (const e of starter.entries) await idbPut(STORES.entries, e);
    for (const p of starter.pages) await idbPut(STORES.pages, p);
    return { ...starter, voiceNotes: [] };
  }

  const normalizedMeta: DiaryMetadata = {
    ...metas[0],
    stoppedAtPage: metas[0].stoppedAtPage ?? metas[0].lastPageNumber ?? 1,
    scriptMode: metas[0].scriptMode ?? 'english',
  };

  // Guarantee even number of pages for two-page spreads
  if (pages.length % 2 !== 0) {
    const last = pages[pages.length - 1];
    const extra = createBlankPage(
      normalizedMeta.id,
      last.pageNumber + 1,
      last.entryId,
      last.entryDate,
      normalizedMeta.activeInkColor
    );
    await idbPut(STORES.pages, extra);
    pages.push(extra);
  }

  return { meta: normalizedMeta, entries, pages, voiceNotes };
}

export async function saveLocalMeta(meta: DiaryMetadata): Promise<void> {
  await idbPut(STORES.meta, meta);
}

export async function saveLocalPage(page: DiaryPageData): Promise<void> {
  await idbPut(STORES.pages, page);
}

export async function saveLocalEntry(entry: DiaryEntry): Promise<void> {
  await idbPut(STORES.entries, entry);
}

export async function saveLocalVoiceNote(meta: VoiceNoteMeta, blob: Blob): Promise<void> {
  await idbPut(STORES.voiceNotes, meta);
  await idbPut(STORES.voiceBlobs, blob, meta.id);
}

export async function getLocalVoiceBlob(id: string): Promise<Blob | undefined> {
  return idbGet<Blob>(STORES.voiceBlobs, id);
}

export async function deleteLocalVoiceNote(id: string): Promise<void> {
  await idbDelete(STORES.voiceNotes, id);
  await idbDelete(STORES.voiceBlobs, id);
}

export async function deleteLocalPage(id: string): Promise<void> {
  await idbDelete(STORES.pages, id);
}

async function idbClearStore(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearEntireLocalDiary(): Promise<void> {
  await Promise.all([
    idbClearStore(STORES.meta),
    idbClearStore(STORES.entries),
    idbClearStore(STORES.pages),
    idbClearStore(STORES.voiceNotes),
    idbClearStore(STORES.voiceBlobs),
  ]);
}

export async function burnPageInCloud(pageId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;
  await supabase.from('diary_pages').delete().eq('id', pageId);
}

export async function burnBookInCloud(diaryId: string, voiceNotes: VoiceNoteMeta[]): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;

  const paths = voiceNotes.map((v) => v.storagePath).filter((p): p is string => Boolean(p));
  if (paths.length > 0) {
    await supabase.storage.from('voice-notes').remove(paths);
  }
  await supabase.from('diary_pages').delete().eq('diary_id', diaryId);
  await supabase.from('diary_entries').delete().eq('diary_id', diaryId);
  await supabase.from('diaries').delete().eq('id', diaryId);
}

/**
 * Sync local book with Supabase cloud when authenticated.
 * Merges pages deterministically by pageNumber using most recent updatedAt.
 */
export async function syncWithSupabase(local: {
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
}): Promise<{
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
  synced: boolean;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ...local, synced: false };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return { ...local, synced: false };

  const userId = session.user.id;

  // 1. Fetch or create remote diary
  const { data: remoteDiaries, error: diaryErr } = await supabase
    .from('diaries')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1);

  if (diaryErr) throw diaryErr;

  let activeMeta = { ...local.meta };

  if (remoteDiaries && remoteDiaries.length > 0) {
    const rd = remoteDiaries[0];
    // Reconcile diary ID with remote primary diary so cross-device sync shares one book
    if (rd.id !== activeMeta.id) {
      activeMeta = {
        ...activeMeta,
        id: rd.id,
        title: rd.title ?? activeMeta.title,
        lastPageNumber:
          new Date(rd.updated_at) > new Date(activeMeta.updatedAt)
            ? rd.last_page_number
            : activeMeta.lastPageNumber,
        stoppedAtPage:
          new Date(rd.updated_at) > new Date(activeMeta.updatedAt)
            ? (rd.stopped_at_page ?? rd.last_page_number ?? 1)
            : (activeMeta.stoppedAtPage ?? 1),
        activeInkColor:
          new Date(rd.updated_at) > new Date(activeMeta.updatedAt)
            ? (rd.active_ink_color as InkColor)
            : activeMeta.activeInkColor,
        scriptMode:
          new Date(rd.updated_at) > new Date(activeMeta.updatedAt)
            ? ((rd.script_mode as ScriptMode) ?? 'english')
            : (activeMeta.scriptMode ?? 'english'),
        updatedAt:
          new Date(rd.updated_at) > new Date(activeMeta.updatedAt)
            ? rd.updated_at
            : activeMeta.updatedAt,
      };
    }
  } else {
    const { error: insertDiaryErr } = await supabase.from('diaries').upsert({
      id: activeMeta.id,
      user_id: userId,
      title: activeMeta.title,
      last_page_number: activeMeta.lastPageNumber,
      stopped_at_page: activeMeta.stoppedAtPage ?? 1,
      active_ink_color: activeMeta.activeInkColor,
      script_mode: activeMeta.scriptMode ?? 'english',
      updated_at: activeMeta.updatedAt,
    });
    if (insertDiaryErr) throw insertDiaryErr;
  }

  const diaryId = activeMeta.id;

  // Re-bind local entries & pages to the canonical diaryId
  const localEntries = local.entries.map((e) => ({ ...e, diaryId }));
  const localPages = local.pages.map((p) => ({ ...p, diaryId }));

  // 2. Fetch remote entries
  const { data: remoteEntriesRaw, error: entryErr } = await supabase
    .from('diary_entries')
    .select('*')
    .eq('diary_id', diaryId);
  if (entryErr) throw entryErr;

  const entryMap = new Map<string, DiaryEntry>();
  for (const e of localEntries) entryMap.set(e.id, e);
  for (const r of remoteEntriesRaw ?? []) {
    const mapped: DiaryEntry = {
      id: r.id,
      diaryId: r.diary_id,
      entryDate: r.entry_date,
      title: r.title ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
    const existing = entryMap.get(mapped.id);
    if (!existing || new Date(mapped.updatedAt) > new Date(existing.updatedAt)) {
      entryMap.set(mapped.id, mapped);
    }
  }
  const mergedEntries = Array.from(entryMap.values());

  // Upsert entries
  if (mergedEntries.length > 0) {
    const { error: upsertEntriesErr } = await supabase.from('diary_entries').upsert(
      mergedEntries.map((e) => ({
        id: e.id,
        diary_id: diaryId,
        user_id: userId,
        entry_date: e.entryDate,
        title: e.title,
        created_at: e.createdAt,
        updated_at: e.updatedAt,
      }))
    );
    if (upsertEntriesErr) throw upsertEntriesErr;
  }

  // 3. Fetch remote pages
  const { data: remotePagesRaw, error: pageErr } = await supabase
    .from('diary_pages')
    .select('*')
    .eq('diary_id', diaryId)
    .order('page_number', { ascending: true });
  if (pageErr) throw pageErr;

  const deletedPageSet = new Set(activeMeta.deletedPageIds ?? []);
  const deletedVoiceSet = new Set(activeMeta.deletedVoiceNoteIds ?? []);

  const pageByNumber = new Map<number, DiaryPageData>();
  for (const p of localPages) {
    if (!deletedPageSet.has(p.id)) {
      pageByNumber.set(p.pageNumber, p);
    }
  }

  for (const rp of remotePagesRaw ?? []) {
    if (deletedPageSet.has(rp.id)) continue;
    const mapped: DiaryPageData = {
      id: rp.id,
      diaryId: rp.diary_id,
      entryId: rp.entry_id,
      pageNumber: rp.page_number,
      entryDate: rp.entry_date,
      heading: rp.heading ?? '',
      contentJson: rp.content_json,
      handwritingStrokes: rp.handwriting_strokes ?? [],
      images: rp.page_images ?? [],
      stickyNotes: rp.sticky_notes ?? [],
      inkColor: (rp.ink_color as InkColor) ?? 'blue-black',
      bookmarked: Boolean(rp.bookmarked),
      paperSeed: rp.paper_seed ?? 17,
      writtenAt: rp.written_at ?? undefined,
      updatedAt: rp.updated_at,
    };

    const existing = pageByNumber.get(mapped.pageNumber);
    // Prefer whichever version has newer updatedAt, unless local is pristine starter and remote has real content
    const localEmpty =
      existing &&
      JSON.stringify(existing.contentJson).length < 180 &&
      existing.handwritingStrokes.length === 0;
    const remoteHasMore =
      JSON.stringify(mapped.contentJson).length > 180 || mapped.handwritingStrokes.length > 0;

    if (
      !existing ||
      new Date(mapped.updatedAt) > new Date(existing.updatedAt) ||
      (localEmpty && remoteHasMore)
    ) {
      pageByNumber.set(mapped.pageNumber, mapped);
    } else if (existing && existing.id !== mapped.id) {
      // Keep remote row UUID when local wins so upsert updates cleanly
      pageByNumber.set(mapped.pageNumber, { ...existing, id: mapped.id });
    }
  }

  const mergedPages = Array.from(pageByNumber.values()).sort(
    (a, b) => a.pageNumber - b.pageNumber
  );

  // Persist merged pages back to remote & local
  if (mergedPages.length > 0) {
    const { error: upsertErr } = await supabase.from('diary_pages').upsert(
      mergedPages.map((p) => ({
        id: p.id,
        diary_id: diaryId,
        entry_id: p.entryId,
        user_id: userId,
        page_number: p.pageNumber,
        entry_date: p.entryDate,
        heading: p.heading,
        content_json: p.contentJson,
        handwriting_strokes: p.handwritingStrokes,
        page_images: p.images ?? [],
        sticky_notes: p.stickyNotes ?? [],
        ink_color: p.inkColor,
        bookmarked: p.bookmarked,
        paper_seed: p.paperSeed,
        written_at: p.writtenAt ?? null,
        updated_at: p.updatedAt,
      })),
      { onConflict: 'diary_id,page_number' }
    );
    if (upsertErr) throw upsertErr;
  }

  const { error: diaryUpsertErr } = await supabase.from('diaries').upsert({
    id: diaryId,
    user_id: userId,
    title: activeMeta.title,
    last_page_number: activeMeta.lastPageNumber,
    stopped_at_page: activeMeta.stoppedAtPage ?? 1,
    active_ink_color: activeMeta.activeInkColor,
    script_mode: activeMeta.scriptMode ?? 'english',
    updated_at: activeMeta.updatedAt,
  });
  if (diaryUpsertErr) throw diaryUpsertErr;

  // Delete any orphaned trailing page numbers in Supabase after a page burn
  if (mergedPages.length > 0) {
    await supabase
      .from('diary_pages')
      .delete()
      .eq('diary_id', diaryId)
      .gt('page_number', mergedPages[mergedPages.length - 1].pageNumber);
  }

  // 4. Voice notes metadata sync + upload missing blobs
  const { data: remoteVoiceRaw } = await supabase
    .from('voice_notes')
    .select('*')
    .eq('diary_id', diaryId);

  const voiceMap = new Map<string, VoiceNoteMeta>();
  for (const v of local.voiceNotes) {
    if (!deletedVoiceSet.has(v.id)) voiceMap.set(v.id, { ...v, diaryId });
  }
  for (const rv of remoteVoiceRaw ?? []) {
    if (deletedVoiceSet.has(rv.id)) continue;
    voiceMap.set(rv.id, {
      id: rv.id,
      diaryId: rv.diary_id,
      pageId: rv.page_id,
      entryId: rv.entry_id,
      title: rv.title,
      durationSec: rv.duration_sec,
      mimeType: rv.mime_type,
      storagePath: rv.storage_path,
      createdAt: rv.created_at,
    });
  }

  for (const v of voiceMap.values()) {
    if (!v.storagePath) {
      const blob = await getLocalVoiceBlob(v.id);
      if (blob) {
        const path = `${userId}/${v.id}.webm`;
        const { error: upErr } = await supabase.storage
          .from('voice-notes')
          .upload(path, blob, { contentType: v.mimeType, upsert: true });
        if (!upErr) {
          v.storagePath = path;
          await supabase.from('voice_notes').upsert({
            id: v.id,
            diary_id: diaryId,
            page_id: v.pageId,
            entry_id: v.entryId,
            user_id: userId,
            title: v.title,
            duration_sec: v.durationSec,
            storage_path: path,
            mime_type: v.mimeType,
            created_at: v.createdAt,
          });
        }
      }
    }
  }

  const mergedVoiceNotes = Array.from(voiceMap.values());

  // Persist merged state locally, pruning any stale starter pages replaced by remote
  const validPageIds = new Set(mergedPages.map((p) => p.id));
  const currentLocalPages = await idbGetAll<DiaryPageData>(STORES.pages);
  for (const oldPage of currentLocalPages) {
    if (!validPageIds.has(oldPage.id)) {
      await idbDelete(STORES.pages, oldPage.id);
    }
  }
  await saveLocalMeta(activeMeta);
  for (const e of mergedEntries) await saveLocalEntry(e);
  for (const p of mergedPages) await saveLocalPage(p);
  for (const v of mergedVoiceNotes) await idbPut(STORES.voiceNotes, v);

  return {
    meta: activeMeta,
    entries: mergedEntries,
    pages: mergedPages,
    voiceNotes: mergedVoiceNotes,
    synced: true,
  };
}

export async function deleteVoiceNoteInCloud(note: VoiceNoteMeta): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return;
  if (note.storagePath) {
    await supabase.storage.from('voice-notes').remove([note.storagePath]);
  }
  await supabase.from('voice_notes').delete().eq('id', note.id);
}

export async function persistMergedBookLocally(data: {
  meta: DiaryMetadata;
  entries: DiaryEntry[];
  pages: DiaryPageData[];
  voiceNotes: VoiceNoteMeta[];
}): Promise<void> {
  const validPageIds = new Set(data.pages.map((p) => p.id));
  const currentLocalPages = await idbGetAll<DiaryPageData>(STORES.pages);
  for (const oldPage of currentLocalPages) {
    if (!validPageIds.has(oldPage.id)) {
      await idbDelete(STORES.pages, oldPage.id);
    }
  }
  const validEntryIds = new Set(data.entries.map((e) => e.id));
  const currentLocalEntries = await idbGetAll<DiaryEntry>(STORES.entries);
  for (const oldEntry of currentLocalEntries) {
    if (!validEntryIds.has(oldEntry.id)) {
      await idbDelete(STORES.entries, oldEntry.id);
    }
  }
  const validVoiceIds = new Set(data.voiceNotes.map((v) => v.id));
  const currentLocalVoices = await idbGetAll<VoiceNoteMeta>(STORES.voiceNotes);
  for (const oldVoice of currentLocalVoices) {
    if (!validVoiceIds.has(oldVoice.id)) {
      await idbDelete(STORES.voiceNotes, oldVoice.id);
      await idbDelete(STORES.voiceBlobs, oldVoice.id);
    }
  }
  const existingMetas = await idbGetAll<DiaryMetadata>(STORES.meta);
  for (const oldMeta of existingMetas) {
    if (oldMeta.id !== data.meta.id) {
      await idbDelete(STORES.meta, oldMeta.id);
    }
  }
  await saveLocalMeta(data.meta);
  for (const e of data.entries) await saveLocalEntry(e);
  for (const p of data.pages) await saveLocalPage(p);
  for (const v of data.voiceNotes) await idbPut(STORES.voiceNotes, v);
}

export async function fetchVoiceNoteBlob(note: VoiceNoteMeta): Promise<Blob | null> {
  const local = await getLocalVoiceBlob(note.id);
  if (local) return local;

  if (note.driveFileId) {
    const driveBlob = await downloadVoiceFromGoogleDrive(note.driveFileId);
    if (driveBlob) {
      await idbPut(STORES.voiceBlobs, driveBlob, note.id);
      return driveBlob;
    }
  }

  if (note.storagePath) {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.storage.from('voice-notes').download(note.storagePath);
      if (data) {
        await idbPut(STORES.voiceBlobs, data, note.id);
        return data;
      }
    }
  }
  return null;
}
