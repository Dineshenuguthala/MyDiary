import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { JSONContent } from '@tiptap/react';
import { PageFlip } from 'page-flip';
import { BOOK_METRICS, PORTRAIT_BOOK_METRICS } from '../lib/ink';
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
import { BurnOverlay, type BurnTarget } from './BurnOverlay';
import { DiaryPage } from './DiaryPage';
import { InteractiveQuill } from './InteractiveQuill';
import type { PageEditorHandle } from './PageEditor';

export interface PhysicalBookHandle {
  flipNext: (corner?: 'top' | 'bottom') => void;
  flipPrev: (corner?: 'top' | 'bottom') => void;
  goToPage: (pageNumber: number, animate?: boolean) => void;
  focusPage: (pageNumber: number, blockIndex?: number, inlineOffset?: number) => void;
  focusPageEnd: (pageNumber: number) => void;
  setDictationInterim: (pageNumber: number, text: string) => void;
  appendDictatedText: (pageNumber: number, text: string) => void;
  syncPageEditor: (pageNumber: number, content: JSONContent) => void;
}

interface PhysicalBookProps {
  pages: DiaryPageData[];
  currentSpreadIndex: number; // 0-based page index of left/active page
  activePageNumber: number;
  stoppedAtPage: number;
  isPortrait: boolean;
  inkColor: InkColor;
  scriptMode: ScriptMode;
  writingMode: WritingMode;
  nibSize: number;
  showQuill: boolean;
  isDippingInk: boolean;
  burnTarget: BurnTarget | null;
  voiceNotes: VoiceNoteMeta[];
  playingNoteId: string | null;
  bookScale: number;
  onSpreadChange: (leftPageIndex: number) => void;
  onChangeContent: (pageNumber: number, content: JSONContent) => void;
  onOverflow: (pageNumber: number, split: SplitResult) => void;
  onFocusPage: (pageNumber: number) => void;
  onBackspaceAtStart: (pageNumber: number) => void;
  onChangeStrokes: (pageNumber: number, strokes: HandwritingStroke[]) => void;
  onChangeImages: (pageNumber: number, images: PageImageItem[]) => void;
  onChangeStickyNotes: (pageNumber: number, stickyNotes: PageStickyNote[]) => void;
  onToggleBookmark: (pageNumber: number) => void;
  onSetStoppedRibbon: (pageNumber: number) => void;
  onBurnComplete: () => void;
  onPlayVoiceNote: (note: VoiceNoteMeta) => void;
  onDeleteVoiceNote: (id: string) => void;
}

function createPageShell(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'diary-flip-page-shell';
  el.dataset.density = 'soft';
  return el;
}

export const PhysicalBook = forwardRef<PhysicalBookHandle, PhysicalBookProps>(
  function PhysicalBook(
    {
      pages,
      currentSpreadIndex,
      activePageNumber,
      stoppedAtPage,
      isPortrait,
      inkColor,
      scriptMode,
      writingMode,
      nibSize,
      showQuill,
      isDippingInk,
      burnTarget,
      voiceNotes,
      playingNoteId,
      bookScale,
      onSpreadChange,
      onChangeContent,
      onOverflow,
      onFocusPage,
      onBackspaceAtStart,
      onChangeStrokes,
      onChangeImages,
      onChangeStickyNotes,
      onToggleBookmark,
      onSetStoppedRibbon,
      onBurnComplete,
      onPlayVoiceNote,
      onDeleteVoiceNote,
    },
    ref
  ) {
    const hostMountRef = useRef<HTMLDivElement | null>(null);
    const spreadViewportRef = useRef<HTMLDivElement | null>(null);
    const pageFlipRef = useRef<PageFlip | null>(null);
    const editorHandlesRef = useRef<Map<number, PageEditorHandle>>(new Map());
    const scaleRef = useRef(bookScale);
    const currentSpreadRef = useRef(currentSpreadIndex);
    const onSpreadChangeRef = useRef(onSpreadChange);

    useLayoutEffect(() => {
      scaleRef.current = bookScale;
      currentSpreadRef.current = currentSpreadIndex;
      onSpreadChangeRef.current = onSpreadChange;
    }, [bookScale, currentSpreadIndex, onSpreadChange]);

    const [pageDivMap, setPageDivMap] = useState<Map<string, HTMLDivElement>>(() => {
      const m = new Map<string, HTMLDivElement>();
      for (const p of pages) {
        m.set(p.id, createPageShell());
      }
      return m;
    });

    const [quillCursor, setQuillCursor] = useState({
      x: 120,
      y: 120,
      active: false,
      strokeTick: 0,
    });

    const pendingFocusRef = useRef<{
      pageNumber: number;
      blockIndex?: number;
      inlineOffset?: number;
      toEnd?: boolean;
    } | null>(null);

    // Keep detached HTMLDivElement shells synchronized with current pages
    useLayoutEffect(() => {
      const missing = pages.some((p) => !pageDivMap.has(p.id));
      const extra = Array.from(pageDivMap.keys()).some(
        (id) => !pages.some((p) => p.id === id)
      );
      if (!missing && !extra) return;

      let active = true;
      Promise.resolve().then(() => {
        if (!active) return;
        setPageDivMap((prev) => {
          const next = new Map<string, HTMLDivElement>();
          for (const p of pages) {
            next.set(p.id, prev.get(p.id) ?? createPageShell());
          }
          return next;
        });
      });
      return () => {
        active = false;
      };
    }, [pages, pageDivMap]);

    const orderedPageElements = useMemo(
      () =>
        pages
          .map((page) => {
            const el = pageDivMap.get(page.id);
            return el ? { page, el } : null;
          })
          .filter((x): x is { page: DiaryPageData; el: HTMLDivElement } => x !== null),
      [pages, pageDivMap]
    );

    const pageIdSignature = orderedPageElements.map((x) => x.page.id).join('|');
    const prevSignatureRef = useRef<string>('');

    const pageWidth = isPortrait ? PORTRAIT_BOOK_METRICS.pageWidth : BOOK_METRICS.pageWidth;
    const pageHeight = isPortrait ? PORTRAIT_BOOK_METRICS.pageHeight : BOOK_METRICS.pageHeight;

    // Initialize StPageFlip once on mount
    useEffect(() => {
      const mount = hostMountRef.current;
      if (!mount) return;

      // Inner block so PageFlip.destroy() removing block never destroys React's mount node
      const flipBlock = document.createElement('div');
      flipBlock.className = 'stf-book-root';
      mount.innerHTML = '';
      mount.appendChild(flipBlock);

      const pageFlip = new PageFlip(flipBlock, {
        width: pageWidth,
        height: pageHeight,
        size: 'fixed',
        minWidth: pageWidth,
        maxWidth: pageWidth,
        minHeight: pageHeight,
        maxHeight: pageHeight,
        showCover: false,
        usePortrait: isPortrait,
        startPage: currentSpreadRef.current,
        drawShadow: true,
        maxShadowOpacity: 0.48,
        flippingTime: 760,
        swipeDistance: 32,
        showPageCorners: true,
        disableFlipByClick: true,
        clickEventForward: true,
        useMouseEvents: true,
        mobileScrollSupport: false,
      });

      const initialItems = orderedPageElements.map((x) => x.el);
      pageFlip.loadFromHTML(initialItems);
      prevSignatureRef.current = pageIdSignature;

      // Patch UI mouse position calculation to account for responsive transform: scale(...)
      const pfAny = pageFlip as any;
      if (pfAny.ui && typeof pfAny.ui.getMousePos === 'function') {
        pfAny.ui.getMousePos = (clientX: number, clientY: number) => {
          const dist = pfAny.ui.getDistElement() as HTMLElement;
          const rect = dist.getBoundingClientRect();
          const s = scaleRef.current || 1;
          return {
            x: (clientX - rect.left) / s,
            y: (clientY - rect.top) / s,
          };
        };
      }

      // Fix StPageFlip bug in portrait mode where flipPrev hardcodes x=10 instead of rect.left+10
      // (without rect.left, isPointOnCorners rejects the click when disableFlipByClick is true)
      if (pfAny.flipController && typeof pfAny.flipController.flipPrev === 'function') {
        pfAny.flipController.flipPrev = (corner: 'top' | 'bottom' = 'top') => {
          const rect = pfAny.render?.getRect?.();
          if (!rect) return;
          pfAny.flipController.flip({
            x: rect.left + 10,
            y: corner === 'top' ? rect.top + 1 : rect.top + rect.height - 2,
          });
        };
      }

      pageFlip.on('flip', (evt: { data: number }) => {
        const nextIdx = isPortrait
          ? evt.data
          : evt.data % 2 === 0
            ? evt.data
            : evt.data - 1;
        onSpreadChangeRef.current(Math.max(0, nextIdx));

        const pending = pendingFocusRef.current;
        if (pending) {
          pendingFocusRef.current = null;
          window.setTimeout(() => {
            const handle = editorHandlesRef.current.get(pending.pageNumber);
            if (handle) {
              if (pending.toEnd) {
                handle.focusEnd();
              } else {
                handle.focusAt(pending.blockIndex ?? 0, pending.inlineOffset ?? 0);
              }
            }
          }, 40);
        }
      });

      pageFlipRef.current = pageFlip;

      return () => {
        pageFlipRef.current = null;
        pageFlip.destroy();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update StPageFlip synchronously on layout when pages are dynamically added/removed
    useLayoutEffect(() => {
      const pf = pageFlipRef.current;
      if (!pf) return;
      if (orderedPageElements.length !== pages.length) return;
      if (prevSignatureRef.current === pageIdSignature) return;
      prevSignatureRef.current = pageIdSignature;

      const items = orderedPageElements.map((x) => x.el);
      const savedIdx = pf.getCurrentPageIndex();
      pf.updateFromHtml(items);
      const safeIdx = savedIdx >= 0 && savedIdx < items.length ? savedIdx : 0;
      pf.turnToPage(safeIdx);
    }, [orderedPageElements, pageIdSignature, pages.length]);

    const applyPendingFocusOrDirect = useCallback(
      (pageNumber: number, blockIndex = 0, inlineOffset = 0, toEnd = false) => {
        const handle = editorHandlesRef.current.get(pageNumber);
        if (handle) {
          if (toEnd) {
            handle.focusEnd();
          } else {
            handle.focusAt(blockIndex, inlineOffset);
          }
        }
      },
      []
    );

    const triggerAdjacentFlip = useCallback(
      (direction: 'prev' | 'next', corner: 'top' | 'bottom' = 'bottom') => {
        const pf = pageFlipRef.current;
        if (!pf) return;
        const beforeIdx = pf.getCurrentPageIndex();
        if (direction === 'next') {
          if (beforeIdx >= pf.getPageCount() - 1) return;
          pf.flipNext(corner);
        } else {
          if (beforeIdx <= 0) return;
          pf.flipPrev(corner);
        }
        const pfAny = pf as any;
        if (pfAny.getState?.() === 'read' && pf.getCurrentPageIndex() === beforeIdx) {
          if (direction === 'next') {
            pf.turnToNextPage();
          } else {
            pf.turnToPrevPage();
          }
          const nextIdx = pf.getCurrentPageIndex();
          onSpreadChangeRef.current(
            isPortrait ? nextIdx : nextIdx % 2 === 0 ? nextIdx : Math.max(0, nextIdx - 1)
          );
        }
      },
      [isPortrait]
    );

    useImperativeHandle(
      ref,
      () => ({
        flipNext(corner = 'bottom') {
          triggerAdjacentFlip('next', corner);
        },
        flipPrev(corner = 'bottom') {
          triggerAdjacentFlip('prev', corner);
        },
        goToPage(pageNumber: number, animate = true) {
          const pf = pageFlipRef.current;
          if (!pf) return;
          const clampedPage = Math.max(1, Math.min(pageNumber, pages.length));
          const targetSpreadStart = isPortrait
            ? clampedPage - 1
            : clampedPage % 2 === 1
              ? clampedPage - 1
              : clampedPage - 2;
          const currentIdx = pf.getCurrentPageIndex();
          if (targetSpreadStart === currentIdx) return;

          if (animate && Math.abs(targetSpreadStart - currentIdx) <= 4) {
            pf.flip(targetSpreadStart, 'bottom');
          } else {
            pf.turnToPage(targetSpreadStart);
            onSpreadChangeRef.current(targetSpreadStart);
          }
        },
        focusPage(pageNumber: number, blockIndex = 0, inlineOffset = 0) {
          const pf = pageFlipRef.current;
          const targetIdx = pageNumber - 1;
          const targetSpreadStart = isPortrait
            ? targetIdx
            : pageNumber % 2 === 1
              ? pageNumber - 1
              : pageNumber - 2;

          if (pf && pf.getCurrentPageIndex() !== targetSpreadStart) {
            pendingFocusRef.current = { pageNumber, blockIndex, inlineOffset };
            if (targetSpreadStart > pf.getCurrentPageIndex()) {
              pf.flip(targetIdx, 'bottom');
            } else {
              pf.flip(targetSpreadStart, 'bottom');
            }
          } else {
            window.setTimeout(() => {
              applyPendingFocusOrDirect(pageNumber, blockIndex, inlineOffset, false);
            }, 15);
          }
        },
        focusPageEnd(pageNumber: number) {
          const pf = pageFlipRef.current;
          const targetSpreadStart = isPortrait
            ? pageNumber - 1
            : pageNumber % 2 === 1
              ? pageNumber - 1
              : pageNumber - 2;

          if (pf && pf.getCurrentPageIndex() !== targetSpreadStart) {
            pendingFocusRef.current = { pageNumber, toEnd: true };
            pf.flip(targetSpreadStart, 'bottom');
          } else {
            window.setTimeout(() => {
              applyPendingFocusOrDirect(pageNumber, 0, 0, true);
            }, 15);
          }
        },
        setDictationInterim(pageNumber: number, text: string) {
          editorHandlesRef.current.get(pageNumber)?.setDictationInterim(text);
        },
        appendDictatedText(pageNumber: number, text: string) {
          editorHandlesRef.current.get(pageNumber)?.appendDictatedText(text);
        },
        syncPageEditor(pageNumber: number, content: JSONContent) {
          editorHandlesRef.current.get(pageNumber)?.syncExternalContent(content);
        },
      }),
      [applyPendingFocusOrDirect, isPortrait, pages.length, triggerAdjacentFlip]
    );

    const handleCursorMove = useCallback(
      (info: {
        pageNumber: number;
        clientX: number;
        clientY: number;
        active: boolean;
        typed: boolean;
      }) => {
        if (!info.active || !spreadViewportRef.current) {
          setQuillCursor((prev) => (prev.active ? { ...prev, active: false } : prev));
          return;
        }
        const rect = spreadViewportRef.current.getBoundingClientRect();
        const s = scaleRef.current || 1;
        const x = (info.clientX - rect.left) / s;
        const y = (info.clientY - rect.top) / s;

        const maxQuillX = isPortrait ? pageWidth - 20 : BOOK_METRICS.pageWidth * 2 - 20;

        setQuillCursor((prev) => ({
          x: Math.max(24, Math.min(maxQuillX, x)),
          y: Math.max(40, Math.min(pageHeight - 36, y)),
          active: true,
          strokeTick: info.typed ? prev.strokeTick + 1 : prev.strokeTick,
        }));
      },
      [isPortrait, pageHeight, pageWidth, setQuillCursor]
    );

    const handleCornerFlip = useCallback(
      (direction: 'prev' | 'next', corner: 'top' | 'bottom') => {
        triggerAdjacentFlip(direction, corner);
      },
      [triggerAdjacentFlip]
    );

    // Visual paper stack thickness proportional to remaining pages left & right
    const leftThickness = Math.min(18, 4 + Math.floor(currentSpreadIndex / 2) * 3);
    const remainingSpreads = Math.max(0, Math.floor((pages.length - 2 - currentSpreadIndex) / 2));
    const rightThickness = Math.min(18, 4 + remainingSpreads * 3);

    return (
      <div
        className={`leather-book-outer ${isPortrait ? 'is-portrait-book' : ''}`}
        style={{
          transform: `scale(${bookScale})`,
        }}
      >
        {/* Vintage brown stitched leather cover & brass corner protectors */}
        <div className="leather-cover-board">
          <div className="leather-stitching" aria-hidden="true" />
          <div className="brass-corner brass-tl" aria-hidden="true" />
          <div className="brass-corner brass-tr" aria-hidden="true" />
          <div className="brass-corner brass-bl" aria-hidden="true" />
          <div className="brass-corner brass-br" aria-hidden="true" />

          {/* Thick visible layered paper edges left & right */}
          {!isPortrait && (
            <div
              className="paper-stack-edge paper-stack-left"
              style={{ width: `${leftThickness}px` }}
              aria-hidden="true"
            />
          )}
          <div
            className="paper-stack-edge paper-stack-right"
            style={{ width: `${rightThickness}px` }}
            aria-hidden="true"
          />

          {/* Central book binding spine shadow & stitched seam */}
          {!isPortrait && (
            <div className="book-central-spine" aria-hidden="true">
              <div className="spine-gutter-glow" />
            </div>
          )}

          {/* Open two-page spread stage */}
          <div ref={spreadViewportRef} className="book-spread-stage">
            <div ref={hostMountRef} className="stf-host-mount" />

            {/* Interactive Fountain Pen / Quill overlay aligned to cursor */}
            <InteractiveQuill
              visible={showQuill && writingMode === 'type' && !burnTarget}
              x={quillCursor.x}
              y={quillCursor.y}
              active={quillCursor.active}
              strokeTick={quillCursor.strokeTick}
              inkColor={inkColor}
              isDipping={isDippingInk}
            />

            {/* Realistic Fire & Ash Burn Overlay */}
            <BurnOverlay target={burnTarget} onComplete={onBurnComplete} />
          </div>
        </div>

        {/* Portals rendering each DiaryPage inside its StPageFlip DOM shell */}
        {orderedPageElements.map(({ page, el }) =>
            createPortal(
              <DiaryPage
                key={page.id}
                page={page}
                totalPages={pages.length}
                isPortrait={isPortrait}
                inkColor={inkColor}
                scriptMode={scriptMode}
                writingMode={writingMode}
                nibSize={nibSize}
                isActivePage={activePageNumber === page.pageNumber}
                stoppedAtPage={stoppedAtPage}
                voiceNotes={voiceNotes.filter((v) => v.pageId === page.id)}
                playingNoteId={playingNoteId}
                editorRef={(handle) => {
                  if (handle) {
                    editorHandlesRef.current.set(page.pageNumber, handle);
                  } else {
                    editorHandlesRef.current.delete(page.pageNumber);
                  }
                }}
                onChangeContent={onChangeContent}
                onOverflow={onOverflow}
                onFocusPage={onFocusPage}
                onCursorMove={handleCursorMove}
                onBackspaceAtStart={onBackspaceAtStart}
                onChangeStrokes={onChangeStrokes}
                onChangeImages={onChangeImages}
                onChangeStickyNotes={onChangeStickyNotes}
                onToggleBookmark={onToggleBookmark}
                onSetStoppedRibbon={onSetStoppedRibbon}
                onPlayVoiceNote={onPlayVoiceNote}
                onDeleteVoiceNote={onDeleteVoiceNote}
                onCornerFlip={handleCornerFlip}
              />,
              el,
              page.id
            )
          )}
      </div>
    );
  }
);
