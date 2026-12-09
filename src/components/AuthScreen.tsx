import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  KeyRound,
  Layers,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { AccountProfile, ColorMode } from '../types/portal';
import { apiFetch, setCsrfToken } from '../utils/api';
import { BrandMark } from './BrandMark';
import type { LegalSection } from './LegalModals';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdApi;
      };
    };
  }
}

interface AuthScreenProps {
  onSuccess: (account: AccountProfile) => void;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  verifyingToken: boolean;
  verifyError: string;
  onClearVerifyError: () => void;
  onVerifyToken: (token: string) => Promise<void>;
  resetToken: string | null;
  onClearResetToken: () => void;
  googleClientId: string;
  onOpenLegal?: (section: LegalSection) => void;
}

interface PendingVerificationState {
  email: string;
  deliveryMode: 'email' | 'preview';
  previewVerifyUrl?: string;
  message: string;
}

interface StepUpChallenge {
  id: string;
  prompt: string;
}

function extractVerifyTokenFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    return parsed.searchParams.get('verify_token');
  } catch {
    return null;
  }
}

async function safeParseJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

type AuthMode = 'login' | 'register' | 'forgot' | 'resend';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onSuccess,
  colorMode,
  onToggleColorMode,
  verifyingToken,
  verifyError,
  onClearVerifyError,
  onVerifyToken,
  resetToken,
  onClearResetToken,
  googleClientId,
  onOpenLegal,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [challenge, setChallenge] = useState<StepUpChallenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [googleScriptReady, setGoogleScriptReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.google?.accounts?.id)
  );
  const [googleScriptError, setGoogleScriptError] = useState(false);
  const [showGoogleSetupGuide, setShowGoogleSetupGuide] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [pendingVerification, setPendingVerification] =
    useState<PendingVerificationState | null>(null);

  const googleBtnHostRef = useRef<HTMLDivElement | null>(null);

  // Reset password state when ?reset_token=... is in URL
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  useEffect(() => {
    if (resetToken) {
      setError('');
      setInfoNotice('');
      setPendingVerification(null);
    }
  }, [resetToken]);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      if (!credential) {
        setError('Google did not return a sign-in credential.');
        return;
      }
      setError('');
      setInfoNotice('');
      onClearVerifyError();
      setGoogleSubmitting(true);
      try {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'google',
            credential,
            colorMode,
          }),
        });
        const data =
          (await safeParseJson<{
            authenticated?: boolean;
            csrfToken?: string;
            account?: AccountProfile;
            error?: string;
          }>(res)) || {};

        if (!res.ok || !data.authenticated || !data.account) {
          setError(data.error || `Google sign-in failed (HTTP ${res.status}).`);
          return;
        }
        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
        onSuccess(data.account);
      } catch {
        setError('Unable to reach authentication service for Google sign-in.');
      } finally {
        setGoogleSubmitting(false);
      }
    },
    [colorMode, onClearVerifyError, onSuccess]
  );

  useEffect(() => {
    if (!googleClientId) return;
    if (window.google?.accounts?.id) {
      setGoogleScriptReady(true);
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    const onLoad = () => {
      if (window.google?.accounts?.id) {
        setGoogleScriptReady(true);
        setGoogleScriptError(false);
      } else {
        setGoogleScriptError(true);
      }
    };
    const onErr = () => setGoogleScriptError(true);

    if (existing) {
      existing.addEventListener('load', onLoad);
      existing.addEventListener('error', onErr);
      return () => {
        existing.removeEventListener('load', onLoad);
        existing.removeEventListener('error', onErr);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onErr);
    document.head.appendChild(script);

    return () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onErr);
    };
  }, [googleClientId]);

  useEffect(() => {
    if (
      !googleClientId ||
      !googleScriptReady ||
      verifyingToken ||
      resetToken ||
      pendingVerification ||
      (mode !== 'login' && mode !== 'register')
    ) {
      return;
    }

    const host = googleBtnHostRef.current;
    const gId = window.google?.accounts?.id;
    if (!host || !gId) return;

    const render = () => {
      host.innerHTML = '';
      const width = Math.min(400, Math.max(240, host.clientWidth || 340));
      gId.initialize({
        client_id: googleClientId,
        callback: (resp) => {
          if (resp?.credential) {
            void handleGoogleCredential(resp.credential);
          }
        },
        ux_mode: 'popup',
        auto_select: false,
      });
      gId.renderButton(host, {
        theme: colorMode === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'center',
        width,
      });
    };

    render();
    window.addEventListener('resize', render);
    return () => window.removeEventListener('resize', render);
  }, [
    googleClientId,
    googleScriptReady,
    colorMode,
    mode,
    verifyingToken,
    resetToken,
    pendingVerification,
    handleGoogleCredential,
  ]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfoNotice('');
    setShowGoogleSetupGuide(false);
    setChallenge(null);
    setChallengeAnswer('');
    onClearVerifyError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoNotice('');
    onClearVerifyError();

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'request_password_reset', email: email.trim() }),
        });
        const data = (await safeParseJson<{ ok?: boolean; message?: string; error?: string }>(res)) || {};
        if (!res.ok) {
          setError(data.error || `Could not send reset email (HTTP ${res.status}).`);
          return;
        }
        setInfoNotice(
          data.message || 'If an account exists for that email, a password reset link has been sent.'
        );
      } catch {
        setError('Unable to reach authentication service.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'resend') {
      setSubmitting(true);
      try {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'resend_verification', email: email.trim() }),
        });
        const data =
          (await safeParseJson<{
            ok?: boolean;
            deliveryMode?: 'email' | 'preview';
            previewVerifyUrl?: string;
            message?: string;
            error?: string;
          }>(res)) || {};
        if (!res.ok) {
          setError(data.error || `Could not resend verification (HTTP ${res.status}).`);
          return;
        }
        if (data.deliveryMode === 'preview' && data.previewVerifyUrl) {
          setPendingVerification({
            email: email.trim(),
            deliveryMode: 'preview',
            previewVerifyUrl: data.previewVerifyUrl,
            message: data.message || 'Use the confirmation button below.',
          });
        } else {
          setInfoNotice(
            data.message ||
              'If an unverified account matches that email, a confirmation link has been sent.'
          );
        }
      } catch {
        setError('Unable to reach authentication service.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Display name must be at least 2 characters.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    if (mode === 'login' && challenge && !challengeAnswer.trim()) {
      setError('Enter the verification answer shown below.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: mode,
          email: email.trim(),
          password,
          ...(mode === 'register' ? { name: name.trim(), colorMode } : {}),
          ...(mode === 'login' && challenge
            ? { challengeId: challenge.id, challengeAnswer: challengeAnswer.trim() }
            : {}),
        }),
      });

      const data =
        (await safeParseJson<{
          authenticated?: boolean;
          csrfToken?: string;
          account?: AccountProfile;
          verificationRequired?: boolean;
          deliveryMode?: 'email' | 'preview';
          previewVerifyUrl?: string;
          email?: string;
          message?: string;
          error?: string;
          challenge?: StepUpChallenge;
        }>(response)) || {};

      if (data.challenge) {
        setChallenge(data.challenge);
        setChallengeAnswer('');
      }

      if (data.verificationRequired && data.email) {
        setPendingVerification({
          email: data.email,
          deliveryMode: data.deliveryMode || 'email',
          previewVerifyUrl: data.previewVerifyUrl,
          message:
            data.message ||
            'Check your email — if this address is eligible, a confirmation link has been sent.',
        });
        return;
      }

      if (!response.ok || !data.authenticated || !data.account) {
        setError(data.error || `Authentication failed (HTTP ${response.status}).`);
        return;
      }

      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      setChallenge(null);
      setChallengeAnswer('');
      onSuccess(data.account);
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken) return;
    setError('');
    setInfoNotice('');

    if (newResetPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_password',
          token: resetToken,
          newPassword: newResetPassword,
        }),
      });
      const data = (await safeParseJson<{ ok?: boolean; message?: string; error?: string }>(res)) || {};
      if (!res.ok || !data.ok) {
        setError(data.error || `Could not reset password (HTTP ${res.status}).`);
        return;
      }
      setNewResetPassword('');
      setConfirmResetPassword('');
      onClearResetToken();
      setMode('login');
      setInfoNotice(data.message || 'Password updated. Please sign in with your new password.');
    } catch {
      setError('Unable to reset password right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!pendingVerification?.email) return;
    setResending(true);
    setError('');
    setInfoNotice('');

    try {
      const res = await apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resend_verification',
          email: pendingVerification.email,
        }),
      });
      const data =
        (await safeParseJson<{
          ok?: boolean;
          deliveryMode?: 'email' | 'preview';
          previewVerifyUrl?: string;
          message?: string;
          error?: string;
        }>(res)) || {};

      if (!res.ok) {
        setError(data.error || `Could not resend verification email (HTTP ${res.status}).`);
        return;
      }

      setPendingVerification((prev) =>
        prev
          ? {
              ...prev,
              deliveryMode: data.deliveryMode || prev.deliveryMode,
              previewVerifyUrl: data.previewVerifyUrl || prev.previewVerifyUrl,
            }
          : prev
      );
      setInfoNotice(data.message || 'Verification email sent.');
    } catch {
      setError('Network error while resending email.');
    } finally {
      setResending(false);
    }
  };

  const handleClickPreviewConfirm = async () => {
    if (!pendingVerification?.previewVerifyUrl) return;
    const token = extractVerifyTokenFromUrl(pendingVerification.previewVerifyUrl);
    if (!token) {
      setError('Invalid verification link.');
      return;
    }
    await onVerifyToken(token);
  };

  const activeError = verifyError || error;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-900 dark:text-stone-100">
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-8 pt-6 flex items-center justify-between">
        <span className="font-display text-base font-semibold text-stone-900 dark:text-stone-50 inline-flex items-center gap-2.5">
          <BrandMark className="w-7 h-7 shrink-0" />
          <span>A-Level Desk</span>
        </span>
        <button
          type="button"
          onClick={onToggleColorMode}
          aria-label={`Switch to ${colorMode === 'light' ? 'dark' : 'light'} theme`}
          className="px-3 py-1.5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-lg text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-stone-400 dark:hover:border-stone-600 inline-flex items-center gap-1.5 cursor-pointer"
        >
          {colorMode === 'light' ? (
            <>
              <Moon className="w-3.5 h-3.5" />
              <span>Dark Theme</span>
            </>
          ) : (
            <>
              <Sun className="w-3.5 h-3.5" />
              <span>Light Theme</span>
            </>
          )}
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left: Editorial Archive Overview */}
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-mono tracking-widest uppercase text-stone-500 dark:text-stone-400">
              Cambridge AS &amp; A-Level · 9709 · 9702 · 9701 · 9700 · 9708 · 9609 · 9706 · 9618 · 9231
            </p>

            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-stone-900 dark:text-stone-50 leading-[1.12] text-balance">
              Your focused study desk for past papers, drills, and exam prep.
            </h1>

            <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 max-w-xl leading-relaxed">
              Sign in instantly with Google or register with your email to log paper scores, run timed MCQ sessions, assemble printable topical worksheets, and customize your workspace.
            </p>

            <div className="pt-4 border-t border-stone-200 dark:border-stone-800 divide-y divide-stone-200 dark:divide-stone-800">
              <div className="py-3.5 flex items-start gap-3.5">
                <BookOpenCheck className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Past Paper Ledger &amp; Auto-Grader
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Browse 2016–2026 variants, open papers in-app, and grade Paper 1 MCQs automatically.
                  </p>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3.5">
                <Layers className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Topical Worksheet Generator
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Filter questions by paper component and syllabus chapter with print-ready mark schemes.
                  </p>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3.5">
                <SlidersHorizontal className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Customizable Account &amp; Dark Theme
                  </h2>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Switch between Ink Dark and Paper Light, pick accent inks, and manage your exam countdown.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Clean Sign In / Register / Verification / Password Reset Panel */}
          <div className="lg:col-span-5 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl p-6 sm:p-8 shadow-sm">
            {verifyingToken ? (
              <div className="py-10 text-center space-y-3">
                <MailCheck className="w-8 h-8 text-[var(--accent-ink)] mx-auto" />
                <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                  Confirming your email...
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Validating your verification link and preparing your study desk.
                </p>
              </div>
            ) : resetToken ? (
              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                <div className="flex items-start gap-3 border-b border-stone-200 dark:border-stone-800 pb-4">
                  <KeyRound className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                      Set a new password
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Choose a strong password of at least 8 characters.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    New Password
                  </label>
                  <input
                    id="reset-new-password"
                    name="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="reset-confirm-password"
                    name="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmResetPassword}
                    onChange={(e) => setConfirmResetPassword(e.target.value)}
                    className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                  />
                </div>

                {activeError && (
                  <p
                    role="alert"
                    className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
                  >
                    {activeError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60 font-semibold text-sm rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{submitting ? 'Updating password...' : 'Save New Password'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClearResetToken();
                    switchMode('login');
                  }}
                  className="w-full py-2 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            ) : pendingVerification ? (
              <div className="space-y-5">
                <div className="flex items-start gap-3 border-b border-stone-200 dark:border-stone-800 pb-4">
                  <MailCheck className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                      Confirm your email
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 font-mono mt-0.5 break-all">
                      {pendingVerification.email}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                  {pendingVerification.message}
                </p>

                {pendingVerification.deliveryMode === 'preview' &&
                  pendingVerification.previewVerifyUrl && (
                    <div className="p-4 rounded-xl bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-200 dark:border-stone-800 space-y-3">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Verification Email Preview (No SMTP / Resend Key Set)
                      </p>
                      <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                        Click below to complete verification now. Configure{' '}
                        <code className="font-mono text-[var(--accent-ink)]">RESEND_API_KEY</code>{' '}
                        or Hostinger SMTP in{' '}
                        <code className="font-mono text-[var(--accent-ink)]">api/config.php</code>{' '}
                        to send emails directly to user inboxes.
                      </p>
                      <button
                        type="button"
                        onClick={handleClickPreviewConfirm}
                        className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 font-semibold text-xs rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Confirm Email Address</span>
                      </button>
                    </div>
                  )}

                {infoNotice && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
                    {infoNotice}
                  </p>
                )}

                {activeError && (
                  <p
                    role="alert"
                    className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
                  >
                    {activeError}
                  </p>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    disabled={resending}
                    onClick={handleResend}
                    className="w-full py-2.5 px-4 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-800 dark:text-stone-100 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                    <span>{resending ? 'Sending...' : 'Resend Verification Email'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingVerification(null);
                      switchMode('login');
                    }}
                    className="w-full py-2 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {(mode === 'login' || mode === 'register') && (
                  <div className="flex border-b border-stone-200 dark:border-stone-800 mb-6">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`flex-1 pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        mode === 'login'
                          ? 'border-[var(--accent-solid)] text-stone-900 dark:text-white'
                          : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className={`flex-1 pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                        mode === 'register'
                          ? 'border-[var(--accent-solid)] text-stone-900 dark:text-white'
                          : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                )}

                {(mode === 'forgot' || mode === 'resend') && (
                  <div className="border-b border-stone-200 dark:border-stone-800 pb-4 mb-5">
                    <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
                      {mode === 'forgot' ? 'Reset your password' : 'Resend verification email'}
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                      {mode === 'forgot'
                        ? 'Enter your verified email to receive a single-use 30-minute reset link.'
                        : 'Enter your registered email to receive a fresh confirmation link.'}
                    </p>
                  </div>
                )}

                {(mode === 'login' || mode === 'register') && (
                  <div className="mb-5 space-y-3">
                    {googleClientId ? (
                      <div className="space-y-2">
                        <div
                          ref={googleBtnHostRef}
                          className={`w-full min-h-[42px] flex items-center justify-center ${
                            googleSubmitting ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        />
                        {googleSubmitting && (
                          <p className="text-[11px] text-center text-stone-500 dark:text-stone-400">
                            Signing in with Google...
                          </p>
                        )}
                        {googleScriptError && (
                          <p className="text-[11px] text-center text-amber-700 dark:text-amber-300">
                            Google Sign-In could not load right now (check content blockers), or use email below.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() => setShowGoogleSetupGuide((v) => !v)}
                          className="w-full py-2.5 px-4 bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 hover:border-[var(--accent-solid)] text-stone-900 dark:text-stone-100 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                        >
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.23 1.16-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.05 21.2 7.21 24 12 24Z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.02 14.01A7.18 7.18 0 0 1 4.64 12c0-.7.12-1.38.38-2.01V6.85H1.01A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.01 5.15l4.01-3.14Z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.85c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.01 6.85l4.01 3.14C6 7.04 8.75 4.85 12 4.85Z"
                            />
                          </svg>
                          <span>Continue with Google</span>
                        </button>
                        {showGoogleSetupGuide && (
                          <div className="p-3.5 rounded-lg bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-200 dark:border-stone-800 text-[11px] text-stone-600 dark:text-stone-300 space-y-1.5 leading-relaxed">
                            <p className="font-semibold text-stone-900 dark:text-stone-100">
                              One-time Google Client ID setup:
                            </p>
                            <p>
                              1. In Google Cloud Console, create an <strong>OAuth 2.0 Client ID (Web application)</strong> and add{' '}
                              <code className="font-mono text-[var(--accent-ink)] break-all">
                                {typeof window !== 'undefined' ? window.location.origin : ''}
                              </code>{' '}
                              to <strong>Authorized JavaScript origins</strong>.
                            </p>
                            <p>
                              2. Paste the Client ID into{' '}
                              <code className="font-mono text-[var(--accent-ink)]">GOOGLE_CLIENT_ID</code> in{' '}
                              <code className="font-mono text-[var(--accent-ink)]">api/config.php</code> (Hostinger) or{' '}
                              <code className="font-mono text-[var(--accent-ink)]">.env</code>.
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-stone-200 dark:border-stone-800" />
                      <span className="shrink mx-3 text-[11px] font-mono uppercase tracking-wider text-stone-400">
                        or continue with email
                      </span>
                      <div className="flex-grow border-t border-stone-200 dark:border-stone-800" />
                    </div>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === 'register' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-name"
                        className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                      >
                        Display Name
                      </label>
                      <input
                        id="auth-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        placeholder="e.g. Zayd Zia"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                    >
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete={mode === 'login' ? 'username' : 'email'}
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                    />
                  </div>

                  {(mode === 'login' || mode === 'register') && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                      >
                        Password
                      </label>
                      <input
                        id="auth-password"
                        name="password"
                        type="password"
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        placeholder={
                          mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                      />
                    </div>
                  )}

                  {mode === 'register' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-confirm"
                        className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                      >
                        Confirm Password
                      </label>
                      <input
                        id="auth-confirm"
                        name="confirm-password"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                      />
                    </div>
                  )}

                  {mode === 'login' && challenge && (
                    <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>{challenge.prompt}</span>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Enter answer"
                        value={challengeAnswer}
                        onChange={(e) => setChallengeAnswer(e.target.value)}
                        className="w-full bg-white dark:bg-[#0D1015] border border-amber-300 dark:border-amber-700 text-sm rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
                      />
                    </div>
                  )}

                  {infoNotice && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
                      {infoNotice}
                    </p>
                  )}

                  {activeError && (
                    <p
                      role="alert"
                      className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2"
                    >
                      {activeError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-60 font-semibold text-sm rounded-lg transition-opacity inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {submitting
                        ? mode === 'register'
                          ? 'Creating account...'
                          : mode === 'forgot'
                          ? 'Sending reset link...'
                          : mode === 'resend'
                          ? 'Sending verification...'
                          : 'Signing in...'
                        : mode === 'register'
                        ? 'Create Account & Verify Email'
                        : mode === 'forgot'
                        ? 'Send Password Reset Link'
                        : mode === 'resend'
                        ? 'Send Verification Link'
                        : 'Sign In to Portal'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  {mode === 'login' && (
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-stone-500 hover:text-[var(--accent-ink)] cursor-pointer"
                      >
                        Forgot password?
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('resend')}
                        className="text-stone-500 hover:text-[var(--accent-ink)] cursor-pointer"
                      >
                        Resend verification email
                      </button>
                    </div>
                  )}

                  {(mode === 'forgot' || mode === 'resend') && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="w-full py-2 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Sign In</span>
                    </button>
                  )}
                </form>
              </>
            )}

            <p className="mt-5 pt-4 border-t border-stone-200 dark:border-stone-800 text-[11px] text-center text-stone-500 dark:text-stone-400 leading-relaxed">
              By continuing, you agree to our{' '}
              <button
                type="button"
                onClick={() => onOpenLegal?.('terms')}
                className="text-[var(--accent-ink)] hover:underline font-medium cursor-pointer"
              >
                Terms &amp; Conditions
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => onOpenLegal?.('privacy')}
                className="text-[var(--accent-ink)] hover:underline font-medium cursor-pointer"
              >
                Cookies &amp; Privacy Policy
              </button>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
