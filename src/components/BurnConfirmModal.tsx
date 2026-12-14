import { Flame, X } from 'lucide-react';

interface BurnConfirmModalProps {
  open: boolean;
  activePageNumber: number;
  totalPages: number;
  onClose: () => void;
  onBurnPage: () => void;
  onBurnBook: () => void;
}

export function BurnConfirmModal({
  open,
  activePageNumber,
  totalPages,
  onClose,
  onBurnPage,
  onBurnBook,
}: BurnConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-modal burn-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>
            <Flame size={18} className="burn-title-icon" /> Burn &amp; Forget
          </h2>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="modal-subtitle">
          Burning destroys paper permanently. Any words, Telugu script, handwritten ink,
          attached photos, sticky notes, and voice memos will be erased and forgotten forever.
        </p>

        <div className="burn-choice-stack">
          <button
            type="button"
            className="burn-choice-btn"
            onClick={() => {
              onClose();
              onBurnPage();
            }}
          >
            <Flame size={16} />
            <div>
              <strong>Burn Page {activePageNumber}</strong>
              <span>
                {totalPages > 2
                  ? `Turns Page ${activePageNumber} to ash and removes its content permanently.`
                  : 'Turns this page to ash and forgets all writing on it.'}
              </span>
            </div>
          </button>

          <button
            type="button"
            className="burn-choice-btn is-danger"
            onClick={() => {
              onClose();
              onBurnBook();
            }}
          >
            <Flame size={16} />
            <div>
              <strong>Burn Entire Diary Book</strong>
              <span>
                Consumes every page, photo, sticky slip, and voice memo in flames, leaving a fresh blank diary.
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
