import { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import {
  changeDiaryPin,
  verifyDiaryPin,
  verifyPinChangeSecretWord,
} from '../lib/diaryLock';

interface DiaryLockModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: () => void;
}

export function DiaryLockModal({ open, onClose, onUnlocked }: DiaryLockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [changeMode, setChangeMode] = useState(false);
  const [secretWord, setSecretWord] = useState('');
  const [secretVerified, setSecretVerified] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const resetChangeFlow = () => {
    setSecretWord('');
    setSecretVerified(false);
    setNewPin('');
    setConfirmPin('');
    setChangeMode(false);
    setError(null);
  };

  const resetAndClose = () => {
    setPin('');
    setStatusMsg(null);
    resetChangeFlow();
    onClose();
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyDiaryPin(pin)) {
      setError('Incorrect PIN. Please try again.');
      setPin('');
      return;
    }
    setPin('');
    setError(null);
    setStatusMsg(null);
    onUnlocked();
  };

  const handleVerifySecretSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPinChangeSecretWord(secretWord)) {
      setError('Incorrect secret word. Only the diary owner can change the PIN.');
      setSecretWord('');
      return;
    }
    setError(null);
    setSecretVerified(true);
  };

  const handleChangePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = changeDiaryPin({ secretWord, newPin, confirmPin });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    resetChangeFlow();
    setStatusMsg('Diary PIN updated. Enter your new PIN to open.');
  };

  const modalTitle = !changeMode
    ? 'Unlock Leather Diary'
    : secretVerified
      ? 'Change Diary PIN'
      : 'Verify Secret Word';

  return (
    <div className="modal-backdrop" onClick={resetAndClose}>
      <div className="parchment-modal lock-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>
            {!changeMode ? (
              <Lock size={17} className="burn-title-icon" />
            ) : (
              <ShieldCheck size={17} className="burn-title-icon" />
            )}{' '}
            {modalTitle}
          </h2>
          <button
            type="button"
            className="icon-close-btn"
            onClick={resetAndClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {!changeMode ? (
          <form className="cloud-form" autoComplete="off" onSubmit={handleUnlockSubmit}>
            <p className="modal-subtitle">
              This diary is clasped shut. Enter your PIN to unlock and read or write pages.
            </p>
            <label>
              Diary PIN
              <input
                type="password"
                className="masked-pin-input"
                inputMode="numeric"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                required
                placeholder="••••••••"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError(null);
                }}
              />
            </label>

            {error && <p className="burn-password-error">{error}</p>}
            {statusMsg && <p className="cloud-status-msg">{statusMsg}</p>}

            <div className="cloud-btn-row">
              <button type="submit" className="primary-wax-btn">
                <Lock size={14} />
                <span>Unlock Diary</span>
              </button>
              <button
                type="button"
                className="link-btn subtle"
                onClick={() => {
                  setChangeMode(true);
                  setSecretVerified(false);
                  setSecretWord('');
                  setNewPin('');
                  setConfirmPin('');
                  setError(null);
                  setStatusMsg(null);
                }}
              >
                <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Change PIN
              </button>
            </div>
          </form>
        ) : !secretVerified ? (
          <form className="cloud-form" autoComplete="off" onSubmit={handleVerifySecretSubmit}>
            <p className="modal-subtitle">
              Enter your personal secret word to verify your identity before changing the diary PIN.
            </p>
            <label>
              Secret Word
              <input
                type="password"
                className="masked-pin-input"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                required
                placeholder="Enter secret word..."
                value={secretWord}
                onChange={(e) => {
                  setSecretWord(e.target.value);
                  if (error) setError(null);
                }}
              />
            </label>

            {error && <p className="burn-password-error">{error}</p>}

            <div className="cloud-btn-row">
              <button type="submit" className="primary-wax-btn">
                <ShieldCheck size={14} />
                <span>Verify Word</span>
              </button>
              <button type="button" className="brass-btn" onClick={resetChangeFlow}>
                Back
              </button>
            </div>
          </form>
        ) : (
          <form className="cloud-form" autoComplete="off" onSubmit={handleChangePinSubmit}>
            <p className="modal-subtitle">
              Secret word verified. Set a new PIN for opening the diary on this device.
            </p>
            <label>
              New PIN (4+ digits)
              <input
                type="password"
                className="masked-pin-input"
                inputMode="numeric"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                required
                minLength={4}
                placeholder="••••••••"
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value);
                  if (error) setError(null);
                }}
              />
            </label>
            <label>
              Confirm New PIN
              <input
                type="password"
                className="masked-pin-input"
                inputMode="numeric"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                required
                minLength={4}
                placeholder="••••••••"
                value={confirmPin}
                onChange={(e) => {
                  setConfirmPin(e.target.value);
                  if (error) setError(null);
                }}
              />
            </label>

            {error && <p className="burn-password-error">{error}</p>}

            <div className="cloud-btn-row">
              <button type="submit" className="primary-wax-btn">
                Save New PIN
              </button>
              <button type="button" className="brass-btn" onClick={resetChangeFlow}>
                Back
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
