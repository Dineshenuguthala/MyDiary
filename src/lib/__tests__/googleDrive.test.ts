import { describe, expect, it } from 'vitest';
import {
  buildReadablePageText,
  mergeBookPayloads,
  type DriveBookPayload,
} from '../googleDrive';
import {
  createEmptyDoc,
  deduplicatePagesByNumber,
  ensureEvenPages,
  isSafeImageDataUrl,
} from '../storage';
import type { DiaryMetadata, DiaryPageData } from '../../types/diary';

function makePage(pageNumber: number, text: string, updatedAt: string): DiaryPageData {
  return {
    id: `p-${pageNumber}`,
    diaryId: 'd-1',
    entryId: 'e-1',
    pageNumber,
    entryDate: '2026-12-14',
    heading: '',
    contentJson: createEmptyDoc(text),
    handwritingStrokes: [],
    images: [],
    stickyNotes: [],
    inkColor: 'blue-black',
    bookmarked: false,
    paperSeed: 17,
    updatedAt,
  };
}

describe('Google Drive mergeBookPayloads', () => {
  const baseMeta: DiaryMetadata = {
    id: 'd-1',
    title: 'Personal Journal',
    lastPageNumber: 1,
    stoppedAtPage: 1,
    activeInkColor: 'blue-black',
    scriptMode: 'telugu',
    showQuill: true,
    updatedAt: '2026-12-14T08:00:00Z',
  };

  it('prefers remote Drive diary content when local is pristine starter', () => {
    const localStarter = {
      meta: baseMeta,
      entries: [],
      pages: [makePage(1, '', '2026-12-14T10:00:00Z')],
      voiceNotes: [],
    };
    const remote: DriveBookPayload = {
      schemaVersion: 1,
      meta: { ...baseMeta, stoppedAtPage: 3, updatedAt: '2026-12-14T09:00:00Z' },
      entries: [],
      pages: [
        makePage(1, 'నమస్కారం, ఇది నా డైరీ. ఈరోజు చాలా సంతోషంగా ఉంది మరియు కొత్త కథలు రాస్తున్నాను.', '2026-12-14T09:00:00Z'),
        makePage(2, 'Page two content stored in Google Drive', '2026-12-14T09:00:00Z'),
      ],
      voiceNotes: [],
      updatedAt: '2026-12-14T09:00:00Z',
    };

    const merged = mergeBookPayloads(localStarter, remote);
    expect(merged.pages).toHaveLength(2);
    expect(merged.meta.stoppedAtPage).toBe(3);
    expect(merged.pages[0].contentJson.content?.[0].content?.[0].text).toContain('నమస్కారం');
  });

  it('keeps newer local page edits over older Google Drive pages', () => {
    const local = {
      meta: { ...baseMeta, updatedAt: '2026-12-14T11:00:00Z' },
      entries: [],
      pages: [makePage(1, 'Updated locally more recently', '2026-12-14T11:00:00Z')],
      voiceNotes: [],
    };
    const remote: DriveBookPayload = {
      schemaVersion: 1,
      meta: { ...baseMeta, updatedAt: '2026-12-14T09:00:00Z' },
      entries: [],
      pages: [makePage(1, 'Older cloud text', '2026-12-14T09:00:00Z')],
      voiceNotes: [],
      updatedAt: '2026-12-14T09:00:00Z',
    };

    const merged = mergeBookPayloads(local, remote);
    expect(merged.pages[0].contentJson.content?.[0].content?.[0].text).toBe(
      'Updated locally more recently'
    );
  });

  it('builds readable UTF-8 text including Telugu body, sticky notes, and photo captions', () => {
    const page: DiaryPageData = {
      ...makePage(3, 'నమస్కారం ఈరోజు చాలా మంచి రోజు.', '2026-12-14T10:00:00Z'),
      heading: 'Monday, 14 December 2026',
      stickyNotes: [
        {
          id: 's1',
          text: 'ప్రేమతో',
          tint: 'parchment',
          x: 10,
          y: 10,
          rotation: 0,
          updatedAt: '2026-12-14T10:00:00Z',
        },
      ],
      images: [
        {
          id: 'img1',
          dataUrl: '',
          driveFileId: 'drive-photo-1',
          caption: 'Evening sunset',
          x: 20,
          y: 20,
          width: 150,
          rotation: 0,
          createdAt: '2026-12-14T10:00:00Z',
        },
      ],
    };

    const text = buildReadablePageText(page);
    expect(text).toContain('Page 3 — Monday, 14 December 2026');
    expect(text).toContain('నమస్కారం ఈరోజు చాలా మంచి రోజు.');
    expect(text).toContain('--- Sticky Notes ---');
    expect(text).toContain('ప్రేమతో');
    expect(text).toContain('Evening sunset');
  });

  it('returns all remote pages and replaces starter pages when local is pristine', () => {
    const localStarter = {
      meta: baseMeta,
      entries: [],
      pages: [
        makePage(1, '', '2026-12-14T12:00:00Z'),
        makePage(2, '', '2026-12-14T12:00:00Z'),
        makePage(3, '', '2026-12-14T12:00:00Z'),
        makePage(4, '', '2026-12-14T12:00:00Z'),
      ],
      voiceNotes: [],
    };
    const remote: DriveBookPayload = {
      schemaVersion: 1,
      meta: { ...baseMeta, stoppedAtPage: 5, updatedAt: '2026-12-14T09:00:00Z' },
      entries: [],
      pages: [
        makePage(1, 'Day one', '2026-12-14T09:00:00Z'),
        makePage(2, '', '2026-12-14T09:00:00Z'),
        makePage(3, 'Day two', '2026-12-14T09:00:00Z'),
        makePage(4, 'Day three', '2026-12-14T09:00:00Z'),
        makePage(5, 'Day four', '2026-12-14T09:00:00Z'),
        makePage(6, 'Day five', '2026-12-14T09:00:00Z'),
      ],
      voiceNotes: [],
      updatedAt: '2026-12-14T09:00:00Z',
    };

    const merged = mergeBookPayloads(localStarter, remote);
    expect(merged.pages).toHaveLength(6);
    expect(merged.pages[4].contentJson.content?.[0].content?.[0].text).toBe('Day four');
    expect(merged.meta.stoppedAtPage).toBe(5);
  });

  it('respects deletedPageIds tombstones and validates image data URLs', () => {
    const local = {
      meta: { ...baseMeta, deletedPageIds: ['p-2'], updatedAt: '2026-12-14T11:00:00Z' },
      entries: [],
      pages: [makePage(1, 'Keep me', '2026-12-14T11:00:00Z')],
      voiceNotes: [],
    };
    const remote: DriveBookPayload = {
      schemaVersion: 1,
      meta: { ...baseMeta, updatedAt: '2026-12-14T09:00:00Z' },
      entries: [],
      pages: [
        makePage(1, 'Old', '2026-12-14T09:00:00Z'),
        makePage(2, 'Burned page', '2026-12-14T12:00:00Z'),
      ],
      voiceNotes: [],
      updatedAt: '2026-12-14T09:00:00Z',
    };

    const merged = mergeBookPayloads(local, remote);
    expect(merged.pages.map((p) => p.id)).toEqual(['p-1']);
    expect(ensureEvenPages(merged.pages, merged.meta)).toHaveLength(2);

    expect(isSafeImageDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isSafeImageDataUrl('https://evil.example/pixel.png')).toBe(false);
    expect(isSafeImageDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
  });

  it('deduplicates pages sharing the same pageNumber while preserving content', () => {
    const emptyDup: DiaryPageData = {
      ...makePage(2, '', '2026-12-14T12:00:00Z'),
      id: 'p-2-empty',
    };
    const filledPage: DiaryPageData = {
      ...makePage(2, 'Actual written content on page 2', '2026-12-14T09:00:00Z'),
      id: 'p-2-real',
    };
    const deduped = deduplicatePagesByNumber([
      makePage(1, 'Page 1', '2026-12-14T08:00:00Z'),
      emptyDup,
      filledPage,
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped[1].id).toBe('p-2-real');
  });

  it('does not resurrect shifted pages at their old pageNumber after burning a page', () => {
    const localAfterBurn = {
      meta: { ...baseMeta, deletedPageIds: ['p-2'], updatedAt: '2026-12-14T12:00:00Z' },
      entries: [],
      pages: [
        makePage(1, 'Page 1', '2026-12-14T09:00:00Z'),
        { ...makePage(3, 'Originally page 3, now page 2', '2026-12-14T12:00:00Z'), id: 'p-3', pageNumber: 2 },
      ],
      voiceNotes: [],
    };
    const remoteBeforeBurn: DriveBookPayload = {
      schemaVersion: 1,
      meta: { ...baseMeta, updatedAt: '2026-12-14T09:00:00Z' },
      entries: [],
      pages: [
        makePage(1, 'Page 1', '2026-12-14T09:00:00Z'),
        makePage(2, 'Burned page 2', '2026-12-14T09:00:00Z'),
        makePage(3, 'Originally page 3, now page 2', '2026-12-14T09:00:00Z'),
      ],
      voiceNotes: [],
      updatedAt: '2026-12-14T09:00:00Z',
    };

    const merged = mergeBookPayloads(localAfterBurn, remoteBeforeBurn);
    expect(merged.pages.map((p) => ({ id: p.id, num: p.pageNumber }))).toEqual([
      { id: 'p-1', num: 1 },
      { id: 'p-3', num: 2 },
    ]);
  });
});
