import { useEffect, useRef, useState } from 'react';
import { Cloud, Download, ExternalLink, HardDrive, LogOut, RefreshCw, Upload, X } from 'lucide-react';
import {
  clearGoogleClientId,
  connectGoogleDrive,
  getGoogleClientId,
  getStoredGoogleSession,
  isServerOAuthConfigured,
  saveGoogleClientId,
  signOutGoogleDrive,
  startServerGoogleLogin,
} from '../lib/googleDrive';
import {
  clearSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  saveSupabaseConfig,
} from '../lib/supabase';

interface CloudSyncModalProps {
  open: boolean;
  isLocked?: boolean;
  googleEmail: string | null;
  driveFolderId: string | null;
  syncError: string | null;
  onClose: () => void;
  onSyncNow: () => Promise<void>;
  onGoogleConnected: (email: string | null) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
}

export function CloudSyncModal({
  open,
  isLocked = false,
  googleEmail,
  driveFolderId,
  syncError,
  onClose,
  onSyncNow,
  onGoogleConnected,
  onExportBackup,
  onImportBackup,
}: CloudSyncModalProps) {
  const [providerTab, setProviderTab] = useState<'drive' | 'supabase'>('drive');
  const [clientId, setClientId] = useState(() => getGoogleClientId() ?? '');
  const [hasClientId, setHasClientId] = useState(() => Boolean(getGoogleClientId()));

  const existingCfg = getSupabaseConfig();
  const [url, setUrl] = useState(existingCfg?.url ?? '');
  const [anonKey, setAnonKey] = useState(existingCfg?.anonKey ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [supabaseEmail, setSupabaseEmail] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSupabaseEmail(data.session?.user?.email ?? null);
    });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const activeDriveEmail = googleEmail ?? getStoredGoogleSession()?.email ?? null;
  const serverOAuth = isServerOAuthConfigured();

  const handleSaveGoogleClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim()) return;
    saveGoogleClientId(clientId);
    setHasClientId(true);
    setStatusMsg('Google Client ID saved. Click "Connect Gmail & Google Drive" below.');
  };

  const handleConnectGoogle = async () => {
    if (serverOAuth) {
      startServerGoogleLogin();
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const session = await connectGoogleDrive(true);
      await onGoogleConnected(session.email);
      setStatusMsg(`Connected to Google Drive (${session.email}) and synced!`);
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Could not connect Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await signOutGoogleDrive();
    await onGoogleConnected(null);
    setStatusMsg('Disconnected Google Drive. Local copy remains saved in your browser.');
  };

  const handleSaveSupabaseConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || !anonKey.trim()) return;
    saveSupabaseConfig(url, anonKey);
    setStatusMsg('Supabase project connected. Sign in below to sync.');
  };

  const handleSupabaseAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) {
      setStatusMsg('Enter your Supabase URL and anon key first.');
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = isSignUp
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });

      if (res.error) {
        setStatusMsg(res.error.message);
      } else if (res.data.user) {
        setSupabaseEmail(res.data.user.email ?? email);
        if (res.data.session) {
          await onSyncNow();
          setStatusMsg('Signed in & synced with Supabase.');
        } else {
          setStatusMsg('Check your email to confirm your account, then sign in.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSupabaseSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    setSupabaseEmail(null);
    setStatusMsg('Signed out of Supabase.');
  };

  const handleManualSync = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await onSyncNow();
      setStatusMsg('All pages, Telugu text, photos, stickies, and voice notes synced.');
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await onImportBackup(file);
      setStatusMsg('Diary restored from backup file.');
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Invalid backup file.');
    } finally {
      setBusy(false);
    }
  };

  const hasSupabaseClient = Boolean(getSupabaseClient());

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="parchment-modal" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2>
            <Cloud size={17} /> Cloud &amp; Google Drive Sync
          </h2>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-tabs">
          <button
            type="button"
            className={providerTab === 'drive' ? 'is-active' : ''}
            onClick={() => {
              setProviderTab('drive');
              setStatusMsg(null);
            }}
          >
            <HardDrive size={13} /> Google Drive (Gmail)
          </button>
          <button
            type="button"
            className={providerTab === 'supabase' ? 'is-active' : ''}
            onClick={() => {
              setProviderTab('supabase');
              setStatusMsg(null);
            }}
          >
            <Cloud size={13} /> Supabase
          </button>
        </div>

        {providerTab === 'drive' ? (
          <>
            <p className="modal-subtitle">
              Connect your Gmail account to store your entire diary (pages, Telugu text,
              photos, sticky notes, reading ribbon &amp; voice memos) inside your Google Drive
              folder <strong>Vellum &amp; Quill Diary</strong>.
            </p>

            {!serverOAuth && !hasClientId ? (
              <form className="cloud-form" onSubmit={handleSaveGoogleClient}>
                <p className="drive-setup-hint">
                  Paste your Google OAuth Web Client ID once for this browser (with{' '}
                  <code>{window.location.origin}</code> in Authorized JavaScript origins). On
                  Vercel, set <code>GOOGLE_CLIENT_ID</code> &amp;{' '}
                  <code>GOOGLE_CLIENT_SECRET</code> in Environment Variables and redeploy for
                  1-click permanent Google login.
                </p>
                <label>
                  Google OAuth Client ID
                  <input
                    type="text"
                    required
                    placeholder="1234567890-xxxxx.apps.googleusercontent.com"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                  />
                </label>
                <button type="submit" className="primary-wax-btn">
                  Save Client ID
                </button>
              </form>
            ) : !activeDriveEmail ? (
              <div className="cloud-connected-card">
                <p>
                  {serverOAuth
                    ? 'Sign in once with Google to stay permanently connected to your Google Drive.'
                    : 'Ready to link your Google Drive account.'}
                </p>
                <div className="cloud-btn-row">
                  <button
                    type="button"
                    className="primary-wax-btn"
                    onClick={handleConnectGoogle}
                    disabled={busy}
                  >
                    <HardDrive size={14} />
                    <span>
                      {busy
                        ? 'Connecting...'
                        : serverOAuth
                          ? 'Sign in with Google'
                          : 'Connect Gmail & Google Drive'}
                    </span>
                  </button>
                  {!serverOAuth && !import.meta.env.VITE_GOOGLE_CLIENT_ID && (
                    <button
                      type="button"
                      className="link-btn subtle"
                      onClick={() => {
                        clearGoogleClientId();
                        setHasClientId(false);
                      }}
                    >
                      Change Client ID
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="cloud-connected-card">
                <p>
                  Stored in Google Drive for <strong>{activeDriveEmail}</strong>
                  <br />
                  <small>Folder: My Drive / Vellum &amp; Quill Diary (diary-book.json)</small>
                </p>
                <div className="cloud-btn-row">
                  <button
                    type="button"
                    className="primary-wax-btn"
                    onClick={handleManualSync}
                    disabled={busy}
                  >
                    <RefreshCw size={14} className={busy ? 'spin' : ''} />
                    <span>{busy ? 'Syncing...' : 'Sync Drive Now'}</span>
                  </button>
                  {driveFolderId && (
                    <a
                      href={`https://drive.google.com/drive/folders/${driveFolderId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="brass-btn"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={14} />
                      <span>Open Folder</span>
                    </a>
                  )}
                  <button type="button" className="brass-btn" onClick={handleDisconnectGoogle}>
                    <LogOut size={14} />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            )}

            {!isLocked && (
              <div className="backup-divider-row">
                <span>Or save / restore a portable diary file for Drive:</span>
                <div className="cloud-btn-row">
                  <button type="button" className="brass-btn" onClick={onExportBackup}>
                    <Download size={13} />
                    <span>Export Diary (.json)</span>
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={handleImportPicked}
                  />
                  <button
                    type="button"
                    className="brass-btn"
                    onClick={() => importInputRef.current?.click()}
                  >
                    <Upload size={13} />
                    <span>Import Backup</span>
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="modal-subtitle">
              Optional Postgres &amp; Storage sync via Supabase across devices.
            </p>

            {!hasSupabaseClient && (
              <form className="cloud-form" onSubmit={handleSaveSupabaseConfig}>
                <label>
                  Supabase Project URL
                  <input
                    type="url"
                    required
                    placeholder="https://xxxxx.supabase.co"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </label>
                <label>
                  Supabase Anon Key
                  <input
                    type="password"
                    required
                    placeholder="eyJhbGci..."
                    value={anonKey}
                    onChange={(e) => setAnonKey(e.target.value)}
                  />
                </label>
                <button type="submit" className="primary-wax-btn">
                  Connect Supabase
                </button>
              </form>
            )}

            {hasSupabaseClient && !supabaseEmail && (
              <form className="cloud-form" onSubmit={handleSupabaseAuth}>
                <label>
                  Email
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                  />
                </label>
                <div className="cloud-btn-row">
                  <button type="submit" className="primary-wax-btn" disabled={busy}>
                    {busy ? 'Working...' : isSignUp ? 'Create Account' : 'Sign In & Sync'}
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setIsSignUp((v) => !v)}
                  >
                    {isSignUp ? 'Already have an account?' : 'Need an account?'}
                  </button>
                </div>
                {!import.meta.env.VITE_SUPABASE_URL && (
                  <button
                    type="button"
                    className="link-btn subtle"
                    onClick={() => {
                      clearSupabaseConfig();
                      setStatusMsg('Disconnected project config.');
                    }}
                  >
                    Change Supabase project
                  </button>
                )}
              </form>
            )}

            {hasSupabaseClient && supabaseEmail && (
              <div className="cloud-connected-card">
                <p>
                  Signed in as <strong>{supabaseEmail}</strong>
                </p>
                <div className="cloud-btn-row">
                  <button
                    type="button"
                    className="primary-wax-btn"
                    onClick={handleManualSync}
                    disabled={busy}
                  >
                    <RefreshCw size={14} className={busy ? 'spin' : ''} />
                    <span>{busy ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                  <button type="button" className="brass-btn" onClick={handleSupabaseSignOut}>
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {(statusMsg || syncError) && (
          <p className="cloud-status-msg">{statusMsg ?? syncError}</p>
        )}
      </div>
    </div>
  );
}
