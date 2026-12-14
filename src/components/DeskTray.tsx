import {
  BookLock,
  Bookmark,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Eraser,
  Feather,
  Flame,
  ImagePlus,
  Languages,
  PenTool,
  PhoneCall,
  PhoneOff,
  Search,
  StickyNote,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { INK_PALETTE } from '../lib/ink';
import { isSafeImageDataUrl } from '../lib/storage';
import type { InkColor, ScriptMode, SyncStatus, WritingMode } from '../types/diary';

interface DeskTrayProps {
  inkColor: InkColor;
  scriptMode: ScriptMode;
  writingMode: WritingMode;
  nibSize: number;
  showQuill: boolean;
  isOnCall: boolean;
  callSeconds: number;
  interimSpeech: string;
  callError: string | null;
  activePageNumber: number;
  isPortrait: boolean;
  leftPageNumber: number;
  rightPageNumber: number;
  stoppedAtPage: number;
  totalPages: number;
  bookmarkCount: number;
  syncStatus: SyncStatus;
  googleEmail: string | null;
  onSelectInk: (ink: InkColor) => void;
  onToggleScriptMode: () => void;
  onChangeMode: (mode: WritingMode) => void;
  onChangeNibSize: (size: number) => void;
  onToggleQuill: () => void;
  onUploadImage: (dataUrl: string) => void;
  onAddStickyNote: () => void;
  onOpenBurn: () => void;
  onCloseBook: () => void;
  onToggleVoiceCall: () => void;
  onPrevSpread: () => void;
  onNextSpread: () => void;
  onGoToPage: (pageNumber: number) => void;
  onJumpToToday: () => void;
  onOpenSearch: () => void;
  onOpenCloud: () => void;
}

const INK_ORDER: InkColor[] = ['blue-black', 'black', 'dark-brown'];

export function DeskTray({
  inkColor,
  scriptMode,
  writingMode,
  nibSize,
  showQuill,
  isOnCall,
  callSeconds,
  interimSpeech,
  callError,
  activePageNumber,
  isPortrait,
  leftPageNumber,
  rightPageNumber,
  stoppedAtPage,
  totalPages,
  bookmarkCount,
  syncStatus,
  googleEmail,
  onSelectInk,
  onToggleScriptMode,
  onChangeMode,
  onChangeNibSize,
  onToggleQuill,
  onUploadImage,
  onAddStickyNote,
  onOpenBurn,
  onCloseBook,
  onToggleVoiceCall,
  onPrevSpread,
  onNextSpread,
  onGoToPage,
  onJumpToToday,
  onOpenSearch,
  onOpenCloud,
}: DeskTrayProps) {
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpInput, setJumpInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleImagePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxDim = 560;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (isSafeImageDataUrl(rawUrl)) {
            onUploadImage(rawUrl);
          }
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        onUploadImage(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const mins = Math.floor(callSeconds / 60);
  const secs = String(callSeconds % 60).padStart(2, '0');

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(jumpInput, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
      onGoToPage(num);
      setJumpOpen(false);
      setJumpInput('');
    }
  };

  return (
    <>
      {/* Subtle Top Desk Ribbon: Book Navigation, Today, Search, Cloud */}
      <header className="desk-top-bar">
        <div className="desk-brand">
          <Feather size={15} className="desk-brand-icon" />
          <span className="desk-brand-title">Vellum &amp; Quill</span>
        </div>

        <nav className="book-nav-cluster" aria-label="Book navigation">
          <button
            type="button"
            className="brass-btn"
            onClick={onPrevSpread}
            disabled={leftPageNumber <= 1}
            title="Previous spread"
          >
            <ChevronLeft size={15} />
            <span className="desk-btn-label">Prev</span>
          </button>

          <div className="page-indicator-wrap">
            <button
              type="button"
              className="page-indicator-btn"
              onClick={() => {
                setJumpInput(String(leftPageNumber));
                setJumpOpen((v) => !v);
              }}
              title="Click to jump to a specific page"
            >
              {isPortrait ? (
                <>
                  {leftPageNumber} <span className="page-total-muted">/ {totalPages}</span>
                </>
              ) : (
                <>
                  Page {leftPageNumber} / {rightPageNumber}{' '}
                  <span className="page-total-muted">of {totalPages}</span>
                </>
              )}
            </button>

            {jumpOpen && (
              <form className="page-jump-popover" onSubmit={handleJumpSubmit}>
                <label htmlFor="jump-page-input">Go to page:</label>
                <input
                  id="jump-page-input"
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  autoFocus
                />
                <button type="submit">Go</button>
              </form>
            )}
          </div>

          <button
            type="button"
            className="brass-btn"
            onClick={onNextSpread}
            disabled={rightPageNumber >= totalPages}
            title="Next spread"
          >
            <span className="desk-btn-label">Next</span>
            <ChevronRight size={15} />
          </button>
        </nav>

        <div className="desk-action-cluster">
          <button
            type="button"
            className="brass-btn ribbon-jump-btn"
            onClick={() => onGoToPage(stoppedAtPage)}
            title={`Reading ribbon: you stopped at Page ${stoppedAtPage}. Click to jump back.`}
          >
            <span className="ribbon-swatch" aria-hidden="true" />
            <span>p.{stoppedAtPage}</span>
          </button>

          <button
            type="button"
            className="brass-btn"
            onClick={onJumpToToday}
            title="Jump to today's entry (or open a new page for today)"
          >
            <CalendarCheck size={14} />
            <span className="desk-btn-label">Today</span>
          </button>

          <button
            type="button"
            className="brass-btn"
            onClick={onOpenSearch}
            title="Search past entries & bookmarks"
          >
            <Search size={14} />
            <span className="desk-btn-label">Index</span>
            {bookmarkCount > 0 && (
              <span className="bookmark-pill" title={`${bookmarkCount} bookmarked page(s)`}>
                <Bookmark size={10} fill="currentColor" />
                {bookmarkCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`brass-btn sync-pill sync-${syncStatus}`}
            onClick={onOpenCloud}
            title={
              googleEmail
                ? `Synced with Google Drive (${googleEmail})`
                : 'Connect Google Drive (Gmail) or cloud sync'
            }
          >
            <Cloud size={14} />
            <span className="desk-btn-label">
              {syncStatus === 'syncing'
                ? 'Syncing...'
                : syncStatus === 'offline'
                  ? 'Offline · Saved'
                  : syncStatus === 'error'
                    ? 'Sync Retry'
                    : googleEmail
                      ? 'Drive Synced'
                      : syncStatus === 'synced'
                        ? 'Synced'
                        : 'Drive Sync'}
            </span>
          </button>

          <button
            type="button"
            className="brass-btn"
            onClick={onCloseBook}
            title="Clasp and close the diary"
          >
            <BookLock size={14} />
            <span className="desk-btn-label">Close</span>
          </button>
        </div>
      </header>

      {/* Live Call-Style Voice-to-Text Banner */}
      {(isOnCall || callError) && (
        <div className={`voice-call-live-banner ${callError ? 'is-error' : ''}`} role="status">
          {callError ? (
            <span>{callError}</span>
          ) : (
            <>
              <span className="call-pulse-dot" aria-hidden="true" />
              <span className="call-status-label">
                On Voice Call ({mins}:{secs}) → Page {activePageNumber} (
                {scriptMode === 'telugu' ? 'తెలుగు' : 'English'})
              </span>
              <span className="call-interim-text">
                {interimSpeech ? `"${interimSpeech}"` : 'Listening — speak naturally...'}
              </span>
            </>
          )}
        </div>
      )}

      {/* Bottom Desk Tray: Glass Inkwells, Pen Modes & Call-to-Text */}
      <footer className="desk-bottom-tray">
        {/* Inkwell Bottles */}
        <div className="inkwell-group" role="group" aria-label="Fountain pen inkwells">
          <span className="tray-label">Inkwell</span>
          {INK_ORDER.map((id) => {
            const spec = INK_PALETTE[id];
            const active = inkColor === id;
            return (
              <button
                key={id}
                type="button"
                className={`ink-bottle-btn ${active ? 'is-active' : ''}`}
                onClick={() => onSelectInk(id)}
                title={`Dip pen in ${spec.label} ink`}
                aria-label={`${spec.label} ink`}
              >
                <span className="ink-bottle-cap" />
                <span
                  className="ink-bottle-glass"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, ${spec.wetColor}, ${spec.color} 72%)`,
                  }}
                />
                <span className="ink-bottle-name">{spec.label}</span>
              </button>
            );
          })}
        </div>

        <div className="tray-divider" aria-hidden="true" />

        {/* Writing Mode Controls */}
        <div className="mode-group mode-group-tools" role="group" aria-label="Writing tools">
          <button
            type="button"
            className={`tray-tool-btn ${writingMode === 'type' ? 'is-active' : ''}`}
            onClick={() => onChangeMode('type')}
            title="Keyboard fountain pen writing"
          >
            <Feather size={14} />
            <span>{isPortrait ? 'Type' : 'Fountain Type'}</span>
          </button>

          <button
            type="button"
            className={`tray-tool-btn ${writingMode === 'handwriting' ? 'is-active' : ''}`}
            onClick={() => onChangeMode('handwriting')}
            title="Freehand handwriting with mouse, touch, or stylus"
          >
            <PenTool size={14} />
            <span>{isPortrait ? 'Draw' : 'Handwriting'}</span>
          </button>

          <button
            type="button"
            className={`tray-tool-btn ${writingMode === 'eraser' ? 'is-active' : ''}`}
            onClick={() => onChangeMode('eraser')}
            title="Erase freehand ink strokes"
          >
            <Eraser size={14} />
            <span>{isPortrait ? 'Erase' : 'Eraser'}</span>
          </button>

          {writingMode === 'handwriting' && (
            <div className="nib-size-pills" title="Nib stroke thickness">
              {[2, 3.2, 5].map((sz, i) => (
                <button
                  key={sz}
                  type="button"
                  className={`nib-dot-btn ${nibSize === sz ? 'is-active' : ''}`}
                  onClick={() => onChangeNibSize(sz)}
                  aria-label={['Fine nib', 'Medium nib', 'Broad nib'][i]}
                >
                  <span style={{ width: `${sz * 2 + 2}px`, height: `${sz * 2 + 2}px` }} />
                </button>
              ))}
            </div>
          )}

          {!isPortrait && writingMode === 'type' && (
            <button
              type="button"
              className={`tray-tool-btn quill-toggle ${showQuill ? 'is-active' : ''}`}
              onClick={onToggleQuill}
              title="Toggle animated fountain pen follower"
            >
              <span>{showQuill ? 'Quill: On' : 'Quill: Off'}</span>
            </button>
          )}

          <button
            type="button"
            className={`tray-tool-btn telugu-toggle ${scriptMode === 'telugu' ? 'is-active' : ''}`}
            onClick={onToggleScriptMode}
            title="Switch between English and Tenglish → తెలుగు transliteration"
          >
            <Languages size={14} />
            <span>
              {scriptMode === 'telugu'
                ? isPortrait
                  ? 'తెలుగు'
                  : 'తెలుగు (Tenglish)'
                : isPortrait
                  ? 'EN'
                  : 'English'}
            </span>
          </button>
        </div>

        <div className="tray-divider" aria-hidden="true" />

        {/* Photos, Sticky Slips, Voice Notes & Burn */}
        <div className="mode-group mode-group-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleImagePicked}
          />
          <button
            type="button"
            className="tray-tool-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Tape a photo onto the active page"
          >
            <ImagePlus size={14} />
            <span>Photo</span>
          </button>

          <button
            type="button"
            className="tray-tool-btn"
            onClick={onAddStickyNote}
            title="Stick a small parchment note slip for short words"
          >
            <StickyNote size={14} />
            <span>{isPortrait ? 'Note' : 'Stick Note'}</span>
          </button>

          <button
            type="button"
            className={`voice-record-btn ${isOnCall ? 'is-recording' : ''}`}
            onClick={onToggleVoiceCall}
            title={
              isOnCall
                ? 'End voice call dictation'
                : 'Talk like a call — everything you say is written and stored as text'
            }
          >
            {isOnCall ? <PhoneOff size={14} /> : <PhoneCall size={14} />}
            <span>
              {isOnCall ? `${mins}:${secs}` : isPortrait ? 'Voice' : 'Voice Call'}
            </span>
          </button>

          <button
            type="button"
            className="tray-tool-btn burn-tray-btn"
            onClick={onOpenBurn}
            title="Burn current page or entire book permanently"
          >
            <Flame size={14} />
            <span>Burn</span>
          </button>
        </div>
      </footer>
    </>
  );
}
