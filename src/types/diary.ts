import type { JSONContent } from '@tiptap/react';

export type InkColor = 'blue-black' | 'black' | 'dark-brown';

export type WritingMode = 'type' | 'handwriting' | 'eraser';

export type ScriptMode = 'english' | 'telugu';

export type StickyTint = 'parchment' | 'sage' | 'blush';

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  t: number;
}

export interface HandwritingStroke {
  id: string;
  color: InkColor;
  baseWidth: number;
  points: StrokePoint[];
}

export interface PageImageItem {
  id: string;
  dataUrl: string;
  driveFileId?: string;
  caption: string;
  x: number;
  y: number;
  width: number;
  rotation: number;
  createdAt: string;
}

export interface PageStickyNote {
  id: string;
  text: string;
  tint: StickyTint;
  x: number;
  y: number;
  rotation: number;
  updatedAt: string;
}

export interface VoiceNoteMeta {
  id: string;
  diaryId: string;
  pageId: string;
  entryId: string | null;
  title: string;
  durationSec: number;
  mimeType: string;
  storagePath?: string;
  driveFileId?: string;
  createdAt: string;
}

export interface DiaryEntry {
  id: string;
  diaryId: string;
  entryDate: string; // YYYY-MM-DD
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiaryPageData {
  id: string;
  diaryId: string;
  entryId: string | null;
  pageNumber: number; // 1-based contiguous
  entryDate: string; // YYYY-MM-DD
  heading: string;
  contentJson: JSONContent;
  handwritingStrokes: HandwritingStroke[];
  images?: PageImageItem[];
  stickyNotes?: PageStickyNote[];
  inkColor: InkColor;
  bookmarked: boolean;
  paperSeed: number;
  readableDriveFileId?: string;
  writtenAt?: string;
  updatedAt: string;
}

export interface DiaryMetadata {
  id: string;
  title: string;
  lastPageNumber: number;
  stoppedAtPage?: number;
  activeInkColor: InkColor;
  scriptMode?: ScriptMode;
  showQuill: boolean;
  deletedPageIds?: string[];
  deletedVoiceNoteIds?: string[];
  updatedAt: string;
}

export type SyncStatus = 'local-only' | 'synced' | 'syncing' | 'offline' | 'error';

export interface CursorPosition {
  pageNumber: number;
  x: number;
  y: number;
  lineHeight: number;
  active: boolean;
}
