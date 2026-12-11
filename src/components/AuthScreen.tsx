import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Layers,
  Mail,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Sun,
  Zap,
} from 'lucide-react';
import { SUBJECT_CATALOG } from '../data/subjects';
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

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  colorClass: string;
  barClass: string;
} {
  if (!pw) {
    return {
      score: 0,
      label: '',
      colorClass: 'text-[#5A5F58] dark:text-[#9C9F97]',
      barClass: 'bg-[#E4E2DA] dark:bg-[#2B2F2C]',
    };
  }
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) {
    return {
      score: 1,
      label: 'Weak',
      colorClass: 'text-[#B83232] dark:text-[#E57373]',
      barClass: 'bg-[#B83232] dark:bg-[#E57373]',
    };
  }
  if (score === 2) {
    return {
      score: 2,
      label: 'Fair',
      colorClass: 'text-[#B4690E] dark:text-[#E3A04F]',
      barClass: 'bg-[#B4690E] dark:bg-[#E3A04F]',
    };
  }
  if (score === 3) {
    return {
      score: 3,
      label: 'Good',
      colorClass: 'text-[#157A4B] dark:text-[#57C49B]',
      barClass: 'bg-[#157A4B] dark:bg-[#57C49B]',
    };
  }
  return {
    score: 4,
    label: 'Strong',
    colorClass: 'text-[#157A4B] dark:text-[#57C49B]',
    barClass: 'bg-[#157A4B] dark:bg-[#57C49B]',
  };
}

const PREVIEW_PAPERS = [
  {
    code: '9701_s24_qp_12',
    subjectCode: '9701',
    title: 'Chemistry · May/June 2024',
    meta: 'Paper 1 (Variant 2) · Multiple Choice',
    status: 'Paired MS · MCQ Key',
    isMcq: true,
  },
  {
    code: '9709_s24_qp_32',
    subjectCode: '9709',
    title: 'Mathematics · May/June 2024',
    meta: 'Paper 3 (Variant 2) · Pure 3',
    status: 'Paired MS · 75 marks',
    isMcq: false,
  },
  {
    code: '9702_w23_qp_12',
    subjectCode: '9702',
    title: 'Physics · Oct/Nov 2023',
    meta: 'Paper 1 (Variant 2) · Multiple Choice',
    status: 'Paired MS · MCQ Key',
    isMcq: true,
  },
  {
    code: '9708_m24_qp_22',
    subjectCode: '9708',
    title: 'Economics · Feb/Mar 2024',
    meta: 'Paper 2 (Variant 2) · Data Response',
    status: 'Paired MS · Examiner Report',
    isMcq: false,
  },
];

const PREVIEW_MCQ_SAMPLE = [
  {
    id: 'demo-q1',
    paperCode: '9701_s24_qp_12 · Q14',
    topic: 'Chemical Energetics',
    prompt:
      'Which enthalpy change corresponds to the standard enthalpy change of formation of ethanol, C2H5OH(l)?',
    options: [
      { key: 'A', text: '2C(g) + 6H(g) + O(g) -> C2H5OH(l)' },
      { key: 'B', text: '2C(s, graphite) + 3H2(g) + 1/2 O2(g) -> C2H5OH(l)' },
      { key: 'C', text: '2C(s, graphite) + 3H2(g) + O(g) -> C2H5OH(g)' },
      { key: 'D', text: '4C(s, graphite) + 6H2(g) + O2(g) -> 2C2H5OH(l)' },
    ],
    answer: 'B',
    explanation:
      'Standard enthalpy of formation forms 1 mole of compound from its elements in their standard states at 298 K and 101 kPa.',
  },
  {
    id: 'demo-q2',
    paperCode: '9702_w23_qp_12 · Q08',
    topic: 'Kinematics & Dynamics',
    prompt:
      'An object falls from rest in a uniform gravitational field with air resistance proportional to speed. How does its acceleration change?',
    options: [
      { key: 'A', text: 'Remains constant at g throughout the fall' },
      { key: 'B', text: 'Increases uniformly from zero to g' },
      { key: 'C', text: 'Decreases from g toward zero at terminal velocity' },
      { key: 'D', text: 'Drops immediately to zero upon release' },
    ],
    answer: 'C',
    explanation:
      'As speed rises, upward drag increases so resultant downward force (mg - kv) shrinks until acceleration reaches 0.',
  },
];

const PREVIEW_WORKSHEET_SAMPLE = [
  {
    topic: 'Energetics & Enthalpy',
    code: '9701_w22_qp_22 · Q2(b)',
    marks: 3,
    prompt:
      'Explain why the standard enthalpy change of combustion of propan-1-ol measured in a school calorimeter is less exothermic than the data booklet value.',
    scheme: [
      'M1: Heat loss to the surrounding air / beaker / copper calorimeter.',
      'M2: Incomplete combustion of propan-1-ol forming soot / CO.',
      'M3: Evaporation of volatile alcohol or non-standard conditions.',
    ],
  },
  {
    topic: 'Waves & Superposition',
    code: '9702_s23_qp_21 · Q5(a)',
    marks: 2,
    prompt:
      'State two conditions required for two progressive waves to form an observable stationary wave interference pattern.',
    scheme: [
      'M1: Waves must have the same frequency (and wavelength) and be coherent.',
      'M2: Waves must travel in opposite directions with similar/equal amplitude.',
    ],
  },
];

type AuthMode = 'login' | 'register' | 'forgot' | 'resend';
type PreviewTab = 'ledger' | 'mcq' | 'worksheet';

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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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

  const [touched, setTouched] = useState<{
    name?: boolean;
    email?: boolean;
    confirm?: boolean;
  }>({});

  const googleBtnHostRef = useRef<HTMLDivElement | null>(null);

  // Reset password state when ?reset_token=... is in URL
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Landing showcase state
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [selectedSubjectCode, setSelectedSubjectCode] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'mcq'>('all');
  const [starredPreviewCodes, setStarredPreviewCodes] = useState<string[]>(['9701_s24_qp_12']);
  const [activePreviewPaper, setActivePreviewPaper] = useState<string>('9701_s24_qp_12');
  const [demoMcqAnswers, setDemoMcqAnswers] = useState<Record<string, string>>({});
  const [demoTopicIdx, setDemoTopicIdx] = useState(0);
  const [demoShowMs, setDemoShowMs] = useState(true);
  const [supportOpen, setSupportOpen] = useState(false);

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
    setTouched({});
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
  const passwordStrength = useMemo(() => getPasswordStrength(password), [password]);

  const emailInvalidHint =
    touched.email && email.trim().length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? 'Enter a valid email address.'
      : '';
  const nameInvalidHint =
    mode === 'register' && touched.name && name.trim().length > 0 && name.trim().length < 2
      ? 'Display name should be at least 2 characters.'
      : '';
  const confirmMismatchHint =
    mode === 'register' &&
    (touched.confirm || confirmPassword.length > 0) &&
    confirmPassword.length > 0 &&
    password !== confirmPassword
      ? 'Passwords do not match yet.'
      : '';

  const coreSubjects = useMemo(
    () => SUBJECT_CATALOG.filter((s) => showAllSubjects || s.code !== '9608'),
    [showAllSubjects]
  );

  const visiblePreviewPapers = useMemo(() => {
    return PREVIEW_PAPERS.filter((item) => {
      if (ledgerFilter === 'mcq' && !item.isMcq) return false;
      if (selectedSubjectCode && item.subjectCode !== selectedSubjectCode) {
        return true;
      }
      return true;
    }).sort((a, b) => {
      if (!selectedSubjectCode) return 0;
      if (a.subjectCode === selectedSubjectCode && b.subjectCode !== selectedSubjectCode) return -1;
      if (b.subjectCode === selectedSubjectCode && a.subjectCode !== selectedSubjectCode) return 1;
      return 0;
    });
  }, [ledgerFilter, selectedSubjectCode]);

  const demoMcqAnswered = Object.keys(demoMcqAnswers).length;
  const demoMcqScore = PREVIEW_MCQ_SAMPLE.filter(
    (q) => demoMcqAnswers[q.id] === q.answer
  ).length;

  const inputBaseClass =
    'w-full bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[15px] rounded-lg px-3.5 py-2.5 text-[#1E211E] dark:text-[#ECEBE6] placeholder-[#7B8077] dark:placeholder-[#7A7E75] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/35 focus:border-[var(--accent-solid)] transition-colors';

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] dark:bg-[#141615] text-[#1E211E] dark:text-[#ECEBE6]">
      {/* Sticky Single-Row Editorial Top Navigation (64px) */}
      <header className="sticky top-0 z-40 h-16 bg-[#F6F5F0]/90 dark:bg-[#141615]/90 backdrop-blur-md border-b border-[#E4E2DA] dark:border-[#2B2F2C]">
        <div className="max-w-6xl h-full mx-auto px-4 sm:px-8 flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-semibold tracking-tight text-[#1E211E] dark:text-[#ECEBE6] inline-flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded-md"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <span>A-Level Desk</span>
          </a>

          <nav aria-label="Landing sections" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A5F58] dark:text-[#9C9F97]">
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1 py-0.5"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('subjects')}
              className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1 py-0.5"
            >
              Subjects
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('preview')}
              className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1 py-0.5"
            >
              Preview
            </button>
          </nav>

          <button
            type="button"
            onClick={onToggleColorMode}
            aria-label={`Switch to ${colorMode === 'light' ? 'Ink Dark' : 'Paper Light'} theme`}
            className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-lg text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)] inline-flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 shrink-0"
          >
            {colorMode === 'light' ? (
              <>
                <Moon className="w-3.5 h-3.5 text-[#5A5F58]" />
                <span>Ink Dark</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-[#57C49B]" />
                <span>Paper Light</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1">
        {/* Above-the-Fold Split Hero */}
        <section className="max-w-6xl mx-auto px-4 sm:px-8 pt-10 pb-14 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Left Column: Editorial Overview + Feature Rows + Scannable Subjects */}
            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-4">
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#5A5F58] dark:text-[#9C9F97]">
                  Cambridge AS &amp; A-Level · 2016–2026 Archive
                </p>

                <h1 className="font-display text-3xl sm:text-5xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] leading-[1.12] text-balance">
                  Quiet Cambridge past-paper practice, built for real focus.
                </h1>

                <p className="text-[15px] sm:text-base text-[#5A5F58] dark:text-[#9C9F97] max-w-xl leading-[1.6]">
                  Practice past papers side-by-side with official mark schemes, auto-grade Paper 1 MCQs, and assemble printable topical worksheets across AS &amp; A2 — free from visual glare.
                </p>
              </div>

              {/* 3 Quiet Feature Rows */}
              <div id="features" className="scroll-mt-24 border-y border-[#E4E2DA] dark:border-[#2B2F2C] divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
                <div className="py-4 flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--accent-wash)] text-[var(--accent-ink)] flex items-center justify-center shrink-0 mt-0.5">
                    <BookOpenCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                      Past Paper Ledger &amp; Auto-Grader
                    </h2>
                    <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 leading-relaxed">
                      Open question papers alongside mark schemes in split view, log personal bests, and grade Paper 1 MCQs automatically.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--accent-wash)] text-[var(--accent-ink)] flex items-center justify-center shrink-0 mt-0.5">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                      Topical Worksheet Builder
                    </h2>
                    <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 leading-relaxed">
                      Filter real exam questions by syllabus chapter and paper component with clean printable mark scheme sheets.
                    </p>
                  </div>
                </div>

                <div className="py-4 flex items-start gap-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--accent-wash)] text-[var(--accent-ink)] flex items-center justify-center shrink-0 mt-0.5">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                      Paper Light &amp; Ink Dark Study Modes
                    </h2>
                    <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97] mt-0.5 leading-relaxed">
                      Designed for three-hour revision sessions with warm paper alabaster, low-strain night charcoal, and exam countdown tracking.
                    </p>
                  </div>
                </div>
              </div>

              {/* Scannable Syllabus Grid (No Candy Pills, Full Names + Codes) */}
              <div id="subjects" className="scroll-mt-24 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                    Supported Cambridge Syllabuses
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllSubjects((s) => !s)}
                    className="text-xs font-medium text-[var(--accent-ink)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1"
                  >
                    {showAllSubjects ? 'Hide legacy (9608)' : '+ Show legacy 9608'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] bg-[#FFFFFF] dark:bg-[#1B1E1C] overflow-hidden divide-y sm:divide-y-0 sm:gap-px sm:bg-[#E4E2DA] sm:dark:bg-[#2B2F2C]">
                  {coreSubjects.map((spec) => {
                    const isSelected = selectedSubjectCode === spec.code;
                    return (
                      <button
                        key={spec.code}
                        type="button"
                        onClick={() => {
                          setSelectedSubjectCode(isSelected ? null : spec.code);
                          setPreviewTab('ledger');
                        }}
                        className={`text-left px-3.5 py-2.5 flex items-baseline gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-solid)] ${
                          isSelected
                            ? 'bg-[var(--accent-wash)] text-[#1E211E] dark:text-[#ECEBE6]'
                            : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] hover:bg-[#FAF9F5] dark:hover:bg-[#222623]'
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-ink)] shrink-0">
                          {spec.code}
                        </span>
                        <span className="text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6] truncate">
                          {spec.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {selectedSubjectCode && (
                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                    Highlighting <span className="font-mono font-semibold text-[var(--accent-ink)]">{selectedSubjectCode}</span> in the preview below.{' '}
                    <button
                      type="button"
                      onClick={() => scrollToSection('preview')}
                      className="font-medium text-[var(--accent-ink)] hover:underline cursor-pointer"
                    >
                      Jump to preview
                    </button>
                  </p>
                )}
              </div>
            </div>

            {/* Right Column: Polished Auth Card */}
            <div className="lg:col-span-5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] p-6 sm:p-8 shadow-[0_2px_8px_rgba(24,24,21,0.04)]">
              {verifyingToken ? (
                <div className="py-10 text-center space-y-3">
                  <MailCheck className="w-8 h-8 text-[var(--accent-ink)] mx-auto" />
                  <h2 className="font-display text-lg font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                    Confirming your email...
                  </h2>
                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                    Validating your verification link and preparing your study desk.
                  </p>
                </div>
              ) : resetToken ? (
                <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                  <div className="flex items-start gap-3 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4">
                    <KeyRound className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                        Set a new password
                      </h2>
                      <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">
                        Choose a strong password of at least 8 characters.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="reset-new-password"
                        name="new-password"
                        type={showResetPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                        value={newResetPassword}
                        onChange={(e) => setNewResetPassword(e.target.value)}
                        className={`${inputBaseClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((s) => !s)}
                        aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 cursor-pointer"
                      >
                        {showResetPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
                    >
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        id="reset-confirm-password"
                        name="confirm-new-password"
                        type={showResetConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder="Re-enter password"
                        value={confirmResetPassword}
                        onChange={(e) => setConfirmResetPassword(e.target.value)}
                        className={`${inputBaseClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm((s) => !s)}
                        aria-label={showResetConfirm ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 cursor-pointer"
                      >
                        {showResetConfirm ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {activeError && (
                    <p
                      role="alert"
                      className="text-xs text-[#B83232] dark:text-[#F28B82] bg-[#FDF2F2] dark:bg-[#2A1515] border border-[#EBCBCB] dark:border-[#5C2929] rounded-lg px-3 py-2"
                    >
                      {activeError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-60 font-semibold text-sm rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/50"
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
                    className="w-full py-2 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                </form>
              ) : pendingVerification ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-3 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4">
                    <MailCheck className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                        Confirm your email
                      </h2>
                      <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] font-mono mt-0.5 break-all">
                        {pendingVerification.email}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
                    {pendingVerification.message}
                  </p>

                  {pendingVerification.deliveryMode === 'preview' &&
                    pendingVerification.previewVerifyUrl && (
                      <div className="p-4 rounded-lg bg-[#EDEBE4]/60 dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] space-y-3">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
                          Verification Email Preview (No SMTP / Resend Key Set)
                        </p>
                        <p className="text-xs text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed">
                          Click below to complete verification now. Configure{' '}
                          <code className="font-mono text-[var(--accent-ink)]">RESEND_API_KEY</code>{' '}
                          or Hostinger SMTP in{' '}
                          <code className="font-mono text-[var(--accent-ink)]">api/config.php</code>{' '}
                          to send emails directly to user inboxes.
                        </p>
                        <button
                          type="button"
                          onClick={handleClickPreviewConfirm}
                          className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95 font-semibold text-xs rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Confirm Email Address</span>
                        </button>
                      </div>
                    )}

                  {infoNotice && (
                    <p className="text-xs text-[#157A4B] dark:text-[#57C49B] bg-[#E7F1EC] dark:bg-[#13261E] border border-[#C3DEC9] dark:border-[#24493A] rounded-lg px-3 py-2">
                      {infoNotice}
                    </p>
                  )}

                  {activeError && (
                    <p
                      role="alert"
                      className="text-xs text-[#B83232] dark:text-[#F28B82] bg-[#FDF2F2] dark:bg-[#2A1515] border border-[#EBCBCB] dark:border-[#5C2929] rounded-lg px-3 py-2"
                    >
                      {activeError}
                    </p>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      disabled={resending}
                      onClick={handleResend}
                      className="w-full py-2.5 px-4 bg-[#EDEBE4]/70 dark:bg-[#232724] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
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
                      className="w-full py-2 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Sign In</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {(mode === 'login' || mode === 'register') && (
                    <div
                      role="tablist"
                      aria-label="Account mode"
                      className="grid grid-cols-2 p-1 rounded-lg bg-[#EDEBE4] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] mb-6"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'login'}
                        onClick={() => switchMode('login')}
                        className={`py-2 text-sm font-semibold rounded-md transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 ${
                          mode === 'login'
                            ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] shadow-xs'
                            : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'register'}
                        onClick={() => switchMode('register')}
                        className={`py-2 text-sm font-semibold rounded-md transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 ${
                          mode === 'register'
                            ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] shadow-xs'
                            : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                        }`}
                      >
                        Create Account
                      </button>
                    </div>
                  )}

                  {(mode === 'forgot' || mode === 'resend') && (
                    <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-4 mb-5">
                      <h2 className="font-display text-lg font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                        {mode === 'forgot' ? 'Reset your password' : 'Resend verification email'}
                      </h2>
                      <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-1">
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
                            <p className="text-[11px] text-center text-[#5A5F58] dark:text-[#9C9F97]">
                              Signing in with Google...
                            </p>
                          )}
                          {googleScriptError && (
                            <p className="text-[11px] text-center text-[#B4690E] dark:text-[#E3A04F]">
                              Google Sign-In could not load right now (check content blockers), or use email below.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <button
                            type="button"
                            onClick={() => setShowGoogleSetupGuide((v) => !v)}
                            className="w-full py-2.5 px-4 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40"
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
                            <div className="p-3.5 rounded-lg bg-[#EDEBE4]/60 dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] text-[11px] text-[#5A5F58] dark:text-[#9C9F97] space-y-1.5 leading-relaxed">
                              <p className="font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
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
                        <div className="flex-grow border-t border-[#E4E2DA] dark:border-[#2B2F2C]" />
                        <span className="shrink mx-3 text-[11px] font-mono uppercase tracking-wider text-[#7A7E75] dark:text-[#7D827A]">
                          or continue with email
                        </span>
                        <div className="flex-grow border-t border-[#E4E2DA] dark:border-[#2B2F2C]" />
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    {mode === 'register' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-name"
                          className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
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
                          onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                          className={inputBaseClass}
                        />
                        {nameInvalidHint && (
                          <p className="text-[11px] text-[#B83232] dark:text-[#E57373]">
                            {nameInvalidHint}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-email"
                        className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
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
                        onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                        className={inputBaseClass}
                      />
                      {emailInvalidHint && (
                        <p className="text-[11px] text-[#B83232] dark:text-[#E57373]">
                          {emailInvalidHint}
                        </p>
                      )}
                    </div>

                    {(mode === 'login' || mode === 'register') && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                            placeholder={
                              mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'
                            }
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={`${inputBaseClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((s) => !s)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {mode === 'register' && password.length > 0 && (
                          <div className="pt-1 space-y-1">
                            <div className="grid grid-cols-4 gap-1.5">
                              {[1, 2, 3, 4].map((step) => (
                                <div
                                  key={step}
                                  className={`h-1 rounded-full transition-colors ${
                                    passwordStrength.score >= step
                                      ? passwordStrength.barClass
                                      : 'bg-[#E4E2DA] dark:bg-[#2B2F2C]'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#5A5F58] dark:text-[#9C9F97]">
                                {password.length < 8
                                  ? `${8 - password.length} more character${8 - password.length === 1 ? '' : 's'} required`
                                  : 'Length requirement met'}
                              </span>
                              <span className={`font-medium ${passwordStrength.colorClass}`}>
                                {passwordStrength.label}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {mode === 'register' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-confirm"
                          className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]"
                        >
                          Confirm Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-confirm"
                            name="confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Re-enter password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
                            className={`${inputBaseClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((s) => !s)}
                            aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 cursor-pointer"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {confirmMismatchHint ? (
                          <p className="text-[11px] text-[#B83232] dark:text-[#E57373]">
                            {confirmMismatchHint}
                          </p>
                        ) : (
                          confirmPassword.length >= 8 &&
                          password === confirmPassword && (
                            <p className="text-[11px] text-[#157A4B] dark:text-[#57C49B] inline-flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Passwords match</span>
                            </p>
                          )
                        )}
                      </div>
                    )}

                    {mode === 'login' && challenge && (
                      <div className="p-3.5 rounded-lg bg-[#FDF8EE] dark:bg-[#281F12] border border-[#EAD4B0] dark:border-[#594322] space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#B4690E] dark:text-[#E3A04F]">
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span>{challenge.prompt}</span>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="Enter answer"
                          value={challengeAnswer}
                          onChange={(e) => setChallengeAnswer(e.target.value)}
                          className="w-full bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8C098] dark:border-[#594322] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40"
                        />
                      </div>
                    )}

                    {infoNotice && (
                      <p className="text-xs text-[#157A4B] dark:text-[#57C49B] bg-[#E7F1EC] dark:bg-[#13261E] border border-[#C3DEC9] dark:border-[#24493A] rounded-lg px-3 py-2">
                        {infoNotice}
                      </p>
                    )}

                    {activeError && (
                      <p
                        role="alert"
                        className="text-xs text-[#B83232] dark:text-[#F28B82] bg-[#FDF2F2] dark:bg-[#2A1515] border border-[#EBCBCB] dark:border-[#5C2929] rounded-lg px-3 py-2"
                      >
                        {activeError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95 disabled:opacity-60 font-semibold text-sm rounded-lg transition-opacity inline-flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/50"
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
                          : 'Sign In to Desk'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    {mode === 'login' && (
                      <div className="flex items-center justify-between pt-1 text-xs">
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-[#5A5F58] dark:text-[#9C9F97] hover:text-[var(--accent-ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1"
                        >
                          Forgot password?
                        </button>
                        <button
                          type="button"
                          onClick={() => switchMode('resend')}
                          className="text-[#5A5F58] dark:text-[#9C9F97] hover:text-[var(--accent-ink)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded px-1"
                        >
                          Resend verification email
                        </button>
                      </div>
                    )}

                    {(mode === 'forgot' || mode === 'resend') && (
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="w-full py-2 text-xs text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Sign In</span>
                      </button>
                    )}
                  </form>
                </>
              )}

              <p className="mt-5 pt-4 border-t border-[#E4E2DA] dark:border-[#2B2F2C] text-[11px] text-center text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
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
        </section>

        {/* Below-the-Fold Interactive Product Showcase ("Inside the Desk") */}
        <section
          id="preview"
          className="scroll-mt-20 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#171A18] py-14 lg:py-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2 max-w-xl">
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#5A5F58] dark:text-[#9C9F97]">
                  Inside the Desk
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
                  Try the workspace before signing in.
                </h2>
                <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
                  Click through the live preview tabs below — every button works in the active {colorMode === 'light' ? 'Paper Light' : 'Ink Dark'} study palette.
                </p>
              </div>

              {/* Clean Segmented Preview Switcher */}
              <div
                role="tablist"
                aria-label="Workspace preview modules"
                className="inline-flex flex-wrap p-1 rounded-lg bg-[#EDEBE4] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] gap-1 self-start"
              >
                {(
                  [
                    { id: 'ledger', label: 'Past Paper Ledger' },
                    { id: 'mcq', label: 'MCQ Auto-Grader' },
                    { id: 'worksheet', label: 'Topical Worksheets' },
                  ] as Array<{ id: PreviewTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === t.id}
                    onClick={() => setPreviewTab(t.id)}
                    className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 ${
                      previewTab === t.id
                        ? 'bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] shadow-xs'
                        : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Preview Stage */}
            <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] shadow-[0_2px_10px_rgba(24,24,21,0.04)] overflow-hidden">
              {previewTab === 'ledger' && (
                <div>
                  <div className="px-4 sm:px-6 py-3.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex flex-wrap items-center justify-between gap-3 bg-[#FAF9F5] dark:bg-[#171A18]">
                    <div className="flex items-center gap-2 text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                      <FileText className="w-4 h-4 text-[var(--accent-ink)]" />
                      <span className="font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                        Paper Archive Preview
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px]">
                        {visiblePreviewPapers.length} sample variants
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All Papers' },
                          { id: 'mcq', label: 'MCQ Only' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLedgerFilter(f.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                            ledgerFilter === f.id
                              ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] font-semibold'
                              : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
                    {visiblePreviewPapers.map((row) => {
                      const starred = starredPreviewCodes.includes(row.code);
                      const selected = activePreviewPaper === row.code;
                      return (
                        <div
                          key={row.code}
                          className={`px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            selected
                              ? 'bg-[#FAF9F5] dark:bg-[#222623]'
                              : 'hover:bg-[#FAF9F5]/70 dark:hover:bg-[#222623]/60'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              aria-label={starred ? 'Unflag sample paper' : 'Flag sample paper'}
                              onClick={() =>
                                setStarredPreviewCodes((prev) =>
                                  prev.includes(row.code)
                                    ? prev.filter((c) => c !== row.code)
                                    : [...prev, row.code]
                                )
                              }
                              className={`p-1 cursor-pointer transition-colors ${
                                starred
                                  ? 'text-[#B4690E] dark:text-[#E3A04F]'
                                  : 'text-[#C8C5BC] dark:text-[#4A4E48] hover:text-[#B4690E]'
                              }`}
                            >
                              <Star className={`w-4 h-4 ${starred ? 'fill-current' : ''}`} />
                            </button>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                                {row.title}
                              </div>
                              <div className="text-xs text-[#5A5F58] dark:text-[#9C9F97] font-mono tabular-nums flex flex-wrap items-center gap-2">
                                <span>{row.code}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-sans">{row.meta}</span>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#157A4B] dark:text-[#57C49B] font-sans font-medium">
                                  {row.status}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setActivePreviewPaper(row.code)}
                              className="px-3 py-1.5 rounded-lg bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95"
                            >
                              <Columns2 className="w-3.5 h-3.5" />
                              <span>{selected ? 'Selected' : 'Split Solve'}</span>
                            </button>
                            {row.isMcq && (
                              <button
                                type="button"
                                onClick={() => setPreviewTab('mcq')}
                                className="px-2.5 py-1.5 rounded-lg bg-[#EDEBE4]/70 dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Zap className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                                <span>MCQ</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {previewTab === 'mcq' && (
                <div className="p-4 sm:p-6 space-y-5 bg-[#EAE8E1]/55 dark:bg-[#101211]">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E4E2DA] dark:border-[#2B2F2C]">
                    <div className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                      Click any option <span className="font-mono font-semibold">A–D</span> below to test instant mark-scheme grading.
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                        Score: {demoMcqScore}/{demoMcqAnswered || PREVIEW_MCQ_SAMPLE.length}
                      </span>
                      {demoMcqAnswered > 0 && (
                        <button
                          type="button"
                          onClick={() => setDemoMcqAnswers({})}
                          className="font-sans font-medium text-[var(--accent-ink)] hover:underline cursor-pointer"
                        >
                          Reset answers
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {PREVIEW_MCQ_SAMPLE.map((q) => {
                      const picked = demoMcqAnswers[q.id];
                      const isCorrect = picked === q.answer;
                      return (
                        <div
                          key={q.id}
                          className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] p-5 space-y-4 shadow-[0_1px_4px_rgba(24,24,21,0.03)]"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                            <span className="font-mono font-semibold text-[var(--accent-ink)]">
                              {q.paperCode}
                            </span>
                            <span>{q.topic}</span>
                          </div>

                          <p className="text-sm text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed font-medium">
                            {q.prompt}
                          </p>

                          <div className="space-y-1.5">
                            {q.options.map((opt) => {
                              const isOptPicked = picked === opt.key;
                              const isOptAnswer = opt.key === q.answer;
                              let cls =
                                'bg-[#FAF9F5] dark:bg-[#141615] border-[#E4E2DA] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)]';
                              if (picked) {
                                if (isOptAnswer) {
                                  cls =
                                    'bg-[#E7F1EC] dark:bg-[#13261E] border-[#157A4B] dark:border-[#2FA87C] text-[#157A4B] dark:text-[#57C49B] font-semibold';
                                } else if (isOptPicked) {
                                  cls =
                                    'bg-[#FDF2F2] dark:bg-[#2A1515] border-[#B83232] dark:border-[#E57373] text-[#B83232] dark:text-[#F28B82]';
                                }
                              }
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() =>
                                    setDemoMcqAnswers((prev) => ({ ...prev, [q.id]: opt.key }))
                                  }
                                  className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-start gap-2.5 transition-colors cursor-pointer ${cls}`}
                                >
                                  <span className="font-mono font-bold shrink-0">{opt.key}</span>
                                  <span>{opt.text}</span>
                                </button>
                              );
                            })}
                          </div>

                          {picked && (
                            <div
                              className={`text-xs rounded-lg px-3 py-2 border ${
                                isCorrect
                                  ? 'bg-[#E7F1EC] dark:bg-[#13261E] border-[#C3DEC9] dark:border-[#24493A] text-[#157A4B] dark:text-[#57C49B]'
                                  : 'bg-[#FDF2F2] dark:bg-[#2A1515] border-[#EBCBCB] dark:border-[#5C2929] text-[#B83232] dark:text-[#F28B82]'
                              }`}
                            >
                              <span className="font-semibold">
                                {isCorrect ? `Correct (${q.answer}). ` : `Key is ${q.answer}. `}
                              </span>
                              <span className="text-[#1E211E] dark:text-[#ECEBE6]">
                                {q.explanation}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {previewTab === 'worksheet' && (
                <div className="p-4 sm:p-6 space-y-5 bg-[#EAE8E1]/55 dark:bg-[#101211]">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E2DA] dark:border-[#2B2F2C]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PREVIEW_WORKSHEET_SAMPLE.map((item, idx) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => setDemoTopicIdx(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            demoTopicIdx === idx
                              ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                              : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
                          }`}
                        >
                          {item.topic}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDemoShowMs((s) => !s)}
                      className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{demoShowMs ? 'Hide Mark Scheme' : 'Show Mark Scheme'}</span>
                    </button>
                  </div>

                  {(() => {
                    const current = PREVIEW_WORKSHEET_SAMPLE[demoTopicIdx];
                    return (
                      <div
                        className={`grid gap-4 items-start ${
                          demoShowMs ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] p-5 space-y-3 shadow-[0_1px_4px_rgba(24,24,21,0.03)]">
                          <div className="flex items-center justify-between text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                            <span className="font-mono font-semibold text-[var(--accent-ink)]">
                              {current.code}
                            </span>
                            <span className="font-mono tabular-nums">[{current.marks} marks]</span>
                          </div>
                          <p className="text-[15px] text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed">
                            {current.prompt}
                          </p>
                        </div>

                        {demoShowMs && (
                          <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] p-5 space-y-2.5 shadow-[0_1px_4px_rgba(24,24,21,0.03)]">
                            <p className="text-xs font-semibold text-[#157A4B] dark:text-[#57C49B]">
                              Official Marking Points
                            </p>
                            <ul className="space-y-2 text-xs text-[#1E211E] dark:text-[#ECEBE6] leading-relaxed">
                              {current.scheme.map((line) => (
                                <li key={line} className="font-mono">
                                  {line}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Grounded Footer with Trust Signals */}
      <footer className="border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#F6F5F0] dark:bg-[#141615] py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6]">
                A-Level Desk · Independent Cambridge study workspace hosted on{' '}
                <span className="font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                  study.almeharconstruction.com
                </span>
              </p>
              <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97]">
                Practice archive for Cambridge AS &amp; A-Level students. Not affiliated with Cambridge Assessment International Education.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
              <button
                type="button"
                onClick={() => onOpenLegal?.('terms')}
                className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded"
              >
                Terms &amp; Conditions
              </button>
              <button
                type="button"
                onClick={() => onOpenLegal?.('privacy')}
                className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded"
              >
                Cookies &amp; Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setSupportOpen((s) => !s)}
                aria-expanded={supportOpen}
                className="hover:text-[#1E211E] dark:hover:text-[#ECEBE6] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-solid)]/40 rounded"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Support / Contact</span>
              </button>
            </div>
          </div>

          {supportOpen && (
            <div className="p-3.5 rounded-lg bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] text-xs text-[#5A5F58] dark:text-[#9C9F97] flex flex-wrap items-center justify-between gap-2">
              <span>
                Need help with verification, missing papers, or account recovery? Contact{' '}
                <a
                  href="mailto:support@almeharconstruction.com"
                  className="font-mono font-semibold text-[var(--accent-ink)] hover:underline"
                >
                  support@almeharconstruction.com
                </a>
                .
              </span>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6] hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};
