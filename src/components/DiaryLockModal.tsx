import { useState } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';

interface DiaryLockModalProps {
  open: boolean;
  onClose: () => void;
  onUnlocked: () => void;
}

const DEFAULT_DIARY_PIN = '04102005';
const CUSTOM_PIN_KEY = 'vellum_diary_pin_v1';

function getActiveDiaryPin(): string {
  try {
    const saved = localStorage.getItem(CUSTOM_PIN_KEY);
    if (saved && saved.trim().length >= 4) {
      return saved.trim();
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_DIARY_PIN;
}

export function DiaryLockModal({ open, onClose, onUnlocked }: DiaryLockModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [changeMode, setChangeMode] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setPin('');
    setCurrentPin('');
    setNewPin('');
    setError(null);
    setStatusMsg(null);
    setChangeMode(false);
    onClose();
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim() !== getActiveDiaryPin()) {
      setError('Incorrect PIN. Please try again.');
      setPin('');
      return;
    }
    setPin('');
    setError(null);
    setStatusMsg(null);
    onUnlocked();
  };

  const handleChangePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPin.trim() !== getActiveDiaryPin()) {
      setError('Current PIN is incorrect.');
      return;
    }
    const trimmedNew = newPin.trim();
    if (trimmedNew.length < 4) {
      setError('New PIN must be at least 4 characters.');
      return;
    }
    try {
      localStorage.setItem(CUSTOM_PIN_KEY, trimmedNew);
    } catch {
      setError('Could not save new PIN in browser storage.');
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setError(null);
    setChangeMode(false);
    setStatusMsg('Diary PIN updated. Enter your new PIN to open.');
  };

  return (
    <div className="modal-backdrop" onClick={resetAndClose}>
      <div className="parchment-modal lock-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>
            <Lock size={17} className="burn-title-icon" />{' '}
            {changeMode ? 'Change Diary PIN' : 'Unlock Leather Diary'}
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
                  setError(null);
                  setStatusMsg(null);
                }}
              >
                <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Change PIN
              </button>
            </div>
          </form>
        ) : (
          <form className="cloud-form" autoComplete="off" onSubmit={handleChangePinSubmit}>
            <p className="modal-subtitle">
              Verify your current PIN to set a new PIN for opening the diary on this device.
            </p>
            <label>
              Current PIN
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
                value={currentPin}
                onChange={(e) => {
                  setCurrentPin(e.target.value);
                  if (error) setError(null);
                }}
              />
            </label>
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

            {error && <p className="burn-password-error">{error}</p>}

            <div className="cloud-btn-row">
              <button type="submit" className="primary-wax-btn">
                Save New PIN
              </button>
              <button
                type="button"
                className="brass-btn"
                onClick={() => {
                  setChangeMode(false);
                  setError(null);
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
