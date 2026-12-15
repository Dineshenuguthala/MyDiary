import { useEffect, useRef, useState } from 'react';
import { Feather, Lock, LockOpen } from 'lucide-react';
import { formatShortDate } from '../lib/dateUtils';

interface ClosedDiaryCoverProps {
  title: string;
  stoppedAtPage: number;
  totalPages: number;
  lastEntryDate?: string;
  bookScale: number;
  locked?: boolean;
  unlockTrigger?: number;
  onRequestUnlock?: () => void;
  onOpened: () => void;
}

export function ClosedDiaryCover({
  title,
  stoppedAtPage,
  totalPages,
  lastEntryDate,
  bookScale,
  locked = false,
  unlockTrigger = 0,
  onRequestUnlock,
  onOpened,
}: ClosedDiaryCoverProps) {
  const [isOpening, setIsOpening] = useState(false);
  const prevUnlockTriggerRef = useRef(unlockTrigger);
  const onOpenedRef = useRef(onOpened);

  useEffect(() => {
    onOpenedRef.current = onOpened;
  }, [onOpened]);

  useEffect(() => {
    if (unlockTrigger <= prevUnlockTriggerRef.current) {
      prevUnlockTriggerRef.current = unlockTrigger;
      return;
    }
    prevUnlockTriggerRef.current = unlockTrigger;
    setIsOpening(true);
    const id = window.setTimeout(() => {
      onOpenedRef.current();
    }, 640);
    return () => window.clearTimeout(id);
  }, [unlockTrigger]);

  const handleOpenClick = () => {
    if (isOpening) return;
    if (locked && onRequestUnlock) {
      onRequestUnlock();
      return;
    }
    setIsOpening(true);
    window.setTimeout(() => {
      onOpened();
    }, 640);
  };

  return (
    <div
      className="closed-book-stage"
      style={{ transform: `scale(${bookScale})` }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label="Open personal leather diary"
        className={`closed-diary-book ${isOpening ? 'is-opening' : ''}`}
        onClick={handleOpenClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenClick();
          }
        }}
      >
        {/* Right & bottom thick paper block edges visible under the closed leather cover */}
        <div className="closed-page-block-right" aria-hidden="true" />
        <div className="closed-page-block-bottom" aria-hidden="true" />

        {/* Peeking crimson silk reading ribbon tail (hidden while locked) */}
        {!locked && (
          <div className="closed-ribbon-tail" aria-hidden="true">
            <span>p.{stoppedAtPage}</span>
          </div>
        )}

        {/* Front Hardbound Leather Cover (rotates open in 3D on click) */}
        <div className="closed-front-cover">
          {/* Raised leather spine ribs along left edge */}
          <div className="closed-spine-hinge" aria-hidden="true">
            <span className="spine-rib" />
            <span className="spine-rib" />
            <span className="spine-rib" />
            <span className="spine-rib" />
            <span className="spine-rib" />
          </div>

          {/* Tooled gold-leaf decorative border & corner filigree */}
          <svg
            className="cover-gold-filigree"
            viewBox="0 0 540 720"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect
              x="38"
              y="26"
              width="474"
              height="668"
              rx="10"
              fill="none"
              stroke="rgba(214, 174, 96, 0.52)"
              strokeWidth="1.6"
            />
            <rect
              x="46"
              y="34"
              width="458"
              height="652"
              rx="7"
              fill="none"
              stroke="rgba(214, 174, 96, 0.28)"
              strokeWidth="0.9"
            />
            {/* Ornate gilded corner flourishes */}
            <path
              d="M 46 68 Q 46 34 80 34 M 46 48 Q 60 48 60 34 M 504 68 Q 504 34 470 34 M 504 48 Q 490 48 490 34 M 46 652 Q 46 686 80 686 M 46 672 Q 60 672 60 686 M 504 652 Q 504 686 470 686 M 504 672 Q 490 672 490 686"
              fill="none"
              stroke="rgba(222, 184, 108, 0.65)"
              strokeWidth="1.5"
            />
          </svg>

          {/* Brass corner protectors */}
          <div className="brass-corner brass-tl" aria-hidden="true" />
          <div className="brass-corner brass-tr" aria-hidden="true" />
          <div className="brass-corner brass-bl" aria-hidden="true" />
          <div className="brass-corner brass-br" aria-hidden="true" />

          {/* Unique Celestial & Quill Gold Crest */}
          <div className="cover-emblem-wrap">
            <svg
              className="cover-celestial-crest"
              width="136"
              height="136"
              viewBox="0 0 136 136"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="68"
                cy="68"
                r="58"
                stroke="rgba(224, 186, 110, 0.55)"
                strokeWidth="1.3"
                strokeDasharray="3 3"
              />
              <circle
                cx="68"
                cy="68"
                r="50"
                stroke="rgba(224, 186, 110, 0.72)"
                strokeWidth="1.2"
              />
              {/* Crescent moon & star */}
              <path
                d="M 60 30 A 26 26 0 1 0 92 68 A 20 20 0 1 1 60 30 Z"
                fill="rgba(224, 186, 110, 0.35)"
                stroke="#e2bc6e"
                strokeWidth="1.2"
              />
              <path
                d="M 88 38 L 90 44 L 96 46 L 90 48 L 88 54 L 86 48 L 80 46 L 86 44 Z"
                fill="#e2bc6e"
              />
              {/* Crossed quill silhouette */}
              <path
                d="M 38 96 C 50 74, 72 52, 98 40 C 90 58, 74 78, 46 96 Z"
                fill="rgba(224, 186, 110, 0.25)"
                stroke="#e2bc6e"
                strokeWidth="1.2"
              />
              <path
                d="M 34 102 L 95 43"
                stroke="#e8c87d"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
              {/* Botanical laurel arcs */}
              <path
                d="M 28 84 Q 36 108 68 112 Q 100 108 108 84"
                fill="none"
                stroke="rgba(224, 186, 110, 0.6)"
                strokeWidth="1.2"
              />
            </svg>

            {/* Inset Embossed Brass Title Cartouche */}
            <div className="cover-title-plate">
              <div className="cover-plate-eyebrow">Private Chronicle</div>
              <h1 className="cover-plate-title">{title}</h1>
              <div className="cover-plate-divider">
                <Feather size={13} />
              </div>
              {locked ? (
                <div className="cover-plate-meta">
                  <span>Locked • Enter PIN to open</span>
                </div>
              ) : (
                <>
                  <div className="cover-plate-meta">
                    <span>Stopped at Page {stoppedAtPage}</span>
                    <span>•</span>
                    <span>{totalPages} Leaves</span>
                  </div>
                  {lastEntryDate && (
                    <div className="cover-plate-date">
                      Last Entry: {formatShortDate(lastEntryDate)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Interactive Brass Clasp Latch on Right Fore-Edge */}
          <div className={`cover-brass-clasp ${isOpening ? 'is-unlatched' : ''}`}>
            <span className="clasp-rivet" />
            {locked && !isOpening ? (
              <Lock size={14} className="clasp-icon" />
            ) : (
              <LockOpen size={14} className="clasp-icon" />
            )}
            <span className="clasp-rivet" />
          </div>

          <div className="cover-open-prompt">
            <span>
              {locked
                ? 'Click cover & enter PIN to unclasp & open'
                : 'Click anywhere on the cover to unclasp & open'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
