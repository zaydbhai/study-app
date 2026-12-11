import React, { useEffect, useState } from 'react';
import { Cookie, FileText, ShieldCheck, X } from 'lucide-react';

export type LegalSection = 'terms' | 'privacy';

export interface CookieConsentRecord {
  choice: 'accepted' | 'essential_only';
  updatedAt: string;
}

const COOKIE_CONSENT_KEY = 'alevel_cookie_consent_v1';

export function loadCookieConsent(): CookieConsentRecord | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (parsed.choice === 'accepted' || parsed.choice === 'essential_only') {
      return {
        choice: parsed.choice,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCookieConsent(choice: CookieConsentRecord['choice']): CookieConsentRecord {
  const record: CookieConsentRecord = {
    choice,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
  return record;
}

interface TermsModalProps {
  open: boolean;
  initialSection?: LegalSection;
  onClose: () => void;
}

export const TermsModal: React.FC<TermsModalProps> = ({
  open,
  initialSection = 'terms',
  onClose,
}) => {
  const [section, setSection] = useState<LegalSection>(initialSection);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-stone-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="bg-white dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {section === 'terms' ? (
              <FileText className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            )}
            <div className="min-w-0">
              <h3
                id="legal-modal-title"
                className="font-display text-base font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate"
              >
                {section === 'terms' ? 'Terms & Conditions' : 'Cookies & Privacy Policy'}
              </h3>
              <p className="text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97]">
                A-Level Desk · Effective December 2026
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="text-[#5A5F58] hover:text-[#1E211E] dark:hover:text-white p-1.5 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Switcher */}
        <div className="px-5 py-2.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#F6F5F0] dark:bg-[#141615] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection('terms')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              section === 'terms'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
            }`}
          >
            Terms &amp; Conditions
          </button>
          <button
            type="button"
            onClick={() => setSection('privacy')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              section === 'privacy'
                ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
            }`}
          >
            Cookies &amp; Privacy
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-xs sm:text-[13px] text-stone-700 dark:text-stone-300 leading-relaxed">
          {section === 'terms' ? (
            <>
              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  1. Purpose &amp; Independent Status
                </h4>
                <p>
                  A-Level Desk is an independent revision workspace designed to help students
                  organize past paper practice, track syllabus mastery, and review topical
                  questions. It is not affiliated with, sponsored by, or endorsed by Cambridge
                  Assessment International Education (CAIE) or Cambridge University Press.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  2. Educational Materials &amp; Copyright
                </h4>
                <p>
                  Past examination papers, mark schemes, examiner reports, grade thresholds, and
                  syllabus documents remain the intellectual property of their respective copyright
                  holders. Materials surfaced inside the workspace are strictly for personal,
                  non-commercial academic study and exam preparation.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  3. Accounts &amp; Acceptable Use
                </h4>
                <p>
                  You are responsible for keeping your sign-in credentials confidential and for
                  activity under your account. You agree not to automate bulk scraping of server
                  resources, attempt to bypass authentication or security controls, or use shared
                  Study Circles and Arena leaderboards with abusive display names or spam.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  4. Accuracy &amp; Availability Disclaimer
                </h4>
                <p>
                  Topic tags, threshold estimates, flashcards, and automated MCQ answer keys are
                  provided on an &ldquo;as-is&rdquo; basis to support revision. Always verify final
                  answers and grading boundaries against official Cambridge mark schemes and
                  thresholds. We may update features or reset temporary caches without prior notice.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  5. Data Export &amp; Account Deletion
                </h4>
                <p>
                  You retain ownership of the study logs, notes, and progress you record. You may
                  export a full JSON archive of your data or permanently delete your account and
                  associated records at any time from Account Settings.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  1. Essential Authentication Cookie
                </h4>
                <p>
                  When you sign in, A-Level Desk sets a single HTTP-only session cookie (
                  <code className="font-mono text-[var(--accent-ink)]">alevel_session</code>) to
                  keep your workspace authenticated and protect state-changing requests against
                  cross-site tampering. Because this cookie is strictly necessary for sign-in and
                  security, it cannot be disabled while logged in.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  2. Local Storage Preferences
                </h4>
                <p>
                  With your consent, your browser&apos;s local storage remembers appearance settings
                  (Paper Light / Ink Dark surface mode and accent ink), active AS/A2 curriculum
                  filter fallback, local study cache mirrors for fast loading, and your cookie
                  banner choice. Choosing &ldquo;Essential Only&rdquo; still permits necessary
                  authentication and basic session operation without optional preference caching.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100">
                  3. Third-Party Services &amp; Zero Ad Tracking
                </h4>
                <p>
                  A-Level Desk does not run third-party advertising networks, behavioral tracking
                  pixels, or data-broker cookies. If you choose &ldquo;Continue with Google&rdquo;
                  to sign in, Google Identity Services handles that sign-in popup under
                  Google&apos;s own privacy policy.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#F6F5F0] dark:bg-[#141615] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface CookieBannerProps {
  forceOpen?: boolean;
  onDismissForce?: () => void;
  onOpenLegal: (section: LegalSection) => void;
}

export const CookieBanner: React.FC<CookieBannerProps> = ({
  forceOpen = false,
  onDismissForce,
  onOpenLegal,
}) => {
  const [visible, setVisible] = useState<boolean>(() => loadCookieConsent() === null);

  useEffect(() => {
    if (forceOpen) {
      setVisible(true);
    }
  }, [forceOpen]);

  if (!visible && !forceOpen) return null;

  const handleChoice = (choice: CookieConsentRecord['choice']) => {
    saveCookieConsent(choice);
    setVisible(false);
    onDismissForce?.();
  };

  return (
    <aside
      aria-label="Cookie consent"
      className="fixed bottom-20 lg:bottom-5 left-3 sm:left-auto right-3 sm:right-5 z-40 sm:max-w-[360px] bg-white/95 dark:bg-[#1B1E1C]/95 backdrop-blur border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl p-4 shadow-[0_8px_28px_rgba(24,24,21,0.12)] no-print"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Cookie className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
          <p className="text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
            Cookies &amp; Local Storage
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleChoice('essential_only')}
          aria-label="Use essential cookies only and close"
          className="text-[#5A5F58] hover:text-[#1E211E] dark:hover:text-white p-0.5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed mt-1.5">
        We use an essential session cookie for sign-in and local storage for theme &amp; study
        preferences—no ad trackers. See our{' '}
        <button
          type="button"
          onClick={() => onOpenLegal('terms')}
          className="text-[var(--accent-ink)] hover:underline font-medium cursor-pointer"
        >
          Terms
        </button>{' '}
        &amp;{' '}
        <button
          type="button"
          onClick={() => onOpenLegal('privacy')}
          className="text-[var(--accent-ink)] hover:underline font-medium cursor-pointer"
        >
          Cookie Policy
        </button>
        .
      </p>

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => handleChoice('essential_only')}
          className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#F6F5F0] dark:bg-[#141615] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[#C9C6BC] dark:hover:border-[#3E433F] cursor-pointer"
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => handleChoice('accepted')}
          className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 cursor-pointer"
        >
          Accept All
        </button>
      </div>
    </aside>
  );
};
