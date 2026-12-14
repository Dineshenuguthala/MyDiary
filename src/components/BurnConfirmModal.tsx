import { useState } from 'react';
import { Flame, Lock, X } from 'lucide-react';

interface BurnConfirmModalProps {
  open: boolean;
  activePageNumber: number;
  totalPages: number;
  onClose: () => void;
  onBurnPage: () => void;
  onBurnBook: () => void;
}

const BOOK_DELETE_PASSWORD = '05102005';

export function BurnConfirmModal({
  open,
  activePageNumber,
  totalPages,
  onClose,
  onBurnPage,
  onBurnBook,
}: BurnConfirmModalProps) {
  const [confirmBookStep, setConfirmBookStep] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setConfirmBookStep(false);
    setPassword('');
    setPasswordError(null);
    onClose();
  };

  const handleVerifyBookBurn = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim() !== BOOK_DELETE_PASSWORD) {
      setPasswordError('Incorrect password. Please try again.');
      return;
    }
    handleClose();
    onBurnBook();
  };

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <div className="parchment-modal burn-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>
            <Flame size={18} className="burn-title-icon" /> Burn &amp; Forget
          </h2>
          <button type="button" className="icon-close-btn" onClick={handleClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {!confirmBookStep ? (
          <>
            <p className="modal-subtitle">
              Burning destroys paper permanently. Any words, Telugu script, handwritten ink,
              attached photos, sticky notes, and voice memos will be erased from this device
              and Google Drive forever.
            </p>

            <div className="burn-choice-stack">
              <button
                type="button"
                className="burn-choice-btn"
                onClick={() => {
                  handleClose();
                  onBurnPage();
                }}
              >
                <Flame size={16} />
                <div>
                  <strong>Burn Page {activePageNumber}</strong>
                  <span>
                    {totalPages > 2
                      ? `Turns Page ${activePageNumber} to ash and deletes it from Google Drive permanently.`
                      : 'Turns this page to ash and deletes its content from Google Drive.'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="burn-choice-btn is-danger"
                onClick={() => {
                  setConfirmBookStep(true);
                  setPassword('');
                  setPasswordError(null);
                }}
              >
                <Lock size={16} />
                <div>
                  <strong>Burn Entire Diary Book</strong>
                  <span>
                    Requires password to wipe every page, photo, sticky slip, and voice memo
                    locally and in Google Drive.
                  </span>
                </div>
              </button>
            </div>
          </>
        ) : (
          <form className="cloud-form" onSubmit={handleVerifyBookBurn}>
            <p className="modal-subtitle">
              Enter the diary deletion password to permanently burn all pages locally and from
              Google Drive:
            </p>
            <label>
              Deletion Password
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                required
                placeholder="Enter password..."
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
              />
            </label>
            {passwordError && <p className="burn-password-error">{passwordError}</p>}
            <div className="cloud-btn-row">
              <button type="submit" className="primary-wax-btn">
                <Flame size={14} />
                <span>Confirm Burn Book</span>
              </button>
              <button
                type="button"
                className="brass-btn"
                onClick={() => {
                  setConfirmBookStep(false);
                  setPassword('');
                  setPasswordError(null);
                }}
              >
                Back
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
