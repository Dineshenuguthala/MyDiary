import { useEffect, useRef } from 'react';
import { Palette, X } from 'lucide-react';
import { downloadDriveImageAsDataUrl } from '../lib/googleDrive';
import { isSafeImageDataUrl } from '../lib/storage';
import { transliterateTenglishText } from '../lib/tenglishToTelugu';
import type {
  PageImageItem,
  PageStickyNote,
  ScriptMode,
  StickyTint,
} from '../types/diary';

interface PageAttachmentsLayerProps {
  pageNumber: number;
  images: PageImageItem[];
  stickyNotes: PageStickyNote[];
  scriptMode: ScriptMode;
  onChangeImages: (pageNumber: number, images: PageImageItem[]) => void;
  onChangeStickyNotes: (pageNumber: number, stickyNotes: PageStickyNote[]) => void;
}

const TINT_ORDER: StickyTint[] = ['parchment', 'sage', 'blush'];

export function PageAttachmentsLayer({
  pageNumber,
  images,
  stickyNotes,
  scriptMode,
  onChangeImages,
  onChangeStickyNotes,
}: PageAttachmentsLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const fetchingIdsRef = useRef<Set<string>>(new Set());
  const imagesRef = useRef(images);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  // Lazy-fetch photos stored in Google Drive /Photos/ when opened on a new device
  useEffect(() => {
    const missing = images.filter((img) => !img.dataUrl && img.driveFileId);
    if (missing.length === 0) return;

    let cancelled = false;
    for (const img of missing) {
      if (fetchingIdsRef.current.has(img.id) || !img.driveFileId) continue;
      fetchingIdsRef.current.add(img.id);
      downloadDriveImageAsDataUrl(img.driveFileId).then((url) => {
        if (cancelled || !url) return;
        const latest = imagesRef.current;
        onChangeImages(
          pageNumber,
          latest.map((item) => (item.id === img.id ? { ...item, dataUrl: url } : item))
        );
      });
    }

    return () => {
      cancelled = true;
    };
  }, [images, onChangeImages, pageNumber]);

  const dragStateRef = useRef<{
    kind: 'image' | 'sticky';
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    scale: number;
  } | null>(null);

  if (images.length === 0 && stickyNotes.length === 0) {
    return null;
  }

  const getLayerScale = () => {
    const el = layerRef.current;
    if (!el || el.offsetWidth === 0) return 1;
    return el.getBoundingClientRect().width / el.offsetWidth;
  };

  const beginDrag = (
    e: React.PointerEvent,
    kind: 'image' | 'sticky',
    id: string,
    origX: number,
    origY: number
  ) => {
    // Allow normal typing inside inputs/textareas/buttons
    const tag = (e.target as HTMLElement).tagName.toLowerCase();
    if (['input', 'textarea', 'button', 'svg', 'path'].includes(tag)) return;

    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    dragStateRef.current = {
      kind,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      scale: getLayerScale(),
    };
  };

  const moveDrag = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    e.stopPropagation();

    const dx = (e.clientX - drag.startClientX) / drag.scale;
    const dy = (e.clientY - drag.startClientY) / drag.scale;

    if (drag.kind === 'image') {
      const nextX = Math.max(8, Math.min(265, drag.origX + dx));
      const nextY = Math.max(8, Math.min(350, drag.origY + dy));
      onChangeImages(
        pageNumber,
        images.map((img) => (img.id === drag.id ? { ...img, x: nextX, y: nextY } : img))
      );
    } else {
      const nextX = Math.max(8, Math.min(260, drag.origX + dx));
      const nextY = Math.max(8, Math.min(370, drag.origY + dy));
      onChangeStickyNotes(
        pageNumber,
        stickyNotes.map((s) => (s.id === drag.id ? { ...s, x: nextX, y: nextY } : s))
      );
    }
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragStateRef.current) return;
    e.stopPropagation();
    dragStateRef.current = null;
  };

  const handleStickyTextChange = (id: string, rawVal: string) => {
    let nextText = rawVal;
    if (scriptMode === 'telugu' && /[\s.,!?;:\n]$/.test(rawVal)) {
      const trailing = rawVal.slice(-1);
      const body = rawVal.slice(0, -1);
      // Transliterate only the final Latin token before the separator
      nextText =
        body.replace(/([A-Za-z]+)$/, (w) => transliterateTenglishText(w)) + trailing;
    }

    onChangeStickyNotes(
      pageNumber,
      stickyNotes.map((s) =>
        s.id === id ? { ...s, text: nextText, updatedAt: new Date().toISOString() } : s
      )
    );
  };

  return (
    <div
      ref={layerRef}
      className="page-attachments-layer"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* Taped Photo Keepsakes */}
      {images.map((img) => (
        <figure
          key={img.id}
          className="page-photo-card"
          style={{
            left: `${img.x}px`,
            top: `${img.y}px`,
            width: `${img.width}px`,
            transform: `rotate(${img.rotation}deg)`,
          }}
          onPointerDown={(e) => beginDrag(e, 'image', img.id, img.x, img.y)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="washi-tape" aria-hidden="true" />
          <button
            type="button"
            className="attachment-remove-btn"
            title="Remove photo"
            aria-label="Remove photo"
            onClick={() =>
              onChangeImages(
                pageNumber,
                images.filter((x) => x.id !== img.id)
              )
            }
          >
            <X size={11} />
          </button>
          {img.dataUrl && isSafeImageDataUrl(img.dataUrl) ? (
            <img src={img.dataUrl} alt={img.caption || 'Diary photo'} draggable={false} />
          ) : (
            <div className="photo-loading-placeholder">Loading photo...</div>
          )}
          <input
            type="text"
            className="photo-caption-input"
            placeholder="Caption..."
            value={img.caption}
            onChange={(e) =>
              onChangeImages(
                pageNumber,
                images.map((x) => (x.id === img.id ? { ...x, caption: e.target.value } : x))
              )
            }
          />
        </figure>
      ))}

      {/* Stick Pages / Parchment Sticky Notes for Short Words */}
      {stickyNotes.map((note) => {
        const nextTint =
          TINT_ORDER[(TINT_ORDER.indexOf(note.tint) + 1) % TINT_ORDER.length];
        return (
          <div
            key={note.id}
            className={`page-sticky-slip tint-${note.tint}`}
            style={{
              left: `${note.x}px`,
              top: `${note.y}px`,
              transform: `rotate(${note.rotation}deg)`,
            }}
            onPointerDown={(e) => beginDrag(e, 'sticky', note.id, note.x, note.y)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div className="sticky-slip-header">
              <span className="sticky-pin" aria-hidden="true" />
              <span className="sticky-drag-hint">Note</span>
              <div className="sticky-actions">
                <button
                  type="button"
                  title="Change slip paper tint"
                  aria-label="Change sticky tint"
                  onClick={() =>
                    onChangeStickyNotes(
                      pageNumber,
                      stickyNotes.map((s) =>
                        s.id === note.id ? { ...s, tint: nextTint } : s
                      )
                    )
                  }
                >
                  <Palette size={10} />
                </button>
                <button
                  type="button"
                  title="Peel off sticky note"
                  aria-label="Remove sticky note"
                  onClick={() =>
                    onChangeStickyNotes(
                      pageNumber,
                      stickyNotes.filter((s) => s.id !== note.id)
                    )
                  }
                >
                  <X size={11} />
                </button>
              </div>
            </div>
            <textarea
              className="sticky-slip-textarea"
              placeholder={
                scriptMode === 'telugu'
                  ? 'Type Tenglish for Telugu...'
                  : 'Short words, quotes...'
              }
              value={note.text}
              onChange={(e) => handleStickyTextChange(note.id, e.target.value)}
            />
          </div>
        );
      })}
    </div>
  );
}
