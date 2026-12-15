import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import type { BurnTarget } from './components/BurnOverlay';
import { ClosedDiaryCover } from './components/ClosedDiaryCover';
import { DiaryLockModal } from './components/DiaryLockModal';
import type { PhysicalBookHandle } from './components/PhysicalBook';
import { useVoiceDictation } from './hooks/useVoiceDictation';

const BurnConfirmModal = lazy(() =>
  import('./components/BurnConfirmModal').then((m) => ({ default: m.BurnConfirmModal }))
);
const CloudSyncModal = lazy(() =>
  import('./components/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);
const DeskTray = lazy(() =>
  import('./components/DeskTray').then((m) => ({ default: m.DeskTray }))
);
const PhysicalBook = lazy(() =>
  import('./components/PhysicalBook').then((m) => ({ default: m.PhysicalBook }))
);
const SearchDrawer = lazy(() =>
  import('./components/SearchDrawer').then((m) => ({ default: m.SearchDrawer }))
);
import { formatDiaryDate, generateUuid, getTodayIsoDate } from './lib/dateUtils';
import { PORTRAIT_BOOK_METRICS } from './lib/ink';
import {
  isDocEmpty,
  prependBlocksToDoc,
  type SplitResult,
} from './lib/pagination';
import {
  burnBookInGoogleDrive,
  deleteDriveFile,
  deleteReadablePageFromDrive,
  getStoredGoogleSession,
  getValidGoogleSession,
  isServerOAuthConfigured,
  restoreServerGoogleSession,
  startServerGoogleLogin,
  syncWithGoogleDrive,
  type DriveBookPayload,
} from './lib/googleDrive';
import {
  burnBookInCloud,
  burnPageInCloud,
  clearEntireLocalDiary,
  createBlankPage,
  createEmptyDoc,
  deleteLocalPage,
  deleteLocalVoiceNote,
  deleteVoiceNoteInCloud,
  ensureEvenPages,
  fetchVoiceNoteBlob,
  isSafeImageDataUrl,
  loadLocalBookState,
  persistMergedBookLocally,
  saveLocalEntry,
  saveLocalMeta,
  saveLocalPage,
  syncWithSupabase,
} from './lib/storage';
import { getSupabaseClient } from './lib/supabase';
import type {
  DiaryEntry,
  DiaryMetadata,
  DiaryPageData,
  HandwritingStroke,
  InkColor,
  PageImageItem,
  PageStickyNote,
  ScriptMode,
  SyncStatus,
  VoiceNoteMeta,
  WritingMode,
} from './types/diary';

const PENDING_SYNC_KEY = 'vellum_pending_cloud_sync';
const PENDING_FORCE_OVERWRITE_KEY = 'vellum_pending_force_overwrite';

function readStorageFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeStorageFlag(key: string, value: boolean): void {
  try {
    if (value) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota/access errors
  }
}

function readPendingCloudSync(): boolean {
  return readStorageFlag(PENDING_SYNC_KEY);
}

function writePendingCloudSync(pending: boolean): void {
  writeStorageFlag(PENDING_SYNC_KEY, pending);
}

function readPendingForceOverwrite(): boolean {
  return readStorageFlag(PENDING_FORCE_OVERWRITE_KEY);
}

function writePendingForceOverwrite(pending: boolean): void {
  writeStorageFlag(PENDING_FORCE_OVERWRITE_KEY, pending);
}

function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /failed to fetch|network|timeout|abort|offline|load failed|HTTP 50\d/i.test(msg);
}

function computeResponsiveLayout(stableHeight?: number): {
  isPortrait: boolean;
  closedScale: number;
  openScale: number;
} {
  const vw = window.innerWidth;
  const vh = stableHeight ?? window.innerHeight;
  const isPortrait = vw < 780;

  const closedScale = Math.max(
    0.46,
    Math.min(1.08, Math.min((vw - 24) / 576, (vh - 90) / 768))
  );

  const openScale = isPortrait
    ? Math.max(
        0.52,
        Math.min(
          1.12,
          Math.min(
            (vw - 8) / PORTRAIT_BOOK_METRICS.boardWidth,
            (vh - 154) / PORTRAIT_BOOK_METRICS.boardHeight
          )
        )
      )
    : Math.max(0.35, Math.min(1.12, Math.min((vw - 40) / 1116, (vh - 146) / 748)));

  return {
    isPortrait,
    closedScale: Number(closedScale.toFixed(3)),
    openScale: Number(openScale.toFixed(3)),
  };
}

export function App() {
  const [loaded, setLoaded] = useState(false);
  const [isBookOpen, setIsBookOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [unlockTrigger, setUnlockTrigger] = useState(0);
  const [meta, setMeta] = useState<DiaryMetadata | null>(null);
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [pages, setPages] = useState<DiaryPageData[]>([]);
  const [voiceNotes, setVoiceNotes] = useState<VoiceNoteMeta[]>([]);

  const [currentSpreadIndex, setCurrentSpreadIndex] = useState(0);
  const [activePageNumber, setActivePageNumber] = useState(1);
  const [writingMode, setWritingMode] = useState<WritingMode>('type');
  const [nibSize, setNibSize] = useState(3.2);
  const [isDippingInk, setIsDippingInk] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local-only');
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [googleEmail, setGoogleEmail] = useState<string | null>(
    () => getStoredGoogleSession()?.email ?? null
  );
  const [layout, setLayout] = useState(computeResponsiveLayout);

  const [searchOpen, setSearchOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [burnModalOpen, setBurnModalOpen] = useState(false);
  const [pendingBurn, setPendingBurn] = useState<{
    target: BurnTarget;
    pageNumber?: number;
  } | null>(null);

  // Legacy voice note playback state
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);

  const bookRef = useRef<PhysicalBookHandle | null>(null);
  const pagesRef = useRef<DiaryPageData[]>([]);
  const metaRef = useRef<DiaryMetadata | null>(null);
  const entriesRef = useRef<DiaryEntry[]>([]);
  const voiceNotesRef = useRef<VoiceNoteMeta[]>([]);
  const activePageRef = useRef<number>(activePageNumber);

  useEffect(() => {
    pagesRef.current = pages;
    metaRef.current = meta;
    entriesRef.current = entries;
    voiceNotesRef.current = voiceNotes;
    activePageRef.current = activePageNumber;
  }, [pages, meta, entries, voiceNotes, activePageNumber]);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const syncDebounceRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const syncQueuedRef = useRef(false);
  const localVersionRef = useRef(0);
  const dirtySyncRef = useRef(readPendingCloudSync());
  const flushSyncRef = useRef<() => void>(() => {});
  const viewportTrackerRef = useRef({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    maxPortraitHeight: typeof window !== 'undefined' ? window.innerHeight : 768,
  });

  // Responsive viewport scaling while ignoring mobile virtual-keyboard height shrinks
  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const tracker = viewportTrackerRef.current;
      const widthChanged = Math.abs(vw - tracker.width) > 4;
      if (widthChanged) {
        tracker.width = vw;
        tracker.maxPortraitHeight = vh;
      } else if (vh > tracker.maxPortraitHeight) {
        tracker.maxPortraitHeight = vh;
      }
      const effectiveVh = vw < 780 ? tracker.maxPortraitHeight : vh;
      setLayout(computeResponsiveLayout(effectiveVh));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const applySyncedSnapshotToUi = useCallback(
    (
      snapshot: {
        meta: DiaryMetadata;
        entries: DiaryEntry[];
        pages: DiaryPageData[];
        voiceNotes: VoiceNoteMeta[];
      },
      navigateToSavedPage: boolean
    ) => {
      const paddedPages = ensureEvenPages(snapshot.pages, snapshot.meta);
      metaRef.current = snapshot.meta;
      entriesRef.current = snapshot.entries;
      pagesRef.current = paddedPages;
      voiceNotesRef.current = snapshot.voiceNotes;

      setMeta(snapshot.meta);
      setEntries(snapshot.entries);
      setPages(paddedPages);
      setVoiceNotes(snapshot.voiceNotes);

      const isPortraitNow = window.innerWidth < 780;
      const targetPage = Math.max(
        1,
        Math.min(
          snapshot.meta.stoppedAtPage ?? snapshot.meta.lastPageNumber ?? 1,
          paddedPages.length
        )
      );

      if (navigateToSavedPage) {
        const nextSpread = isPortraitNow
          ? targetPage - 1
          : targetPage % 2 === 1
            ? targetPage - 1
            : targetPage - 2;
        setCurrentSpreadIndex(Math.max(0, nextSpread));
        setActivePageNumber(targetPage);
      } else {
        setActivePageNumber((prev) => Math.max(1, Math.min(prev, paddedPages.length)));
      }

      window.setTimeout(() => {
        for (const p of paddedPages) {
          bookRef.current?.syncPageEditor(p.pageNumber, p.contentJson);
        }
        if (navigateToSavedPage) {
          bookRef.current?.goToPage(targetPage, false);
        }
      }, 60);
    },
    []
  );

  const runCloudSync = useCallback(
    async (forceDriveOverwrite = false, throwOnError = false) => {
      if (!metaRef.current) return;

      // Prevent overlapping sync runs from creating duplicate Drive folders/files
      if (syncInFlightRef.current) {
        if (!throwOnError) {
          syncQueuedRef.current = true;
          return;
        }
        await syncInFlightRef.current.catch(() => {});
      }

      const execute = async () => {
        do {
          syncQueuedRef.current = false;
          const syncStartVersion = localVersionRef.current;
          dirtySyncRef.current = false;
          const prevPageCount = pagesRef.current.length;
          const driveSession = await getValidGoogleSession();
          const supabase = getSupabaseClient();
          const supaSession = supabase ? (await supabase.auth.getSession()).data.session : null;

          if (!driveSession && !supaSession) {
            setSyncStatus('local-only');
            return;
          }

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            dirtySyncRef.current = true;
            writePendingCloudSync(true);
            setSyncStatus('offline');
            setSyncError('Offline — changes are saved locally and will sync automatically when online.');
            return;
          }

          setSyncStatus('syncing');
          setSyncError(null);
          try {
            let currentSnapshot = {
              meta: metaRef.current!,
              entries: entriesRef.current,
              pages: pagesRef.current,
              voiceNotes: voiceNotesRef.current,
            };
            let anySynced = false;

            if (driveSession) {
              const shouldForceOverwrite = forceDriveOverwrite || readPendingForceOverwrite();
              const driveMerged = await syncWithGoogleDrive(currentSnapshot, shouldForceOverwrite);
              const normalizedDrive = {
                meta: driveMerged.meta,
                entries: driveMerged.entries,
                pages: ensureEvenPages(driveMerged.pages, driveMerged.meta),
                voiceNotes: driveMerged.voiceNotes,
              };
              // Only persist/overwrite local state if no newer local edits occurred mid-flight
              if (localVersionRef.current === syncStartVersion) {
                await persistMergedBookLocally(normalizedDrive);
              }
              currentSnapshot = normalizedDrive;
              setGoogleEmail(driveMerged.email);
              setDriveFolderId(driveMerged.folderId);
              anySynced = true;
            }

            if (supaSession) {
              const supaMerged = await syncWithSupabase(currentSnapshot);
              if (supaMerged.synced) {
                currentSnapshot = {
                  meta: supaMerged.meta,
                  entries: supaMerged.entries,
                  pages: ensureEvenPages(supaMerged.pages, supaMerged.meta),
                  voiceNotes: supaMerged.voiceNotes,
                };
                anySynced = true;
              }
            }

            if (anySynced) {
              if (localVersionRef.current !== syncStartVersion) {
                // User typed/edited while sync was in flight: preserve Drive IDs on latest pages and re-sync
                const syncedPageById = new Map(currentSnapshot.pages.map((p) => [p.id, p]));
                const patchedPages = pagesRef.current.map((lp) => {
                  const sp = syncedPageById.get(lp.id);
                  if (!sp) return lp;
                  const spImgById = new Map((sp.images ?? []).map((i) => [i.id, i]));
                  return {
                    ...lp,
                    readableDriveFileId: lp.readableDriveFileId ?? sp.readableDriveFileId,
                    images: (lp.images ?? []).map((img) => ({
                      ...img,
                      driveFileId: img.driveFileId ?? spImgById.get(img.id)?.driveFileId,
                    })),
                  };
                });
                pagesRef.current = patchedPages;
                setPages(patchedPages);
                dirtySyncRef.current = true;
                writePendingCloudSync(true);
                syncQueuedRef.current = true;
              } else {
                retryAttemptRef.current = 0;
                if (retryTimerRef.current) {
                  window.clearTimeout(retryTimerRef.current);
                  retryTimerRef.current = null;
                }
                writePendingCloudSync(false);
                writePendingForceOverwrite(false);
                applySyncedSnapshotToUi(
                  currentSnapshot,
                  currentSnapshot.pages.length !== prevPageCount ||
                    activePageRef.current > currentSnapshot.pages.length
                );
                setSyncStatus('synced');
              }
            } else {
              writePendingCloudSync(false);
              setSyncStatus('local-only');
            }
          } catch (err: any) {
            // Preserve pending sync flag so all unsynced pages upload together once recovered
            dirtySyncRef.current = true;
            writePendingCloudSync(true);
            const offlineNow = isNetworkError(err);
            const msg = offlineNow
              ? 'Network issue — pages saved locally and will sync together when connection returns.'
              : (err?.message ?? 'Sync failed.');
            setSyncError(msg);
            setSyncStatus(offlineNow ? 'offline' : 'error');

            if (navigator.onLine && retryTimerRef.current === null) {
              const delays = [5000, 15000, 30000, 60000];
              const delay = delays[Math.min(retryAttemptRef.current, delays.length - 1)];
              retryAttemptRef.current += 1;
              retryTimerRef.current = window.setTimeout(() => {
                retryTimerRef.current = null;
                flushSyncRef.current();
              }, delay);
            }
            if (throwOnError) throw err;
            break;
          }
          forceDriveOverwrite = false;
        } while (syncQueuedRef.current);
      };

      const promise = execute().finally(() => {
        syncInFlightRef.current = null;
      });
      syncInFlightRef.current = promise;
      await promise;
    },
    [applySyncedSnapshotToUi]
  );

  const scheduleCloudSync = useCallback(() => {
    if (syncDebounceRef.current) {
      window.clearTimeout(syncDebounceRef.current);
    }
    syncDebounceRef.current = window.setTimeout(() => {
      syncDebounceRef.current = null;
      void runCloudSync();
    }, 1800);
  }, [runCloudSync]);

  const flushCloudSyncNow = useCallback(() => {
    if (syncDebounceRef.current) {
      window.clearTimeout(syncDebounceRef.current);
      syncDebounceRef.current = null;
    }
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    void runCloudSync(false, false);
  }, [runCloudSync]);

  useEffect(() => {
    flushSyncRef.current = flushCloudSyncNow;
  }, [flushCloudSyncNow]);

  // Flush pending local edits when switching tabs/apps or when network reconnects
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && dirtySyncRef.current) {
        flushCloudSyncNow();
      } else if (document.visibilityState === 'visible' && dirtySyncRef.current && navigator.onLine) {
        retryAttemptRef.current = 0;
        flushCloudSyncNow();
      }
    };
    const onPageHide = () => {
      if (dirtySyncRef.current) {
        flushCloudSyncNow();
      }
    };
    const onOnline = () => {
      retryAttemptRef.current = 0;
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (dirtySyncRef.current || readPendingCloudSync()) {
        flushCloudSyncNow();
      }
    };
    const onOffline = () => {
      if (dirtySyncRef.current || readPendingCloudSync()) {
        setSyncStatus('offline');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushCloudSyncNow]);

  // Initial load from IndexedDB + optional Supabase / Google Drive restore
  useEffect(() => {
    let active = true;
    loadLocalBookState().then(async (initial) => {
      if (!active) return;
      metaRef.current = initial.meta;
      entriesRef.current = initial.entries;
      pagesRef.current = initial.pages;
      voiceNotesRef.current = initial.voiceNotes;

      setMeta(initial.meta);
      setEntries(initial.entries);
      setPages(initial.pages);
      setVoiceNotes(initial.voiceNotes);

      const savedPage = Math.max(
        1,
        Math.min(initial.meta.stoppedAtPage ?? initial.meta.lastPageNumber, initial.pages.length)
      );
      const isPortraitNow = window.innerWidth < 780;
      const spreadIdx = isPortraitNow
        ? savedPage - 1
        : savedPage % 2 === 1
          ? savedPage - 1
          : savedPage - 2;
      setCurrentSpreadIndex(Math.max(0, spreadIdx));
      setActivePageNumber(savedPage);
      setLoaded(true);

      // Check URL callback status after /api/auth/callback redirect
      const params = new URLSearchParams(window.location.search);
      const authStatus = params.get('drive_auth');
      const authReason = params.get('reason');
      if (authStatus) {
        window.history.replaceState({}, '', window.location.pathname);
        if (authStatus === 'error' && active) {
          setSyncError(
            authReason
              ? `Google sign-in failed (${authReason}).`
              : 'Google sign-in failed.'
          );
          setSyncStatus('error');
        }
      }

      // Restore server-backed Google session (auto-refreshes encrypted HttpOnly cookie)
      const serverState = await restoreServerGoogleSession();
      const driveSession = serverState.session ?? getStoredGoogleSession();
      const supabase = getSupabaseClient();
      const supaSession = supabase ? (await supabase.auth.getSession()).data.session : null;

      if ((driveSession || supaSession) && active) {
        setSyncStatus('syncing');
        try {
          let currentSnapshot = {
            meta: initial.meta,
            entries: initial.entries,
            pages: initial.pages,
            voiceNotes: initial.voiceNotes,
          };
          let didSync = false;

          if (driveSession) {
            const driveMerged = await syncWithGoogleDrive(currentSnapshot);
            const normalizedDrive = {
              meta: driveMerged.meta,
              entries: driveMerged.entries,
              pages: ensureEvenPages(driveMerged.pages, driveMerged.meta),
              voiceNotes: driveMerged.voiceNotes,
            };
            await persistMergedBookLocally(normalizedDrive);
            currentSnapshot = normalizedDrive;
            if (active) {
              setGoogleEmail(driveMerged.email);
              setDriveFolderId(driveMerged.folderId);
            }
            didSync = true;
          }

          if (supaSession) {
            const supaMerged = await syncWithSupabase(currentSnapshot);
            if (supaMerged.synced) {
              currentSnapshot = {
                meta: supaMerged.meta,
                entries: supaMerged.entries,
                pages: ensureEvenPages(supaMerged.pages, supaMerged.meta),
                voiceNotes: supaMerged.voiceNotes,
              };
              didSync = true;
            }
          }

          if (active && didSync) {
            writePendingCloudSync(false);
            dirtySyncRef.current = false;
            applySyncedSnapshotToUi(currentSnapshot, true);
            setSyncStatus('synced');
          }
        } catch (err: any) {
          if (active) {
            dirtySyncRef.current = true;
            writePendingCloudSync(true);
            const offlineNow = isNetworkError(err);
            setSyncError(
              offlineNow
                ? 'Network issue — pages saved locally and will sync together when connection returns.'
                : (err?.message ?? null)
            );
            setSyncStatus(offlineNow ? 'offline' : 'error');
          }
        }
      }
    });

    return () => {
      active = false;
    };
  }, [applySyncedSnapshotToUi]);

  const updateLocalPages = useCallback(
    (updater: (prev: DiaryPageData[]) => DiaryPageData[]) => {
      const next = updater(pagesRef.current);
      pagesRef.current = next;
      localVersionRef.current += 1;
      dirtySyncRef.current = true;
      writePendingCloudSync(true);
      setPages(next);
    },
    []
  );

  const updateMeta = useCallback(
    (updater: (prev: DiaryMetadata) => DiaryMetadata, schedule = true) => {
      const prev = metaRef.current;
      if (!prev) return;
      const next = { ...updater(prev), updatedAt: new Date().toISOString() };
      metaRef.current = next;
      localVersionRef.current += 1;
      dirtySyncRef.current = true;
      writePendingCloudSync(true);
      void saveLocalMeta(next).catch(console.error);
      setMeta(next);
      if (schedule) {
        scheduleCloudSync();
      }
    },
    [scheduleCloudSync]
  );

  const handleSpreadChange = useCallback(
    (pageOrLeftIndex: number) => {
      const hadDirtyEdits = dirtySyncRef.current;
      setCurrentSpreadIndex(pageOrLeftIndex);
      const newPageNum = pageOrLeftIndex + 1;
      setActivePageNumber((prev) =>
        layout.isPortrait
          ? newPageNum
          : prev === newPageNum || prev === newPageNum + 1
            ? prev
            : newPageNum
      );
      updateMeta((m) => ({ ...m, lastPageNumber: newPageNum }), false);
      if (hadDirtyEdits) {
        // Turning from Page 2 to Page 3 immediately flushes Page 2 edits to Drive
        flushCloudSyncNow();
      } else {
        scheduleCloudSync();
      }
    },
    [flushCloudSyncNow, layout.isPortrait, scheduleCloudSync, updateMeta]
  );

  const handleFocusPage = useCallback(
    (pageNumber: number) => {
      const prevPage = activePageRef.current;
      activePageRef.current = pageNumber;
      setActivePageNumber(pageNumber);
      updateMeta((m) => ({ ...m, lastPageNumber: pageNumber }), false);
      if (prevPage !== pageNumber && dirtySyncRef.current) {
        flushCloudSyncNow();
      } else {
        scheduleCloudSync();
      }
    },
    [flushCloudSyncNow, scheduleCloudSync, updateMeta]
  );

  const handleChangeContent = useCallback(
    (pageNumber: number, contentJson: JSONContent) => {
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== pageNumber) return p;
          const updated = { ...p, contentJson, writtenAt: now, updatedAt: now };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      updateMeta(
        (m) => (m.stoppedAtPage === pageNumber ? m : { ...m, stoppedAtPage: pageNumber }),
        false
      );
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages, updateMeta]
  );

  const handleOverflow = useCallback(
    (pageNumber: number, split: SplitResult) => {
      const current = [...pagesRef.current];
      const idx = current.findIndex((p) => p.pageNumber === pageNumber);
      if (idx === -1 || !metaRef.current) return;

      const now = new Date().toISOString();
      const sourcePage = current[idx];
      const updatedSource: DiaryPageData = {
        ...sourcePage,
        contentJson: split.fittingDoc,
        updatedAt: now,
      };
      current[idx] = updatedSource;
      saveLocalPage(updatedSource);

      // Ensure a next page exists (create an even two-page spread if overflowing off the end)
      if (idx + 1 >= current.length) {
        const nextLeft = createBlankPage(
          metaRef.current.id,
          sourcePage.pageNumber + 1,
          sourcePage.entryId,
          sourcePage.entryDate,
          metaRef.current.activeInkColor
        );
        const nextRight = createBlankPage(
          metaRef.current.id,
          sourcePage.pageNumber + 2,
          sourcePage.entryId,
          sourcePage.entryDate,
          metaRef.current.activeInkColor
        );
        current.push(nextLeft, nextRight);
        saveLocalPage(nextRight);
      }

      const targetNext = current[idx + 1];
      const nextContent = prependBlocksToDoc(targetNext.contentJson, split.overflowBlocks);
      const updatedNext: DiaryPageData = {
        ...targetNext,
        entryId: targetNext.entryId ?? sourcePage.entryId,
        entryDate: targetNext.entryDate || sourcePage.entryDate,
        contentJson: nextContent,
        updatedAt: now,
      };
      current[idx + 1] = updatedNext;
      saveLocalPage(updatedNext);

      pagesRef.current = current;
      localVersionRef.current += 1;
      dirtySyncRef.current = true;
      writePendingCloudSync(true);
      setPages(current);
      scheduleCloudSync();

      // Sync TipTap editor on the target next page & move cursor if user was typing at the end
      window.setTimeout(() => {
        bookRef.current?.syncPageEditor(updatedNext.pageNumber, nextContent);
        if (split.movedCursorToOverflow) {
          setActivePageNumber(updatedNext.pageNumber);
          bookRef.current?.focusPage(
            updatedNext.pageNumber,
            split.overflowBlockIndex,
            split.overflowInlineOffset
          );
        }
      }, 20);
    },
    [scheduleCloudSync]
  );

  const handleBackspaceAtStart = useCallback((pageNumber: number) => {
    if (pageNumber <= 1) return;
    const targetPage = pageNumber - 1;
    setActivePageNumber(targetPage);
    bookRef.current?.focusPageEnd(targetPage);
  }, []);

  const handleChangeStrokes = useCallback(
    (pageNumber: number, handwritingStrokes: HandwritingStroke[]) => {
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== pageNumber) return p;
          const updated = { ...p, handwritingStrokes, writtenAt: now, updatedAt: now };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      updateMeta(
        (m) => (m.stoppedAtPage === pageNumber ? m : { ...m, stoppedAtPage: pageNumber }),
        false
      );
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages, updateMeta]
  );

  const handleChangeImages = useCallback(
    (pageNumber: number, images: PageImageItem[]) => {
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== pageNumber) return p;
          const updated = { ...p, images, updatedAt: now };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages]
  );

  const handleChangeStickyNotes = useCallback(
    (pageNumber: number, stickyNotes: PageStickyNote[]) => {
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== pageNumber) return p;
          const updated = { ...p, stickyNotes, writtenAt: now, updatedAt: now };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages]
  );

  const handleUploadImage = useCallback(
    (dataUrl: string) => {
      const targetPageNum = activePageRef.current;
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== targetPageNum) return p;
          const existing = p.images ?? [];
          const offset = (existing.length % 4) * 26;
          const nextImg: PageImageItem = {
            id: generateUuid(),
            dataUrl,
            caption: '',
            x: 214 - offset,
            y: 34 + offset,
            width: 158,
            rotation: existing.length % 2 === 0 ? -2.2 : 2.1,
            createdAt: now,
          };
          const updated = {
            ...p,
            images: [...existing, nextImg],
            writtenAt: now,
            updatedAt: now,
          };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      updateMeta((m) => ({ ...m, stoppedAtPage: targetPageNum }), false);
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages, updateMeta]
  );

  const handleAddStickyNote = useCallback(() => {
    const targetPageNum = activePageRef.current;
    const now = new Date().toISOString();
    updateLocalPages((prev) =>
      prev.map((p) => {
        if (p.pageNumber !== targetPageNum) return p;
        const existing = p.stickyNotes ?? [];
        const offset = (existing.length % 4) * 24;
        const tints: PageStickyNote['tint'][] = ['parchment', 'sage', 'blush'];
        const nextSticky: PageStickyNote = {
          id: generateUuid(),
          text: '',
          tint: tints[existing.length % tints.length],
          x: 210 - offset,
          y: 260 - offset,
          rotation: existing.length % 2 === 0 ? 1.8 : -2.0,
          updatedAt: now,
        };
        const updated = { ...p, stickyNotes: [...existing, nextSticky], updatedAt: now };
        void saveLocalPage(updated).catch(console.error);
        return updated;
      })
    );
    updateMeta((m) => ({ ...m, stoppedAtPage: targetPageNum }), false);
    scheduleCloudSync();
  }, [scheduleCloudSync, updateLocalPages, updateMeta]);

  const handleSetStoppedRibbon = useCallback(
    (pageNumber: number) => {
      updateMeta((m) => ({ ...m, stoppedAtPage: pageNumber }));
    },
    [updateMeta]
  );

  const handleToggleScriptMode = useCallback(() => {
    updateMeta((m) => ({
      ...m,
      scriptMode: (m.scriptMode ?? 'english') === 'english' ? 'telugu' : 'english',
    }));
  }, [updateMeta]);

  const handleRequestBurnPage = useCallback(() => {
    const targetSide: BurnTarget = activePageNumber % 2 === 1 ? 'left-page' : 'right-page';
    setPendingBurn({ target: targetSide, pageNumber: activePageNumber });
  }, [activePageNumber]);

  const handleRequestBurnBook = useCallback(() => {
    setPendingBurn({ target: 'book' });
  }, []);

  const handleBurnComplete = useCallback(async () => {
    const burn = pendingBurn;
    setPendingBurn(null);
    if (!burn || !metaRef.current) return;

    const currentMeta = metaRef.current;

    if (burn.target === 'book') {
      // Permanently forget & wipe entire diary locally and in cloud
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      setPlayingNoteId(null);
      if (syncDebounceRef.current) {
        window.clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = null;
      }
      let driveBurnOk = true;
      await burnBookInCloud(currentMeta.id, voiceNotesRef.current).catch(() => {});
      await burnBookInGoogleDrive(pagesRef.current, voiceNotesRef.current).catch(() => {
        driveBurnOk = false;
      });
      await clearEntireLocalDiary();

      const today = getTodayIsoDate();
      const now = new Date().toISOString();
      const freshDiaryId = generateUuid();
      const freshEntryId = generateUuid();

      const freshMeta: DiaryMetadata = {
        id: freshDiaryId,
        title: 'Personal Journal',
        lastPageNumber: 1,
        stoppedAtPage: 1,
        activeInkColor: currentMeta.activeInkColor,
        scriptMode: currentMeta.scriptMode ?? 'english',
        showQuill: currentMeta.showQuill,
        updatedAt: now,
      };
      const freshEntry: DiaryEntry = {
        id: freshEntryId,
        diaryId: freshDiaryId,
        entryDate: today,
        title: formatDiaryDate(today),
        createdAt: now,
        updatedAt: now,
      };
      const freshPages: DiaryPageData[] = [
        createBlankPage(
          freshDiaryId,
          1,
          freshEntryId,
          today,
          currentMeta.activeInkColor,
          formatDiaryDate(today)
        ),
        createBlankPage(freshDiaryId, 2, freshEntryId, today, currentMeta.activeInkColor),
        createBlankPage(freshDiaryId, 3, null, today, currentMeta.activeInkColor),
        createBlankPage(freshDiaryId, 4, null, today, currentMeta.activeInkColor),
      ];

      await saveLocalMeta(freshMeta);
      await saveLocalEntry(freshEntry);
      for (const p of freshPages) await saveLocalPage(p);

      metaRef.current = freshMeta;
      entriesRef.current = [freshEntry];
      pagesRef.current = freshPages;
      voiceNotesRef.current = [];
      localVersionRef.current += 1;

      setMeta(freshMeta);
      setEntries([freshEntry]);
      setPages(freshPages);
      setVoiceNotes([]);
      setCurrentSpreadIndex(0);
      setActivePageNumber(1);
      if (driveBurnOk) {
        dirtySyncRef.current = false;
        writePendingCloudSync(false);
        writePendingForceOverwrite(false);
      } else {
        dirtySyncRef.current = true;
        writePendingCloudSync(true);
        writePendingForceOverwrite(true);
      }
      window.setTimeout(() => {
        bookRef.current?.goToPage(1, false);
        bookRef.current?.syncPageEditor(1, createEmptyDoc());
      }, 40);
      return;
    }

    // Burn a single page and permanently forget its text/media (locally + Google Drive + Supabase)
    const targetNum = burn.pageNumber ?? activePageNumber;
    const currentPages = [...pagesRef.current];
    const targetIdx = currentPages.findIndex((p) => p.pageNumber === targetNum);
    if (targetIdx === -1) return;

    const doomedPage = currentPages[targetIdx];
    await deleteReadablePageFromDrive(
      doomedPage.pageNumber,
      doomedPage.entryDate,
      doomedPage.readableDriveFileId
    ).catch(() => {});
    for (const img of doomedPage.images ?? []) {
      if (img.driveFileId) {
        await deleteDriveFile(img.driveFileId).catch(() => {});
      }
    }
    const attachedVoice = voiceNotesRef.current.filter((v) => v.pageId === doomedPage.id);
    for (const vn of attachedVoice) {
      if (vn.driveFileId) {
        await deleteDriveFile(vn.driveFileId).catch(() => {});
      }
      await deleteLocalVoiceNote(vn.id);
    }
    if (attachedVoice.length > 0) {
      const remainingVoices = voiceNotesRef.current.filter((v) => v.pageId !== doomedPage.id);
      voiceNotesRef.current = remainingVoices;
      setVoiceNotes(remainingVoices);
    }

    await deleteLocalPage(doomedPage.id);
    await burnPageInCloud(doomedPage.id).catch(() => {});

    const now = new Date().toISOString();
    let nextPages: DiaryPageData[];
    if (currentPages.length <= 2) {
      // Keep the two-page book open with a fresh blank sheet replacing the burned page
      const replacement = createBlankPage(
        currentMeta.id,
        targetNum,
        doomedPage.entryId,
        doomedPage.entryDate,
        currentMeta.activeInkColor,
        targetNum === 1 ? formatDiaryDate(getTodayIsoDate()) : ''
      );
      nextPages = currentPages.map((p) => (p.pageNumber === targetNum ? replacement : p));
      await saveLocalPage(replacement);
    } else {
      // Remove burned leaf and renumber remaining leaves deterministically
      const remaining = currentPages.filter((p) => p.pageNumber !== targetNum);
      nextPages = remaining.map((p, idx) => ({
        ...p,
        pageNumber: idx + 1,
        updatedAt: now,
      }));
      if (nextPages.length % 2 !== 0) {
        const last = nextPages[nextPages.length - 1];
        nextPages.push(
          createBlankPage(
            currentMeta.id,
            nextPages.length + 1,
            last.entryId,
            last.entryDate,
            currentMeta.activeInkColor
          )
        );
      }
      for (const p of nextPages) {
        await saveLocalPage(p);
      }
    }

    const nextSafePage = Math.max(1, Math.min(targetNum, nextPages.length));
    const nextStopped = Math.max(
      1,
      Math.min(currentMeta.stoppedAtPage ?? 1, nextPages.length)
    );
    pagesRef.current = nextPages;
    setPages(nextPages);
    setActivePageNumber(nextSafePage);
    updateMeta(
      (m) => ({
        ...m,
        lastPageNumber: nextSafePage,
        stoppedAtPage: nextStopped,
        deletedPageIds: Array.from(new Set([...(m.deletedPageIds ?? []), doomedPage.id])),
        deletedVoiceNoteIds: Array.from(
          new Set([...(m.deletedVoiceNoteIds ?? []), ...attachedVoice.map((v) => v.id)])
        ),
      }),
      false
    );
    writePendingForceOverwrite(true);
    if (syncDebounceRef.current) {
      window.clearTimeout(syncDebounceRef.current);
      syncDebounceRef.current = null;
    }

    window.setTimeout(() => {
      for (const p of nextPages) {
        bookRef.current?.syncPageEditor(p.pageNumber, p.contentJson);
      }
      bookRef.current?.goToPage(nextSafePage, false);
    }, 40);
    // Force-overwrite Drive with the post-burn pages so the burned page stays forgotten
    window.setTimeout(() => {
      void runCloudSync(true, false);
    }, 80);
  }, [activePageNumber, pendingBurn, runCloudSync, updateMeta]);

  const handleGoogleConnected = useCallback(
    async (emailAddr: string | null) => {
      setGoogleEmail(emailAddr);
      if (emailAddr) {
        await runCloudSync(false, true);
      } else {
        setDriveFolderId(null);
        setSyncError(null);
        setSyncStatus('local-only');
      }
    },
    [runCloudSync]
  );

  const handleExportBackup = useCallback(() => {
    if (!metaRef.current) return;
    const payload: DriveBookPayload = {
      schemaVersion: 1,
      meta: metaRef.current,
      entries: entriesRef.current,
      pages: pagesRef.current,
      voiceNotes: voiceNotesRef.current,
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vellum-diary-${getTodayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportBackup = useCallback(
    async (file: File) => {
      const text = await file.text();
      const parsed = JSON.parse(text) as DriveBookPayload;
      if (
        !parsed?.meta ||
        typeof parsed.meta.id !== 'string' ||
        !Array.isArray(parsed?.pages) ||
        parsed.pages.length === 0 ||
        parsed.pages.some(
          (p) => typeof p?.id !== 'string' || typeof p?.pageNumber !== 'number' || !p?.contentJson
        )
      ) {
        throw new Error('Selected file is not a valid Vellum & Quill diary backup.');
      }
      const sanitizedPages = parsed.pages.map((p) => ({
        ...p,
        handwritingStrokes: Array.isArray(p.handwritingStrokes) ? p.handwritingStrokes : [],
        images: (Array.isArray(p.images) ? p.images : []).map((img) => ({
          ...img,
          dataUrl: img.dataUrl && isSafeImageDataUrl(img.dataUrl) ? img.dataUrl : '',
        })),
        stickyNotes: Array.isArray(p.stickyNotes) ? p.stickyNotes : [],
      }));
      const normalizedPages = ensureEvenPages(sanitizedPages, parsed.meta);
      const safeEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
      const safeVoices = Array.isArray(parsed.voiceNotes) ? parsed.voiceNotes : [];

      await persistMergedBookLocally({
        meta: parsed.meta,
        entries: safeEntries,
        pages: normalizedPages,
        voiceNotes: safeVoices,
      });

      metaRef.current = parsed.meta;
      entriesRef.current = safeEntries;
      pagesRef.current = normalizedPages;
      voiceNotesRef.current = safeVoices;

      setMeta(parsed.meta);
      setEntries(safeEntries);
      setPages(normalizedPages);
      setVoiceNotes(safeVoices);
      const targetPage = Math.max(
        1,
        Math.min(parsed.meta.stoppedAtPage ?? parsed.meta.lastPageNumber ?? 1, normalizedPages.length)
      );
      const isPortraitNow = window.innerWidth < 780;
      const spreadIdx = isPortraitNow
        ? targetPage - 1
        : targetPage % 2 === 1
          ? targetPage - 1
          : targetPage - 2;
      setCurrentSpreadIndex(Math.max(0, spreadIdx));
      setActivePageNumber(targetPage);
      window.setTimeout(() => {
        for (const p of normalizedPages) {
          bookRef.current?.syncPageEditor(p.pageNumber, p.contentJson);
        }
        bookRef.current?.goToPage(targetPage, false);
      }, 40);
      scheduleCloudSync();
    },
    [scheduleCloudSync]
  );

  const handleToggleBookmark = useCallback(
    (pageNumber: number) => {
      const now = new Date().toISOString();
      updateLocalPages((prev) =>
        prev.map((p) => {
          if (p.pageNumber !== pageNumber) return p;
          const updated = { ...p, bookmarked: !p.bookmarked, updatedAt: now };
          void saveLocalPage(updated).catch(console.error);
          return updated;
        })
      );
      scheduleCloudSync();
    },
    [scheduleCloudSync, updateLocalPages]
  );

  const handleSelectInk = useCallback(
    (inkColor: InkColor) => {
      setIsDippingInk(true);
      window.setTimeout(() => setIsDippingInk(false), 480);
      updateMeta((m) => ({ ...m, activeInkColor: inkColor }));
    },
    [updateMeta]
  );

  const handleJumpToToday = useCallback(() => {
    const today = getTodayIsoDate();
    const current = [...pagesRef.current];
    const currentMeta = metaRef.current;
    if (!currentMeta) return;

    // 1. Check if today already has an existing non-empty entry page
    const existingToday = current.find(
      (p) =>
        p.entryDate === today &&
        (!isDocEmpty(p.contentJson) || p.handwritingStrokes.length > 0 || p.heading === formatDiaryDate(today))
    );
    if (existingToday) {
      setActivePageNumber(existingToday.pageNumber);
      bookRef.current?.goToPage(existingToday.pageNumber, true);
      window.setTimeout(() => {
        bookRef.current?.focusPageEnd(existingToday.pageNumber);
      }, 280);
      return;
    }

    // 2. Find an existing trailing blank spread, or append a new spread for today
    const now = new Date().toISOString();
    const entry: DiaryEntry = {
      id: generateUuid(),
      diaryId: currentMeta.id,
      entryDate: today,
      title: formatDiaryDate(today),
      createdAt: now,
      updatedAt: now,
    };
    void saveLocalEntry(entry).catch(console.error);
    entriesRef.current = [...entriesRef.current, entry];
    setEntries(entriesRef.current);

    const lastPairLeft = current[current.length - 2];
    const lastPairRight = current[current.length - 1];
    if (
      lastPairLeft &&
      lastPairRight &&
      isDocEmpty(lastPairLeft.contentJson) &&
      isDocEmpty(lastPairRight.contentJson) &&
      lastPairLeft.handwritingStrokes.length === 0 &&
      lastPairRight.handwritingStrokes.length === 0
    ) {
      const updatedLeft: DiaryPageData = {
        ...lastPairLeft,
        entryId: entry.id,
        entryDate: today,
        heading: formatDiaryDate(today),
        updatedAt: now,
      };
      const updatedRight: DiaryPageData = {
        ...lastPairRight,
        entryId: entry.id,
        entryDate: today,
        updatedAt: now,
      };
      current[current.length - 2] = updatedLeft;
      current[current.length - 1] = updatedRight;
      void saveLocalPage(updatedLeft).catch(console.error);
      void saveLocalPage(updatedRight).catch(console.error);
      pagesRef.current = current;
      localVersionRef.current += 1;
      dirtySyncRef.current = true;
      writePendingCloudSync(true);
      setPages(current);
      setActivePageNumber(updatedLeft.pageNumber);
      bookRef.current?.focusPage(updatedLeft.pageNumber, 0, 0);
    } else {
      const nextNum = current.length + 1;
      const newLeft = createBlankPage(
        currentMeta.id,
        nextNum,
        entry.id,
        today,
        currentMeta.activeInkColor,
        formatDiaryDate(today)
      );
      const newRight = createBlankPage(
        currentMeta.id,
        nextNum + 1,
        entry.id,
        today,
        currentMeta.activeInkColor
      );
      const nextPages = [...current, newLeft, newRight];
      void saveLocalPage(newLeft).catch(console.error);
      void saveLocalPage(newRight).catch(console.error);
      pagesRef.current = nextPages;
      localVersionRef.current += 1;
      dirtySyncRef.current = true;
      writePendingCloudSync(true);
      setPages(nextPages);
      setActivePageNumber(newLeft.pageNumber);
      window.setTimeout(() => {
        bookRef.current?.focusPage(newLeft.pageNumber, 0, 0);
      }, 40);
    }
    scheduleCloudSync();
  }, [scheduleCloudSync]);

  // Call-style real-time speech-to-text streamed onto the active page & saved as text
  const handleInterimPhrase = useCallback((phrase: string) => {
    setWritingMode('type');
    bookRef.current?.setDictationInterim(activePageRef.current, phrase);
  }, []);

  const handleDictatedPhrase = useCallback((phrase: string) => {
    setWritingMode('type');
    bookRef.current?.appendDictatedText(activePageRef.current, phrase);
  }, []);

  const handleVoiceCallEnded = useCallback(() => {
    if (dirtySyncRef.current) {
      flushCloudSyncNow();
    }
  }, [flushCloudSyncNow]);

  const voiceCall = useVoiceDictation({
    scriptMode: (meta?.scriptMode ?? 'english') as ScriptMode,
    onInterimTranscript: handleInterimPhrase,
    onFinalTranscript: handleDictatedPhrase,
    onCallEnded: handleVoiceCallEnded,
  });

  const handleToggleVoiceCall = useCallback(() => {
    if (!voiceCall.isOnCall) {
      setWritingMode('type');
    }
    voiceCall.toggleCall();
  }, [voiceCall]);

  const handlePlayVoiceNote = useCallback(
    async (note: VoiceNoteMeta) => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (playingNoteId === note.id) {
        setPlayingNoteId(null);
        return;
      }

      const blob = await fetchVoiceNoteBlob(note);
      if (!blob) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioPlayerRef.current = audio;
      setPlayingNoteId(note.id);
      audio.onended = () => {
        setPlayingNoteId(null);
        URL.revokeObjectURL(url);
      };
      audio.play().catch(() => {
        setPlayingNoteId(null);
        URL.revokeObjectURL(url);
      });
    },
    [playingNoteId]
  );

  const handleDeleteVoiceNote = useCallback(
    async (id: string) => {
      if (playingNoteId === id && audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        setPlayingNoteId(null);
      }
      const target = voiceNotesRef.current.find((v) => v.id === id);
      if (target?.driveFileId) {
        await deleteDriveFile(target.driveFileId).catch(() => {});
      }
      if (target) {
        await deleteVoiceNoteInCloud(target).catch(() => {});
      }
      await deleteLocalVoiceNote(id);
      setVoiceNotes((prev) => prev.filter((v) => v.id !== id));
      updateMeta((m) => ({
        ...m,
        deletedVoiceNoteIds: Array.from(new Set([...(m.deletedVoiceNoteIds ?? []), id])),
      }));
      scheduleCloudSync();
    },
    [playingNoteId, scheduleCloudSync, updateMeta]
  );

  const bookmarkCount = useMemo(() => pages.filter((p) => p.bookmarked).length, [pages]);
  const leftPageNum = currentSpreadIndex + 1;
  const rightPageNum = layout.isPortrait
    ? leftPageNum
    : Math.min(pages.length, currentSpreadIndex + 2);
  const stoppedPage = Math.max(
    1,
    Math.min(meta?.stoppedAtPage ?? meta?.lastPageNumber ?? 1, pages.length || 1)
  );
  const lastEntryDate = useMemo(() => {
    const dated = [...pages].reverse().find((p) => Boolean(p.entryDate));
    return dated?.entryDate;
  }, [pages]);

  const handleOpenBookFromCover = useCallback(() => {
    const targetPage = Math.max(
      1,
      Math.min(metaRef.current?.stoppedAtPage ?? metaRef.current?.lastPageNumber ?? 1, pagesRef.current.length)
    );
    const targetSpread = layout.isPortrait
      ? targetPage - 1
      : targetPage % 2 === 1
        ? targetPage - 1
        : targetPage - 2;
    setCurrentSpreadIndex(Math.max(0, targetSpread));
    setActivePageNumber(targetPage);
    setIsBookOpen(true);
  }, [layout.isPortrait]);

  // Pre-warm open-book chunks quietly after closed cover renders
  useEffect(() => {
    if (!loaded || isBookOpen) return;
    const timer = window.setTimeout(() => {
      void import('./components/PhysicalBook');
      void import('./components/DeskTray');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [loaded, isBookOpen]);

  if (!loaded || !meta) {
    return (
      <div className="desk-environment is-loading">
        <div className="closed-diary-splash">
          <span>Preparing Leather Diary...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="desk-environment">
      {/* Subtle warm desk lamp ambient glow */}
      <div className="desk-lamp-glow" aria-hidden="true" />

      {!isBookOpen ? (
        <>
          {isUnlocked && (
            <div className="closed-desk-topbar">
              <button
                type="button"
                className={`brass-btn sync-pill sync-${syncStatus}`}
                onClick={() => {
                  if (!googleEmail && isServerOAuthConfigured()) {
                    startServerGoogleLogin();
                  } else {
                    setCloudOpen(true);
                  }
                }}
                title={
                  googleEmail
                    ? `Synced with Google Drive (${googleEmail})`
                    : isServerOAuthConfigured()
                      ? 'Sign in once with Google to keep Drive connected'
                      : 'Connect Google Drive (Gmail) or cloud sync'
                }
              >
                <span>
                  {googleEmail
                    ? `Drive: ${googleEmail}`
                    : syncStatus === 'syncing'
                      ? 'Syncing Drive...'
                      : syncStatus === 'synced'
                        ? 'Synced'
                        : isServerOAuthConfigured()
                          ? 'Sign in with Google'
                          : 'Connect Google Drive'}
                </span>
              </button>
            </div>
          )}

          <main className="desk-book-stage">
            <ClosedDiaryCover
              title={meta.title}
              stoppedAtPage={stoppedPage}
              totalPages={pages.length}
              lastEntryDate={lastEntryDate}
              bookScale={layout.closedScale}
              locked={!isUnlocked}
              unlockTrigger={unlockTrigger}
              onRequestUnlock={() => setPinModalOpen(true)}
              onOpened={handleOpenBookFromCover}
            />
          </main>
        </>
      ) : (
        <Suspense
          fallback={
            <div className="desk-book-stage">
              <div className="closed-diary-splash">
                <span>Opening Pages...</span>
              </div>
            </div>
          }
        >
          <DeskTray
            inkColor={meta.activeInkColor}
            scriptMode={(meta.scriptMode ?? 'english') as ScriptMode}
            writingMode={writingMode}
            nibSize={nibSize}
            showQuill={meta.showQuill}
            isOnCall={voiceCall.isOnCall}
            callSeconds={voiceCall.callSeconds}
            interimSpeech={voiceCall.interimText}
            callError={voiceCall.error}
            activePageNumber={activePageNumber}
            isPortrait={layout.isPortrait}
            leftPageNumber={leftPageNum}
            rightPageNumber={rightPageNum}
            stoppedAtPage={stoppedPage}
            totalPages={pages.length}
            bookmarkCount={bookmarkCount}
            syncStatus={syncStatus}
            googleEmail={googleEmail}
            onSelectInk={handleSelectInk}
            onToggleScriptMode={handleToggleScriptMode}
            onChangeMode={setWritingMode}
            onChangeNibSize={setNibSize}
            onToggleQuill={() => updateMeta((m) => ({ ...m, showQuill: !m.showQuill }))}
            onUploadImage={handleUploadImage}
            onAddStickyNote={handleAddStickyNote}
            onOpenBurn={() => {
              voiceCall.stopCall();
              setBurnModalOpen(true);
            }}
            onCloseBook={() => {
              voiceCall.stopCall();
              if (dirtySyncRef.current) {
                flushCloudSyncNow();
              }
              setIsBookOpen(false);
              setIsUnlocked(false);
              setUnlockTrigger(0);
            }}
            onToggleVoiceCall={handleToggleVoiceCall}
            onPrevSpread={() => bookRef.current?.flipPrev('bottom')}
            onNextSpread={() => bookRef.current?.flipNext('bottom')}
            onGoToPage={(num) => bookRef.current?.goToPage(num, true)}
            onJumpToToday={handleJumpToToday}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCloud={() => setCloudOpen(true)}
          />

          <main className="desk-book-stage is-book-just-opened">
            <PhysicalBook
              key={layout.isPortrait ? 'portrait-book' : 'spread-book'}
              ref={bookRef}
              pages={pages}
              currentSpreadIndex={currentSpreadIndex}
              activePageNumber={activePageNumber}
              stoppedAtPage={stoppedPage}
              isPortrait={layout.isPortrait}
              inkColor={meta.activeInkColor}
              scriptMode={(meta.scriptMode ?? 'english') as ScriptMode}
              writingMode={writingMode}
              nibSize={nibSize}
              showQuill={meta.showQuill && !layout.isPortrait}
              isDippingInk={isDippingInk}
              burnTarget={pendingBurn?.target ?? null}
              voiceNotes={voiceNotes}
              playingNoteId={playingNoteId}
              bookScale={layout.openScale}
              onSpreadChange={handleSpreadChange}
              onChangeContent={handleChangeContent}
              onOverflow={handleOverflow}
              onFocusPage={handleFocusPage}
              onBackspaceAtStart={handleBackspaceAtStart}
              onChangeStrokes={handleChangeStrokes}
              onChangeImages={handleChangeImages}
              onChangeStickyNotes={handleChangeStickyNotes}
              onToggleBookmark={handleToggleBookmark}
              onSetStoppedRibbon={handleSetStoppedRibbon}
              onBurnComplete={handleBurnComplete}
              onPlayVoiceNote={handlePlayVoiceNote}
              onDeleteVoiceNote={handleDeleteVoiceNote}
            />
          </main>
        </Suspense>
      )}

      <Suspense fallback={null}>
        {searchOpen && (
          <SearchDrawer
            open={searchOpen}
            pages={pages}
            onClose={() => setSearchOpen(false)}
            onJumpToPage={(num) => bookRef.current?.goToPage(num, true)}
          />
        )}

        {cloudOpen && (
          <CloudSyncModal
            open={cloudOpen}
            isLocked={!isUnlocked}
            googleEmail={googleEmail}
            driveFolderId={driveFolderId}
            syncError={syncError}
            onClose={() => setCloudOpen(false)}
            onSyncNow={() => runCloudSync(false, true)}
            onGoogleConnected={handleGoogleConnected}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}

        {pinModalOpen && (
          <DiaryLockModal
            open={pinModalOpen}
            onClose={() => setPinModalOpen(false)}
            onUnlocked={() => {
              setIsUnlocked(true);
              setPinModalOpen(false);
              setUnlockTrigger((n) => n + 1);
            }}
          />
        )}

        {burnModalOpen && (
          <BurnConfirmModal
            open={burnModalOpen}
            activePageNumber={activePageNumber}
            totalPages={pages.length}
            onClose={() => setBurnModalOpen(false)}
            onBurnPage={handleRequestBurnPage}
            onBurnBook={handleRequestBurnBook}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
