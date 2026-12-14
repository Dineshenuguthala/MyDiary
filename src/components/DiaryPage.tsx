import { useEffect, useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import { Bookmark, Clock, Play, Square, Trash2 } from 'lucide-react';
import { formatDiaryDate, formatWritingTime } from '../lib/dateUtils';
import type { SplitResult } from '../lib/pagination';
import type {
  DiaryPageData,
  HandwritingStroke,
  InkColor,
  PageImageItem,
  PageStickyNote,
  ScriptMode,
  VoiceNoteMeta,
  WritingMode,
} from '../types/diary';
import { FreehandLayer } from './FreehandLayer';
import { PageAttachmentsLayer } from './PageAttachmentsLayer';
import { PageEditor, type PageEditorHandle } from './PageEditor';

interface DiaryPageProps {
  page: DiaryPageData;
  totalPages: number;
  isPortrait?: boolean;
  inkColor: InkColor;
  scriptMode: ScriptMode;
  writingMode: WritingMode;
  nibSize: number;
  isActivePage: boolean;
  stoppedAtPage: number;
  voiceNotes: VoiceNoteMeta[];
  playingNoteId: string | null;
  editorRef: (handle: PageEditorHandle | null) => void;
  onChangeContent: (pageNumber: number, content: JSONContent) => void;
  onOverflow: (pageNumber: number, split: SplitResult) => void;
  onFocusPage: (pageNumber: number) => void;
  onCursorMove: (info: {
    pageNumber: number;
    clientX: number;
    clientY: number;
    active: boolean;
    typed: boolean;
  }) => void;
  onBackspaceAtStart: (pageNumber: number) => void;
  onChangeStrokes: (pageNumber: number, strokes: HandwritingStroke[]) => void;
  onChangeImages: (pageNumber: number, images: PageImageItem[]) => void;
  onChangeStickyNotes: (pageNumber: number, stickyNotes: PageStickyNote[]) => void;
  onToggleBookmark: (pageNumber: number) => void;
  onSetStoppedRibbon: (pageNumber: number) => void;
  onPlayVoiceNote: (note: VoiceNoteMeta) => void;
  onDeleteVoiceNote: (id: string) => void;
  onCornerFlip: (direction: 'prev' | 'next', corner: 'top' | 'bottom') => void;
}

export function DiaryPage({
  page,
  isPortrait = false,
  inkColor,
  scriptMode,
  writingMode,
  nibSize,
  isActivePage,
  stoppedAtPage,
  voiceNotes,
  playingNoteId,
  editorRef,
  onChangeContent,
  onOverflow,
  onFocusPage,
  onCursorMove,
  onBackspaceAtStart,
  onChangeStrokes,
  onChangeImages,
  onChangeStickyNotes,
  onToggleBookmark,
  onSetStoppedRibbon,
  onPlayVoiceNote,
  onDeleteVoiceNote,
  onCornerFlip,
}: DiaryPageProps) {
  const isLeft = page.pageNumber % 2 === 1;
  const isStoppedHere = stoppedAtPage === page.pageNumber;
  const [liveTime, setLiveTime] = useState(() => formatWritingTime());

  useEffect(() => {
    if (!isActivePage) return;
    const id = window.setInterval(() => {
      setLiveTime(formatWritingTime());
    }, 15_000);
    return () => window.clearInterval(id);
  }, [isActivePage]);

  const timeDisplay = isActivePage
    ? liveTime
    : page.writtenAt
      ? formatWritingTime(page.writtenAt)
      : '';

  // Deterministic subtle warm paper tone variation per physical leaf
  const paperStyle = useMemo(() => {
    const warmShift = (page.paperSeed % 7) - 3; // -3..+3
    const baseL = 93 + (page.paperSeed % 3) * 0.6;
    const hue = 39 + warmShift * 0.4;
    return {
      '--paper-tone': `hsl(${hue}, 42%, ${baseL}%)`,
      '--paper-tone-edge': `hsl(${hue - 3}, 38%, ${baseL - 5.5}%)`,
      '--paper-stain-x': `${18 + (page.paperSeed * 13) % 64}%`,
      '--paper-stain-y': `${16 + (page.paperSeed * 19) % 66}%`,
    } as React.CSSProperties;
  }, [page.paperSeed]);

  const dateLabel = page.heading || (page.pageNumber % 2 === 1 ? formatDiaryDate(page.entryDate) : '');

  return (
    <div
      className={`diary-page ${isLeft ? 'is-left-page' : 'is-right-page'} ${
        isActivePage ? 'is-focused-page' : ''
      }`}
      style={paperStyle}
      data-page-number={page.pageNumber}
    >
      {/* Aged paper fiber & subtle tea-stain variations */}
      <div className="paper-aging-overlay" aria-hidden="true" />

      {/* Central spine curvature shading */}
      <div
        className={`spine-curvature-shadow ${isLeft ? 'spine-right' : 'spine-left'}`}
        aria-hidden="true"
      />

      {/* Decorative vintage border frame */}
      <svg
        className="page-decorative-frame"
        viewBox="0 0 520 700"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect
          x="22"
          y="22"
          width="476"
          height="656"
          rx="4"
          fill="none"
          stroke="rgba(125, 92, 54, 0.24)"
          strokeWidth="1"
        />
        <rect
          x="27"
          y="27"
          width="466"
          height="646"
          rx="2"
          fill="none"
          stroke="rgba(125, 92, 54, 0.13)"
          strokeWidth="0.75"
        />
        {/* Corner filigree flourishes */}
        <path
          d="M 27 45 Q 27 27 45 27 M 493 45 Q 493 27 475 27 M 27 655 Q 27 673 45 673 M 493 655 Q 493 673 475 673"
          fill="none"
          stroke="rgba(120, 86, 48, 0.35)"
          strokeWidth="1.2"
        />
      </svg>

      {/* Silk reading ribbon showing exact stopped page */}
      {isStoppedHere ? (
        <div
          className={`reading-silk-ribbon ${isLeft ? 'is-left-ribbon' : 'is-right-ribbon'}`}
          title={`Reading ribbon: stopped at Page ${page.pageNumber}`}
        >
          <span className="reading-ribbon-label">Stopped · p.{page.pageNumber}</span>
        </div>
      ) : (
        <button
          type="button"
          className={`reading-ribbon-pin ${isLeft ? 'is-left-ribbon' : 'is-right-ribbon'}`}
          title={`Move reading ribbon to Page ${page.pageNumber}`}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onSetStoppedRibbon(page.pageNumber);
          }}
        >
          Mark stop
        </button>
      )}

      {/* Crimson silk bookmark ribbon tab */}
      <button
        type="button"
        className={`page-bookmark-ribbon ${page.bookmarked ? 'is-bookmarked' : ''}`}
        title={page.bookmarked ? 'Remove bookmark from this page' : 'Bookmark this page'}
        aria-label={page.bookmarked ? `Remove bookmark on page ${page.pageNumber}` : `Bookmark page ${page.pageNumber}`}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark(page.pageNumber);
        }}
      >
        <Bookmark size={12} fill={page.bookmarked ? 'currentColor' : 'none'} />
      </button>

      {/* Top date / entry header with live & stored writing time */}
      <header className="page-header">
        <div className="page-header-row">
          <div className="page-date-heading">
            {dateLabel ? (
              <span>{dateLabel}</span>
            ) : (
              <span className="page-continuation-tag">Continued</span>
            )}
          </div>
          {timeDisplay && (
            <div
              className={`page-time-stamp ${isActivePage ? 'is-live' : ''}`}
              title={
                page.writtenAt
                  ? `Written at ${formatWritingTime(page.writtenAt, true)}`
                  : 'Current time'
              }
            >
              <Clock size={11} />
              <span>{timeDisplay}</span>
            </div>
          )}
        </div>
        <div className="page-header-rule" aria-hidden="true" />
      </header>

      {/* Fixed-height ruled writing area for deterministic pagination */}
      <main
        className="page-writing-zone"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <div className="ruled-lines-bg" aria-hidden="true" />
        <PageEditor
          ref={editorRef}
          pageNumber={page.pageNumber}
          content={page.contentJson}
          inkColor={inkColor}
          scriptMode={scriptMode}
          isEditable={writingMode === 'type'}
          isActivePage={isActivePage}
          placeholder={
            page.pageNumber === 1
              ? scriptMode === 'telugu'
                ? 'Tenglish lo type cheyyandi (e.g. namaskaram)...'
                : 'Write your thoughts with ink...'
              : ''
          }
          onChangeContent={onChangeContent}
          onOverflow={onOverflow}
          onFocusPage={onFocusPage}
          onCursorMove={onCursorMove}
          onBackspaceAtStart={onBackspaceAtStart}
        />
        <FreehandLayer
          pageNumber={page.pageNumber}
          strokes={page.handwritingStrokes}
          mode={writingMode}
          inkColor={inkColor}
          nibSize={nibSize}
          onChangeStrokes={onChangeStrokes}
        />
        <PageAttachmentsLayer
          pageNumber={page.pageNumber}
          images={page.images ?? []}
          stickyNotes={page.stickyNotes ?? []}
          scriptMode={scriptMode}
          onChangeImages={onChangeImages}
          onChangeStickyNotes={onChangeStickyNotes}
        />
      </main>

      {/* Attached voice memos on this page */}
      {voiceNotes.length > 0 && (
        <div
          className="page-voice-strip"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          {voiceNotes.map((note) => {
            const playing = playingNoteId === note.id;
            const mins = Math.floor(note.durationSec / 60);
            const secs = String(note.durationSec % 60).padStart(2, '0');
            return (
              <div key={note.id} className={`voice-chip ${playing ? 'is-playing' : ''}`}>
                <button
                  type="button"
                  className="voice-chip-play"
                  onClick={() => onPlayVoiceNote(note)}
                  title={playing ? 'Stop voice note' : 'Play voice note'}
                >
                  {playing ? <Square size={10} /> : <Play size={10} />}
                  <span>
                    {note.title} ({mins}:{secs})
                  </span>
                </button>
                <button
                  type="button"
                  className="voice-chip-del"
                  onClick={() => onDeleteVoiceNote(note.id)}
                  title="Delete voice note"
                  aria-label="Delete voice note"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom engraved page number */}
      <footer className="page-footer">
        <span className="page-number-ornament" aria-hidden="true">~</span>
        <span className="page-number-text">Page {page.pageNumber}</span>
        <span className="page-number-ornament" aria-hidden="true">~</span>
      </footer>

      {/* Subtle corner turn affordances (outer corners on desktop; both sides in single-page portrait) */}
      {(isPortrait || isLeft) && (
        <>
          <button
            type="button"
            className="corner-turn-hotspot corner-top-left"
            title="Turn to previous page"
            aria-label="Previous page"
            onClick={(e) => {
              e.stopPropagation();
              onCornerFlip('prev', 'top');
            }}
          />
          <button
            type="button"
            className="corner-turn-hotspot corner-bottom-left"
            title="Turn to previous page"
            aria-label="Previous page"
            onClick={(e) => {
              e.stopPropagation();
              onCornerFlip('prev', 'bottom');
            }}
          />
        </>
      )}
      {(isPortrait || !isLeft) && (
        <>
          <button
            type="button"
            className="corner-turn-hotspot corner-top-right"
            title="Turn to next page"
            aria-label="Next page"
            onClick={(e) => {
              e.stopPropagation();
              onCornerFlip('next', 'top');
            }}
          />
          <button
            type="button"
            className="corner-turn-hotspot corner-bottom-right"
            title="Turn to next page"
            aria-label="Next page"
            onClick={(e) => {
              e.stopPropagation();
              onCornerFlip('next', 'bottom');
            }}
          />
        </>
      )}
    </div>
  );
}
