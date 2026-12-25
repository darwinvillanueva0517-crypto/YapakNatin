import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { cloudSyncService, type CloudSessionState } from '../services/cloudSync';

interface CloudSyncModalProps {
  session: CloudSessionState;
  onSessionUpdated: (next: CloudSessionState) => void;
  onSyncWorkspace: () => Promise<boolean>;
  onClose: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  session, onSessionUpdated, onSyncWorkspace, onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [authMode, setAuthMode] = useState<'magic' | 'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const mountedRef = useRef(true);
  const pairing = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.querySelector('button')?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!pairing.current) onClose();
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled, a[href]',
      )).filter((control) => control.getClientRects().length);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!dialog.contains(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const switchAuthMode = (mode: 'magic' | 'signin' | 'signup') => {
    if (busy) return;
    setAuthMode(mode);
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await cloudSyncService.signInWithGoogle();
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not start Google Sign-In.');
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (authMode !== 'magic' && !password) {
      setErrorMsg('Please enter your password.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (authMode === 'magic') {
        await cloudSyncService.signInWithMagicLink(email.trim());
        if (!mountedRef.current) return;
        setStatusMsg('Magic link sent! I-check ang email at i-tap ang link para mag-sign in.');
      } else if (authMode === 'signup') {
        await cloudSyncService.signUp(email.trim(), password);
        if (!mountedRef.current) return;
        setStatusMsg(
          'Account created! Kung may email confirmation sa Supabase, i-confirm muna o subukang mag-Sign In.',
        );
      } else {
        await cloudSyncService.signIn(email.trim(), password);
        const nextSession = await cloudSyncService.getSessionState();
        if (!mountedRef.current) return;
        onSessionUpdated(nextSession);
      }
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Hindi nakapag-connect sa Supabase.');
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleCreateCouple = async () => {
    if (busy) return;
    pairing.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { coupleId, inviteCode } = await cloudSyncService.createCoupleWorkspace();
      if (!mountedRef.current) return;
      onSessionUpdated({ ...session, coupleId, inviteCode });
      setStatusMsg(`Nabuo na! I-share ang code na ${inviteCode} sa partner mo.`);
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not create couple workspace.');
      }
    } finally {
      pairing.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleJoinCouple = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!inviteInput.trim()) {
      setErrorMsg('Please enter the invite code from your partner.');
      return;
    }
    pairing.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { coupleId, inviteCode } = await cloudSyncService.joinCoupleWorkspace(inviteInput.trim());
      if (!mountedRef.current) return;
      onSessionUpdated({ ...session, coupleId, inviteCode });
      setStatusMsg('Connected na sa scrapbook ng partner mo!');
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Invalid invite code.');
      }
    } finally {
      pairing.current = false;
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleManualSync = async () => {
    if (busy || !session.coupleId) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const synced = await onSyncWorkspace();
      if (!mountedRef.current) return;
      setStatusMsg(synced ? 'Na-sync na ang mga memory.' : 'May update pang hinihintay. Tingnan ang sync status sa Settings.');
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Sync failed.');
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await cloudSyncService.signOut();
      if (!mountedRef.current) return;
      onSessionUpdated({
        configured: session.configured,
        user: null,
        coupleId: null,
        inviteCode: null,
      });
      setStatusMsg('Signed out. Device scrapbook na ang bukas.');
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not sign out.');
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const copyCode = async () => {
    if (!session.inviteCode) return;
    try {
      await navigator.clipboard.writeText(session.inviteCode);
      if (!mountedRef.current) return;
      setCopiedCode(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) {
          setCopiedCode(false);
        }
      }, 2000);
    } catch {
      if (mountedRef.current) {
        setErrorMsg('Could not copy automatically. Please copy the invite code manually.');
      }
    }
  };

  return (
    <div className="absolute inset-0 z-[1250] bg-black/55 flex items-center justify-center p-3">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cloud-sync-title"
        className="w-full max-w-md rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl p-4 sm:p-5 text-[#382B22] animate-pop-in max-h-[92%] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EFE3CF]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                session.coupleId ? 'bg-[#E5F4EA] text-[#2F5233]' : 'bg-[#F4D38B] text-[#5A3E2B]'
              }`}
            >
              {session.configured ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 id="cloud-sync-title" className="font-display font-bold text-base">
                Couple Cloud Sync
              </h3>
              <p className="text-[11px] text-[#6E5A4B]">
                {!session.configured
                  ? 'Sa device na ito lang naka-save ang scrapbook.'
                  : session.coupleId
                    ? 'Shared scrapbook · tingnan ang partner sa Us'
                    : 'Mag-sign in para mag-sync sa parehong phone'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy && Boolean(session.user) && !session.coupleId}
            aria-label="Close cloud sync dialog"
            className="p-3 rounded-full hover:bg-black/5 text-[#6E5A4B] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!session.configured ? (
          <p className="mt-4 text-sm">
            Hindi pa available ang Cloud Sync. Gamitin ang Backup sa Settings para mag-download ng kopya.
          </p>
        ) : !session.user ? (
          <div className="mt-4 space-y-3.5">
            {import.meta.env.VITE_GOOGLE_SIGN_IN === 'true' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-xl bg-white border-2 border-[#D4BC96] hover:bg-[#FBF6EB] shadow-sm flex items-center justify-center gap-2.5 text-sm font-bold text-[#382B22] transition cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                    <path
                      fill="#34A853"
                      d="M3.5 7.4l3.2 2.3C7.6 7.9 9.6 6.6 12 6.6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.4 12 2.4 8.2 2.4 4.9 4.5 3.5 7.4z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M12 21.6c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-3.2 0-5.9-2.2-6.8-5.1l-3.2 2.5c1.5 3.7 5.1 6.3 10 6.3z"
                    />
                    <path
                      fill="#4285F4"
                      d="M21.2 12.2c0-.6-.1-1.2-.2-1.7H12v3.9h5.4c-.3 1.4-1.1 2.5-2.2 3.3l2.9 2.4c1.7-1.6 3.1-4.1 3.1-7.9z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
                <p className="text-[11px] text-center text-[#6E5A4B]">
                  Isang beses lang mag-sign in — naka-save na agad sa device mo.
                </p>

                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#6E5A4B]">
                  <div className="flex-1 h-px bg-[#EFE3CF]" />
                  <span>or via email</span>
                  <div className="flex-1 h-px bg-[#EFE3CF]" />
                </div>
              </>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <div
                role="tablist"
                aria-label="Sign in method"
                className="grid grid-cols-3 rounded-xl bg-[#F6EFE2] p-1 border border-[#D4BC96] gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'magic'}
                  disabled={busy}
                  onClick={() => switchAuthMode('magic')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                    authMode === 'magic' ? 'bg-white text-[#382B22] shadow-xs' : 'text-[#5A473A]'
                  }`}
                >
                  Magic Link
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signin'}
                  disabled={busy}
                  onClick={() => switchAuthMode('signin')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                    authMode === 'signin' ? 'bg-white text-[#382B22] shadow-xs' : 'text-[#5A473A]'
                  }`}
                >
                  Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  disabled={busy}
                  onClick={() => switchAuthMode('signup')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                    authMode === 'signup' ? 'bg-white text-[#382B22] shadow-xs' : 'text-[#5A473A]'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <label className="block text-xs font-bold text-[#5A473A]">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  placeholder="ikaw@email.com"
                  className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-[#9B4228]"
                />
              </label>

              {authMode !== 'magic' && (
                <label className="block text-xs font-bold text-[#5A473A]">
                  Password
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMsg(null);
                      setStatusMsg(null);
                    }}
                    placeholder="At least 6 characters"
                    className="mt-1 w-full rounded-xl border border-[#D4BC96] bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-[#9B4228]"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#A84D33] text-white font-bold text-sm shadow hover:brightness-105 cursor-pointer disabled:opacity-60"
              >
                {busy
                  ? 'Connecting...'
                  : authMode === 'magic'
                    ? 'Send 1-Tap Login Link'
                    : authMode === 'signin'
                      ? 'Sign In & Sync'
                      : 'Create Account'}
              </button>
            </form>
          </div>
        ) : !session.coupleId ? (
          <div className="mt-4 space-y-4">
            <div className="text-xs text-[#6E5A4B]">
              Signed in as <strong className="text-[#382B22] break-all">{session.user.email}</strong>
            </div>

            <p className="text-sm font-semibold text-[#633D2A]">
              Isa lang sa inyo ang gagawa ng scrapbook. Kung may code na ang partner mo, piliin ang Join.
            </p>
            <p className="text-xs">Hiwalay ang shared scrapbook. Para isama ang mga alaala sa device, mag-backup sa Settings bago mag-pair at mag-restore pagkatapos.</p>
            <form
              onSubmit={handleJoinCouple}
              className="rounded-xl bg-white border border-[#D4BC96] p-3.5 space-y-2"
            >
              <div className="text-xs font-bold flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#2F5233]" />
                <span>May Invite Code na mula kay Partner?</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Partner Invite Code"
                  value={inviteInput}
                  onChange={(e) => {
                    setInviteInput(e.target.value);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  placeholder="e.g. YAPAK-7K2M4RPQ"
                  className="flex-1 min-w-0 rounded-xl border border-[#D4BC96] px-3 py-1.5 text-base sm:text-xs uppercase font-bold outline-none focus:border-[#2F5233]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3.5 py-1.5 rounded-xl bg-[#2F5233] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  Join
                </button>
              </div>
            </form>

            <div className="rounded-xl bg-[#FBF6EB] border border-[#E5D7C3] p-3.5 space-y-2">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#9B4228]" />
                <span>Simulan ang Bagong Couple Scrapbook</span>
              </div>
              <p className="text-[11px] text-[#6E5A4B]">
                Bibigyan ka ng Invite Code na ipapasok ng partner mo sa phone niya.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Gumawa ng bagong shared scrapbook? Kung may invite code na ang partner mo, gamitin ang Join.')) void handleCreateCouple();
                }}
                disabled={busy || Boolean(inviteInput.trim())}
                className="w-full py-2 rounded-xl bg-[#A84D33] text-white text-xs font-bold cursor-pointer hover:brightness-105 disabled:opacity-60"
              >
                Create Private Couple Scrapbook
              </button>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={busy}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#5A473A] hover:text-[#382B22] cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5">
            <div className="rounded-xl bg-[#E5F4EA] border border-[#A9CBB7] p-3 text-xs text-[#1B311E]">
              <div className="font-bold break-all">Connected &amp; Private ({session.user.email})</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span>
                  Partner Invite Code:{' '}
                  <strong className="font-mono text-sm tracking-wider">
                    {session.inviteCode ?? 'ACTIVE'}
                  </strong>
                </span>
                {session.inviteCode && (
                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white text-[#2F5233] text-[11px] font-bold border border-[#A9CBB7] cursor-pointer shrink-0"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={busy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#2F5233] text-white text-xs font-bold cursor-pointer hover:brightness-110 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>Sync Now</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D4BC96] bg-[#F6EFE2] text-xs font-bold text-[#382B22] cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            <div className="text-[11px] text-[#6E5A4B] flex items-center gap-1">
              <KeyRound className="w-3 h-3 shrink-0" />
              <span>Private bucket + signed URLs keep your couple photos hidden from the public.</span>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 rounded-xl bg-[#FEF6E4] border border-[#E5B869] px-3 py-2 text-xs font-semibold text-[#5A3E2B]"
          >
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="mt-3 rounded-xl bg-[#FCE8E6] border border-[#E69E87] px-3 py-2 text-xs font-semibold text-[#8E2424]"
          >
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
};
