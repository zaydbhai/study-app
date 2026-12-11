import React, { useEffect, useState } from 'react';
import {
  Check,
  Cookie,
  Download,
  FileText,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCog,
  Volume2,
} from 'lucide-react';
import { playSound } from '../../utils/sound';
import { apiFetch, setCsrfToken } from '../../utils/api';
import { SUBJECT_CATALOG } from '../../data/subjects';
import type { LegalSection } from '../LegalModals';
import type {
  AccentId,
  AccountPreferences,
  AccountProfile,
  ColorMode,
  DensityMode,
  StudyLevel,
  UserPortalCache,
} from '../../types/portal';

async function safeReadJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface AccountTabProps {
  account: AccountProfile;
  cache: UserPortalCache;
  onAccountUpdated: (updated: AccountProfile) => void;
  onUpdateGoal: (goal: string) => void;
  onClearedData: () => void;
  onDeletedAccount: () => void;
  onReplayTour?: () => void;
  onLogout: () => void;
  onNotify: (msg: string) => void;
  onOpenLegal?: (section: LegalSection) => void;
  onOpenCookiePrefs?: () => void;
}

const ACCENT_OPTIONS: Array<{ id: AccentId; label: string; swatch: string }> = [
  { id: 'forest', label: 'Forest', swatch: '#156145' },
  { id: 'cobalt', label: 'Cobalt', swatch: '#1d4ed8' },
  { id: 'ochre', label: 'Ochre', swatch: '#b45309' },
  { id: 'crimson', label: 'Crimson', swatch: '#be123c' },
  { id: 'plum', label: 'Plum', swatch: '#6d28d9' },
];

const SUBJECT_CHOICES = SUBJECT_CATALOG.map((s) => ({ code: s.code, label: s.label }));

export const AccountTab: React.FC<AccountTabProps> = ({
  account,
  cache,
  onAccountUpdated,
  onUpdateGoal,
  onClearedData,
  onDeletedAccount,
  onReplayTour,
  onLogout,
  onNotify,
  onOpenLegal,
  onOpenCookiePrefs,
}) => {
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [bio, setBio] = useState(account.bio);
  const [examSessionLabel, setExamSessionLabel] = useState(account.examSessionLabel);
  const [examTargetDate, setExamTargetDate] = useState(account.examTargetDate);
  const [targetSubjects, setTargetSubjects] = useState<string[]>(account.targetSubjects);
  const [prefs, setPrefs] = useState<AccountPreferences>(account.preferences);
  const [weeklyGoal, setWeeklyGoal] = useState(cache.goal || '5');

  const [savingProfile, setSavingProfile] = useState(false);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [resendingPending, setResendingPending] = useState(false);

  // Security / Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Danger Zone
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [sectionTab, setSectionTab] = useState<'profile' | 'security' | 'data'>('profile');
  const hasPassword = account.hasPassword !== false;

  useEffect(() => {
    setName(account.name);
    setEmail(account.email);
    setBio(account.bio);
    setExamSessionLabel(account.examSessionLabel);
    setExamTargetDate(account.examTargetDate);
    setTargetSubjects(account.targetSubjects);
    setPrefs(account.preferences);
  }, [account]);

  useEffect(() => {
    setWeeklyGoal(cache.goal || '5');
  }, [cache.goal]);

  const toggleSubject = (code: string) => {
    setTargetSubjects((prev) => {
      if (prev.includes(code)) {
        if (prev.length === 1) {
          onNotify('Keep at least one target subject selected.');
          return prev;
        }
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const patchAccount = async (
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> => {
    const res = await apiFetch('/api/account', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data =
      (await safeReadJson<{
        account?: AccountProfile;
        csrfToken?: string;
        emailChangePending?: boolean;
        deliveryMode?: 'email' | 'preview';
        previewVerifyUrl?: string;
        error?: string;
      }>(res)) || {};
    if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }
    if (!res.ok || !data.account) {
      if (data.account) onAccountUpdated(data.account);
      onNotify(data.error || `Could not update account (HTTP ${res.status}).`);
      return false;
    }

    const requestedPrefs = payload.preferences as AccountPreferences | undefined;
    const mergedAccount: AccountProfile = requestedPrefs
      ? {
          ...data.account,
          preferences: {
            ...data.account.preferences,
            studyLevel: data.account.preferences?.studyLevel || requestedPrefs.studyLevel || 'ALL',
          },
        }
      : data.account;

    onAccountUpdated(mergedAccount);
    if (data.emailChangePending) {
      setPendingPreviewUrl(data.previewVerifyUrl || null);
      onNotify(
        data.deliveryMode === 'email'
          ? `Confirmation email sent to ${data.account.pendingEmail}. Click the email link to switch addresses.`
          : `Email change saved as pending. Use the confirmation button below to verify ${data.account.pendingEmail}.`
      );
    } else {
      onNotify(successMsg);
    }
    return true;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const ok = await patchAccount(
        {
          name,
          email,
          bio,
          examSessionLabel,
          examTargetDate,
          targetSubjects,
          preferences: prefs,
        },
        'Profile and workspace settings saved.'
      );
      if (ok) {
        const g = parseInt(weeklyGoal, 10);
        if (!Number.isNaN(g) && g > 0) {
          onUpdateGoal(String(g));
        }
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendPendingEmail = async () => {
    if (!account.pendingEmail) return;
    setResendingPending(true);
    try {
      const res = await apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resend_verification',
          email: account.pendingEmail,
        }),
      });
      const data =
        (await safeReadJson<{
          previewVerifyUrl?: string;
          message?: string;
          error?: string;
        }>(res)) || {};
      if (!res.ok) {
        onNotify(data.error || 'Could not resend confirmation email.');
        return;
      }
      if (data.previewVerifyUrl) {
        setPendingPreviewUrl(data.previewVerifyUrl);
      }
      onNotify(data.message || 'Verification email resent.');
    } finally {
      setResendingPending(false);
    }
  };

  const handleConfirmPendingPreview = async () => {
    if (!pendingPreviewUrl) return;
    try {
      const parsed = new URL(pendingPreviewUrl, window.location.origin);
      if (parsed.origin !== window.location.origin) return;
      const verifyToken = parsed.searchParams.get('verify_token');
      if (!verifyToken) return;
      const res = await apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_email', token: verifyToken }),
      });
      const data =
        (await safeReadJson<{ account?: AccountProfile; csrfToken?: string; error?: string }>(res)) || {};
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      if (!res.ok || !data.account) {
        onNotify(data.error || 'Verification failed.');
        return;
      }
      setPendingPreviewUrl(null);
      onAccountUpdated(data.account);
      onNotify('New email address confirmed.');
    } catch {
      onNotify('Could not verify email.');
    }
  };

  const handleInstantPreference = (
    nextPrefs: AccountPreferences,
    customMsg = 'Workspace appearance updated.'
  ) => {
    setPrefs(nextPrefs);
    onAccountUpdated({ ...account, preferences: nextPrefs });
    void patchAccount({ preferences: nextPrefs }, customMsg);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onNotify('New password confirmation does not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const ok = await patchAccount(
        { currentPassword, newPassword },
        'Password updated successfully.'
      );
      if (ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const handleExportBackup = () => {
    const backup = {
      account: {
        name: account.name,
        email: account.email,
        examSessionLabel: account.examSessionLabel,
        examTargetDate: account.examTargetDate,
        targetSubjects: account.targetSubjects,
      },
      studyData: cache,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alevel_desk_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearStudyData = async () => {
    setClearingData(true);
    try {
      const res = await apiFetch('/api/account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'clear_data' }),
      });
      if (!res.ok) {
        onNotify('Failed to clear study progress.');
        return;
      }
      setConfirmClearOpen(false);
      onClearedData();
      onNotify('All study logs and topic ratings cleared.');
    } finally {
      setClearingData(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasPassword && !deletePassword) {
      onNotify('Enter your current password to confirm account deletion.');
      return;
    }
    if (!hasPassword && deleteConfirmEmail.trim().toLowerCase() !== account.email.toLowerCase()) {
      onNotify('Type your exact email address to confirm account deletion.');
      return;
    }
    setDeleting(true);
    try {
      const res = await apiFetch('/api/account', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(
          hasPassword
            ? { password: deletePassword }
            : { confirmEmail: deleteConfirmEmail.trim() }
        ),
      });
      const data =
        (await safeReadJson<{ deleted?: boolean; error?: string }>(res)) || {};
      if (!res.ok || !data.deleted) {
        onNotify(data.error || 'Could not delete account.');
        return;
      }
      onDeletedAccount();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-8">
      <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#5A5F58] dark:text-[#9C9F97]">
            Account &amp; Workspace Settings
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-1">
            {account.name}
          </h2>
          <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] font-mono mt-1">
            {account.email} · {account.emailVerified !== false ? 'Verified' : 'Unverified'}
            {account.googleConnected ? ' · Google connected' : ''} · Joined{' '}
            {new Date(account.createdAt).toLocaleDateString()}
          </p>
          {account.pendingEmail && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#B4690E] dark:text-[#E3A04F]">
              <span>
                Pending switch to <strong className="font-mono">{account.pendingEmail}</strong>
              </span>
              <button
                type="button"
                disabled={resendingPending}
                onClick={handleResendPendingEmail}
                className="px-2.5 py-1 bg-[#FDF8EE] dark:bg-[#281F12] border border-[#E5CFA8] dark:border-[#533D1B] rounded-md font-semibold cursor-pointer"
              >
                {resendingPending ? 'Sending...' : 'Resend Email'}
              </button>
              {pendingPreviewUrl && (
                <button
                  type="button"
                  onClick={handleConfirmPendingPreview}
                  className="px-2.5 py-1 bg-[var(--accent-solid)] text-[var(--accent-fg)] rounded-md font-semibold cursor-pointer"
                >
                  Confirm New Email (Preview)
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left column: Quick Appearance Customizer */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 space-y-5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
            <div className="flex items-center gap-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
              <Palette className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                Curriculum &amp; Workspace
              </h3>
            </div>

            <div className="space-y-2 pb-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C]">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                Curriculum Track
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'AS', label: 'AS Level' },
                    { id: 'A2', label: 'A2 Level' },
                    { id: 'ALL', label: 'AS + A2' },
                  ] as Array<{ id: StudyLevel; label: string }>
                ).map((opt) => {
                  const active = (prefs.studyLevel || 'ALL') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        handleInstantPreference(
                          { ...prefs, studyLevel: opt.id },
                          `Curriculum track set to ${opt.label}.`
                        )
                      }
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                          : 'bg-[#EDEBE4] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:border-[var(--accent-solid)] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
                Filters past papers, syllabus checklist, topical generator &amp; flashcard decks so you only drill your active exam tier.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                Surface Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['light', 'dark'] as ColorMode[]).map((mode) => {
                  const active = prefs.colorMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        handleInstantPreference({ ...prefs, colorMode: mode })
                      }
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                          : 'bg-[#EDEBE4] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                      }`}
                    >
                      {mode === 'light' ? (
                        <Sun className="w-3.5 h-3.5" />
                      ) : (
                        <Moon className="w-3.5 h-3.5" />
                      )}
                      <span>{mode === 'light' ? 'Paper Light' : 'Ink Dark'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                Accent Ink
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ACCENT_OPTIONS.map((opt) => {
                  const active = prefs.accent === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        handleInstantPreference({ ...prefs, accent: opt.id })
                      }
                      className={`py-2 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        active
                          ? 'border-[var(--accent-solid)] bg-[var(--accent-wash)] text-[#1E211E] dark:text-[#ECEBE6] font-semibold'
                          : 'border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#EDEBE4] dark:bg-[#141615] text-[#5A5F58] dark:text-[#9C9F97]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: opt.swatch }}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                Layout Density
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['comfortable', 'compact'] as DensityMode[]).map((d) => {
                  const active = prefs.density === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        handleInstantPreference({ ...prefs, density: d })
                      }
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent'
                          : 'bg-[#EDEBE4] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                Default Study Timer Preset
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[45, 60, 75, 90, 120].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      handleInstantPreference({
                        ...prefs,
                        defaultTimerMinutes: mins,
                      })
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer border ${
                      prefs.defaultTimerMinutes === mins
                        ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent font-semibold'
                        : 'bg-[#EDEBE4] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] cursor-pointer">
              <span className="text-xs text-[#1E211E] dark:text-[#ECEBE6]">
                Notify when timer finishes
              </span>
              <input
                type="checkbox"
                checked={prefs.timerAlert}
                onChange={(e) =>
                  handleInstantPreference({
                    ...prefs,
                    timerAlert: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-[var(--accent-solid)]"
              />
            </label>

            <div className="pt-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-[#1E211E] dark:text-[#ECEBE6]">
                  Sound notifications (chimes)
                </span>
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled !== false}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    handleInstantPreference({
                      ...prefs,
                      soundEnabled: enabled,
                    });
                    if (enabled) playSound('success', true);
                  }}
                  className="w-4 h-4 accent-[var(--accent-solid)]"
                />
              </label>

              <button
                type="button"
                onClick={() => playSound('timer', true)}
                className="w-full py-1.5 px-3 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] rounded-lg text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Test Notification Chime</span>
              </button>

              {onReplayTour && (
                <button
                  type="button"
                  onClick={onReplayTour}
                  className="w-full py-1.5 px-3 bg-[#FAF9F5] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] rounded-lg text-xs font-medium text-[#1E211E] dark:text-[#ECEBE6] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>Replay Feature Walkthrough</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Tabbed Profile, Security, Danger Zone */}
        <div className="lg:col-span-8 space-y-5">
          <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-1 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-1">
            {(
              [
                { id: 'profile', label: 'Profile & Subjects' },
                { id: 'security', label: 'Password & Security' },
                { id: 'data', label: 'Data & Deletion' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSectionTab(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  sectionTab === t.id
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {sectionTab === 'profile' && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-6 space-y-5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
          >
            <div className="flex items-center gap-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
              <UserCog className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                Profile &amp; Exam Customization
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                  Exam Series Label
                </label>
                <input
                  type="text"
                  placeholder="e.g. May/June 2027"
                  value={examSessionLabel}
                  onChange={(e) => setExamSessionLabel(e.target.value)}
                  className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                    Countdown Date
                  </label>
                  <input
                    type="date"
                    value={examTargetDate}
                    onChange={(e) => setExamTargetDate(e.target.value)}
                    className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                    Weekly Goal
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={weeklyGoal}
                    onChange={(e) => setWeeklyGoal(e.target.value)}
                    className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm font-mono rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                Study Focus / Personal Note
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Targeting A* in 9701 & 9709; focus on Organic Synthesis and Mechanics."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#5A5F58] dark:text-[#9C9F97]">
                My Registered Subjects (sets workspace defaults)
              </label>
              <div className="flex flex-wrap gap-2">
                {SUBJECT_CHOICES.map((sub) => {
                  const selected = targetSubjects.includes(sub.code);
                  return (
                    <button
                      key={sub.code}
                      type="button"
                      onClick={() => toggleSubject(sub.code)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--accent-wash)] border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] font-semibold'
                          : 'bg-[#FAF9F5] dark:bg-[#141615] border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 text-[var(--accent-ink)]" />}
                      <span>{sub.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 flex justify-end border-t border-[#E4E2DA] dark:border-[#2B2F2C]">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Saving...' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
          )}

          {/* Security: Password */}
          {sectionTab === 'security' && (
          <form
            onSubmit={handleChangePassword}
            className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-6 space-y-4 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--accent-ink)]" />
                <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                  {hasPassword ? 'Change Password' : 'Set a Portal Password (Optional)'}
                </h3>
              </div>
              {!hasPassword && (
                <span className="text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                  Signed in via Google
                </span>
              )}
            </div>

            {!hasPassword && (
              <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">
                You currently sign in with Google. Add a password below only if you also want to log in with your email and password.
              </p>
            )}

            <div className={`grid grid-cols-1 ${hasPassword ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
              {hasPassword && (
                <div>
                  <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    name="current-password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  name="new-password"
                  autoComplete="new-password"
                  placeholder="Min 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  name="confirm-new-password"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg cursor-pointer"
              >
                {savingPassword
                  ? 'Updating...'
                  : hasPassword
                  ? 'Update Password'
                  : 'Set Password'}
              </button>
            </div>
          </form>
          )}

          {/* Data Management & Account Deletion */}
          {sectionTab === 'data' && (
          <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-6 space-y-5 shadow-[0_2px_8px_rgba(24,24,21,0.03)] dark:shadow-none">
            <div className="border-b border-[#E4E2DA] dark:border-[#2B2F2C] pb-3">
              <h3 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                Data &amp; Account Deletion
              </h3>
              <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] mt-0.5">
                Export your progress archive, reset study records, or permanently remove your account.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="px-4 py-2 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Full Archive</span>
              </button>

              {!confirmClearOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="px-4 py-2 bg-[#FDF8EE] dark:bg-[#281F12] border border-[#E5CFA8] dark:border-[#533D1B] text-[#B4690E] dark:text-[#E3A04F] text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Reset Study Progress
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-[#FDF8EE] dark:bg-[#281F12] border border-[#E5CFA8] dark:border-[#533D1B] rounded-lg px-3 py-1.5">
                  <span className="text-xs text-[#B4690E] dark:text-[#E3A04F]">
                    Clear all logs &amp; topics?
                  </span>
                  <button
                    type="button"
                    disabled={clearingData}
                    onClick={handleClearStudyData}
                    className="px-2.5 py-1 bg-[#B4690E] text-white text-xs font-semibold rounded cursor-pointer"
                  >
                    {clearingData ? 'Clearing...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(false)}
                    className="px-2 py-1 text-xs text-[#5A5F58] dark:text-[#9C9F97] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {!deleteOpen && (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="px-4 py-2 bg-[#FDF2F2] dark:bg-[#2A1515] border border-[#E8C5C5] dark:border-[#522727] text-[#B83232] dark:text-[#F28B82] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Account</span>
                </button>
              )}
            </div>

            {deleteOpen && (
              <form
                onSubmit={handleDeleteAccount}
                className="p-4 bg-[#FDF2F2] dark:bg-[#2A1515] border border-[#E8C5C5] dark:border-[#522727] rounded-[10px] space-y-3"
              >
                <p className="text-xs font-semibold text-[#B83232] dark:text-[#F28B82]">
                  Confirm permanent deletion: all scores, topic ratings, and account settings will be erased.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  {hasPassword ? (
                    <input
                      type="password"
                      name="current-password"
                      autoComplete="current-password"
                      placeholder="Enter your current password to confirm"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      className="flex-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#E8C5C5] dark:border-[#522727] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none"
                    />
                  ) : (
                    <input
                      type="email"
                      autoComplete="off"
                      placeholder={`Type ${account.email} to confirm`}
                      value={deleteConfirmEmail}
                      onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                      className="flex-1 bg-[#FFFFFF] dark:bg-[#141615] border border-[#E8C5C5] dark:border-[#522727] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none"
                    />
                  )}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={deleting}
                      className="px-4 py-2 bg-[#B83232] hover:opacity-90 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {deleting ? 'Deleting...' : 'Permanently Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteOpen(false);
                        setDeletePassword('');
                        setDeleteConfirmEmail('');
                      }}
                      className="px-3 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-medium rounded-lg text-[#5A5F58] dark:text-[#9C9F97] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-[#E4E2DA] dark:border-[#2B2F2C] space-y-2.5">
              <div>
                <h4 className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                  Legal &amp; Cookie Preferences
                </h4>
                <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97]">
                  Review platform terms or adjust your local cookie storage preference.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenLegal?.('terms')}
                  className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-solid)]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Terms &amp; Conditions</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal?.('privacy')}
                  className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-solid)]"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Cookies &amp; Privacy</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCookiePrefs?.()}
                  className="px-3 py-1.5 bg-[#FFFFFF] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-solid)]"
                >
                  <Cookie className="w-3.5 h-3.5" />
                  <span>Cookie Preferences</span>
                </button>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>
    </section>
  );
};
