import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Layers,
  MailCheck,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { AccountProfile, ColorMode } from '../types/portal';

interface AuthScreenProps {
  onSuccess: (account: AccountProfile, token: string) => void;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  verifyingToken: boolean;
  verifyError: string;
  onClearVerifyError: () => void;
  onVerifyToken: (token: string) => Promise<void>;
}

interface PendingVerificationState {
  email: string;
  deliveryMode: 'email' | 'preview';
  previewVerifyUrl?: string;
  message: string;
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

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onSuccess,
  colorMode,
  onToggleColorMode,
  verifyingToken,
  verifyError,
  onClearVerifyError,
  onVerifyToken,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [pendingVerification, setPendingVerification] =
    useState<PendingVerificationState | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoNotice('');
    onClearVerifyError();

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Display name must be at least 2 characters.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: mode,
          email: email.trim(),
          password,
          ...(mode === 'register' ? { name: name.trim(), colorMode } : {}),
        }),
      });

      const data =
        (await safeParseJson<{
          token?: string;
          account?: AccountProfile;
          verificationRequired?: boolean;
          needsVerification?: boolean;
          deliveryMode?: 'email' | 'preview';
          previewVerifyUrl?: string;
          email?: string;
          message?: string;
          error?: string;
        }>(response)) || {};

      if (data.verificationRequired && data.email) {
        setPendingVerification({
          email: data.email,
          deliveryMode: data.deliveryMode || 'email',
          previewVerifyUrl: data.previewVerifyUrl,
          message:
            data.message ||
            'Check your inbox and click Confirm Email Address to activate your account.',
        });
        return;
      }

      if (!response.ok || !data.token || !data.account) {
        if (data.needsVerification && data.email) {
          setPendingVerification({
            email: data.email,
            deliveryMode: 'email',
            message:
              data.error ||
              'Please confirm your email address using the button sent to your inbox.',
          });
          return;
        }
        setError(data.error || `Authentication failed (HTTP ${response.status}).`);
        return;
      }

      onSuccess(data.account, data.token);
    } catch {
      setError('Unable to reach authentication service.');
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
      const res = await fetch('/api/auth', {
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
        <span className="font-display text-base font-semibold text-stone-900 dark:text-stone-50">
          A-Level Desk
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
              Cambridge AS &amp; A-Level · 9701 · 9702 · 9709 · 9608
            </p>

            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-stone-900 dark:text-stone-50 leading-[1.12] text-balance">
              Your focused study desk for past papers, drills, and exam prep.
            </h1>

            <p className="text-sm sm:text-base text-stone-600 dark:text-stone-400 max-w-xl leading-relaxed">
              Register with your email and confirm via inbox link to log paper scores, run timed MCQ sessions, assemble printable topical worksheets, and customize your workspace.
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

          {/* Right: Clean Sign In / Register / Email Verification Panel */}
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
                        Click the button below to complete email verification right now. Add{' '}
                        <code className="font-mono text-[var(--accent-ink)]">RESEND_API_KEY</code>{' '}
                        or enable your host mail settings to deliver this button directly to user inboxes.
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
                      setError('');
                      setInfoNotice('');
                      setMode('login');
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
                <div className="flex border-b border-stone-200 dark:border-stone-800 mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      onClearVerifyError();
                    }}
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
                    onClick={() => {
                      setMode('register');
                      setError('');
                      onClearVerifyError();
                    }}
                    className={`flex-1 pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                      mode === 'register'
                        ? 'border-[var(--accent-solid)] text-stone-900 dark:text-white'
                        : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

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
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                    >
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                    />
                  </div>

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
                        type="password"
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-[var(--accent-solid)]"
                      />
                    </div>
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
                          ? 'Sending verification...'
                          : 'Signing in...'
                        : mode === 'register'
                        ? 'Create Account & Verify Email'
                        : 'Sign In to Portal'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
