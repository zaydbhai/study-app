import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { playSound, unlockAudio, type SoundKind } from './utils/sound';
import { apiFetch, clearCsrfToken, setCsrfToken } from './utils/api';
import { AuthScreen } from './components/AuthScreen';
import {
  LogScoreModal,
  McqSolverModal,
  NoteReaderModal,
  PdfViewerModal,
  type LogScoreMetadata,
} from './components/Modals';
import { OnboardingTour } from './components/OnboardingTour';
import { CookieBanner, TermsModal, type LegalSection } from './components/LegalModals';
import { PortalHeader } from './components/PortalHeader';
import { SplitSolverModal } from './components/SplitSolverModal';
import { AccountTab } from './components/tabs/AccountTab';
import { FlashcardsTab } from './components/tabs/FlashcardsTab';
import { GeneratorTab, type GeneratorPresetDrill } from './components/tabs/GeneratorTab';
import { NotesTab } from './components/tabs/NotesTab';
import { PracticeTab } from './components/tabs/PracticeTab';
import { StatsTab } from './components/tabs/StatsTab';
import { TimetableTab } from './components/tabs/TimetableTab';
import { TopicsTab } from './components/tabs/TopicsTab';
import type {
  AccentId,
  AccountProfile,
  ColorMode,
  GroupedPaperItem,
  MistakeTag,
  PaperLog,
  PortalTab,
  QuestionItem,
  RichNote,
  StudyLevel,
  TopicConfidence,
  UserPortalCache,
} from './types/portal';

function loadLocalMirror(userId: string): UserPortalCache {
  try {
    const raw = localStorage.getItem(`portal_cache_${userId}`);
    return raw ? (JSON.parse(raw) as UserPortalCache) : {};
  } catch {
    return {};
  }
}

function saveLocalMirror(userId: string, data: UserPortalCache) {
  try {
    localStorage.setItem(`portal_cache_${userId}`, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

function loadStudyLevelFallback(userId: string): StudyLevel | null {
  try {
    const raw = localStorage.getItem(`portal_study_level_${userId}`);
    return raw === 'AS' || raw === 'A2' || raw === 'ALL' ? raw : null;
  } catch {
    return null;
  }
}

function saveStudyLevelFallback(userId: string, level: StudyLevel) {
  try {
    localStorage.setItem(`portal_study_level_${userId}`, level);
  } catch {
    // Ignore storage errors
  }
}

function applyThemeToDocument(colorMode: ColorMode, accent: AccentId) {
  const root = document.documentElement;
  root.classList.toggle('dark', colorMode === 'dark');
  root.setAttribute('data-accent', accent);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', colorMode === 'dark' ? '#141615' : '#F6F5F0');
  }
}

function loadPreLoginTheme(): ColorMode {
  try {
    const saved = localStorage.getItem('portal_theme_preview');
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [bootstrappingSession, setBootstrappingSession] = useState(true);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [preLoginColorMode, setPreLoginColorMode] = useState<ColorMode>(() =>
    loadPreLoginTheme()
  );
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim()
  );
  const [activeTab, setActiveTab] = useState<PortalTab>('practice');
  const [searchQuery, setSearchQuery] = useState('');

  const [cache, setCache] = useState<UserPortalCache>({});
  const [cacheLoaded, setCacheLoaded] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [presetDrill, setPresetDrill] = useState<GeneratorPresetDrill | null>(null);
  const cacheRef = useRef<UserPortalCache>({});
  const elapsedStudySecRef = useRef(0);
  const didBootstrapRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [legalModal, setLegalModal] = useState<LegalSection | null>(null);
  const [cookieBannerForced, setCookieBannerForced] = useState(false);
  const [scrollState, setScrollState] = useState({
    canScrollUp: false,
    canScrollDown: false,
    hasOverflow: false,
  });

  const handleSelectTab = useCallback((tab: PortalTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    const measureScroll = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      const y = window.scrollY;
      setScrollState({
        hasOverflow: maxScroll > 90,
        canScrollUp: y > 80,
        canScrollDown: y < maxScroll - 30,
      });
    };

    measureScroll();
    const raf = window.requestAnimationFrame(measureScroll);
    window.addEventListener('scroll', measureScroll, { passive: true });
    window.addEventListener('resize', measureScroll);
    const observer = new MutationObserver(() => {
      window.requestAnimationFrame(measureScroll);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', measureScroll);
      window.removeEventListener('resize', measureScroll);
      observer.disconnect();
    };
  }, [authenticated, activeTab]);

  // Study timer
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  // Active modals
  const [pdfModal, setPdfModal] = useState<{ path: string; title: string } | null>(null);
  const [splitGroup, setSplitGroup] = useState<GroupedPaperItem | null>(null);
  const [noteModal, setNoteModal] = useState<RichNote | null>(null);
  const [mcqModal, setMcqModal] = useState<{
    key: string;
    name: string;
    pdfPath?: string | null;
    msPath?: string | null;
  } | null>(null);
  const [logModalPaper, setLogModalPaper] = useState<string | null>(null);

  const soundEnabled = account?.preferences.soundEnabled !== false;

  const notify = useCallback(
    (message: string, soundKind?: SoundKind) => {
      setToast(message);
      if (soundKind) {
        playSound(soundKind, soundEnabled);
      }
    },
    [soundEnabled]
  );

  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Keep <html> dual-theme attributes synced with account preferences or pre-login choice (default Ink Dark)
  useEffect(() => {
    const mode = account?.preferences.colorMode || preLoginColorMode;
    const accent = account?.preferences.accent || 'forest';
    applyThemeToDocument(mode, accent);
  }, [account?.preferences.colorMode, account?.preferences.accent, preLoginColorMode]);

  const persistCache = useCallback(
    (nextCache: UserPortalCache, forceServerSync?: boolean, userIdOverride?: string) => {
      const uid = userIdOverride || account?.id;
      cacheRef.current = nextCache;
      setCache(nextCache);
      if (uid) saveLocalMirror(uid, nextCache);
      if (forceServerSync ?? authenticated) {
        apiFetch('/api/data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextCache),
        }).catch(() => {
          // Local mirror already persisted
        });
      }
    },
    [authenticated, account?.id]
  );

  const applyDailyStreak = useCallback(
    (loaded: UserPortalCache, userId: string) => {
      const todayKey = toLocalDateKey(new Date());
      const todayLocale = new Date().toLocaleDateString();
      const lastActive = loaded.last_active;
      let streak = Number(loaded.streak || 0);

      if (lastActive !== todayKey && lastActive !== todayLocale) {
        if (lastActive) {
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const yKey = toLocalDateKey(yesterday);
          const yLocale = yesterday.toLocaleDateString();
          streak = lastActive === yKey || lastActive === yLocale ? streak + 1 : 1;
        } else {
          streak = 1;
        }
        const updated: UserPortalCache = {
          ...loaded,
          last_active: todayKey,
          streak,
        };
        persistCache(updated, true, userId);
      } else {
        cacheRef.current = loaded;
        setCache(loaded);
        saveLocalMirror(userId, loaded);
      }
    },
    [persistCache]
  );

  const handleLoginSuccess = useCallback(
    async (profile: AccountProfile) => {
      const serverLevel = profile.preferences?.studyLevel;
      const fallbackLevel = loadStudyLevelFallback(profile.id);
      const effectiveLevel: StudyLevel =
        serverLevel === 'AS' || serverLevel === 'A2' || serverLevel === 'ALL'
          ? serverLevel
          : fallbackLevel || 'ALL';
      const hydratedProfile: AccountProfile = {
        ...profile,
        preferences: {
          ...profile.preferences,
          studyLevel: effectiveLevel,
        },
      };
      saveStudyLevelFallback(hydratedProfile.id, effectiveLevel);
      setAccount(hydratedProfile);
      setAuthenticated(true);
      applyThemeToDocument(hydratedProfile.preferences.colorMode, hydratedProfile.preferences.accent);
      const localData = loadLocalMirror(hydratedProfile.id);

      try {
        const res = await apiFetch('/api/data');
        if (res.ok) {
          const serverData = (await res.json()) as UserPortalCache;
          const merged: UserPortalCache =
            Object.keys(serverData).length > 0 ? serverData : localData;
          applyDailyStreak(merged, profile.id);
          setCacheLoaded(true);
          if (!merged.onboarding_completed) {
            setTourOpen(true);
          }
          return;
        }
      } catch {
        // Fallback to local mirror
      }
      applyDailyStreak(localData, profile.id);
      setCacheLoaded(true);
      if (!localData.onboarding_completed) {
        setTourOpen(true);
      }
    },
    [applyDailyStreak]
  );

  const handleVerifyEmailToken = useCallback(
    async (verifyToken: string) => {
      setVerifyingToken(true);
      setVerifyError('');
      try {
        const res = await apiFetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'verify_email', token: verifyToken }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          verified?: boolean;
          csrfToken?: string;
          account?: AccountProfile;
          error?: string;
        };
        if (!res.ok || !data.verified || !data.account) {
          const msg = data.error || 'Email verification link is invalid or expired.';
          setVerifyError(msg);
          notify(msg);
          return;
        }
        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
        await handleLoginSuccess(data.account);
        notify('Email confirmed. Your study account is active.');
      } catch {
        setVerifyError('Unable to verify email right now.');
      } finally {
        setVerifyingToken(false);
      }
    },
    [handleLoginSuccess, notify]
  );

  useEffect(() => {
    if (didBootstrapRef.current) return;
    didBootstrapRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const vToken = params.get('verify_token');
    const rToken = params.get('reset_token');

    if (vToken) {
      window.history.replaceState({}, '', window.location.pathname);
      setBootstrappingSession(false);
      void handleVerifyEmailToken(vToken);
      return;
    }

    if (rToken) {
      window.history.replaceState({}, '', window.location.pathname);
      setResetToken(rToken);
      setBootstrappingSession(false);
      return;
    }

    // Restore HttpOnly cookie session if active
    (async () => {
      try {
        const res = await apiFetch('/api/auth');
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            authenticated?: boolean;
            csrfToken?: string;
            account?: AccountProfile;
            googleClientId?: string;
          };
          if (typeof data.googleClientId === 'string' && data.googleClientId.trim()) {
            setGoogleClientId(data.googleClientId.trim());
          }
          if (data.authenticated && data.account) {
            if (data.csrfToken) setCsrfToken(data.csrfToken);
            await handleLoginSuccess(data.account);
          }
        }
      } catch {
        // Stay on auth screen
      } finally {
        setBootstrappingSession(false);
      }
    })();
  }, [handleLoginSuccess, handleVerifyEmailToken]);

  const handleTogglePreLoginColorMode = () => {
    setPreLoginColorMode((prev) => {
      const next: ColorMode = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('portal_theme_preview', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const resetToAuth = useCallback(() => {
    if (authenticated) {
      apiFetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      }).catch(() => {
        // Ignore logout network errors
      });
    }
    clearCsrfToken();
    setAuthenticated(false);
    setAccount(null);
    setCache({});
    setCacheLoaded(false);
    setTourOpen(false);
    setTimerRunning(false);
    setTimerSeconds(0);
    setActiveTab('practice');
    applyThemeToDocument(preLoginColorMode, 'forest');
  }, [authenticated, preLoginColorMode]);

  const handleChangeStudyLevel = async (nextLevel: StudyLevel) => {
    if (!account || !authenticated) return;
    const nextPrefs = { ...account.preferences, studyLevel: nextLevel };
    saveStudyLevelFallback(account.id, nextLevel);
    setAccount((prev) =>
      prev ? { ...prev, preferences: { ...prev.preferences, studyLevel: nextLevel } } : prev
    );
    try {
      const res = await apiFetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: nextPrefs }),
      });
      if (res.ok) {
        const data = (await res.json()) as { account?: AccountProfile };
        if (data.account) {
          const confirmedLevel = data.account.preferences?.studyLevel || nextLevel;
          saveStudyLevelFallback(data.account.id, confirmedLevel);
          setAccount((prev) => {
            if (!prev) return data.account!;
            const latestSelected = prev.preferences.studyLevel;
            return {
              ...data.account!,
              preferences: {
                ...data.account!.preferences,
                studyLevel:
                  latestSelected && latestSelected !== nextLevel ? latestSelected : confirmedLevel,
              },
            };
          });
        }
      }
    } catch {
      // Local state and fallback storage already updated
    }
  };

  const handleToggleColorMode = async () => {
    if (!account || !authenticated) return;
    const nextMode: ColorMode =
      account.preferences.colorMode === 'light' ? 'dark' : 'light';
    const nextPrefs = { ...account.preferences, colorMode: nextMode };
    setAccount({ ...account, preferences: nextPrefs });

    try {
      const res = await apiFetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: nextPrefs }),
      });
      if (res.ok) {
        const data = (await res.json()) as { account?: AccountProfile };
        if (data.account) setAccount(data.account);
      }
    } catch {
      // Local state already updated
    }
  };

  const handleAddStudyMinutes = useCallback(
    (minutes: number, dateKey?: string) => {
      const mins = Math.round(minutes);
      if (!Number.isFinite(mins) || mins <= 0) return;
      const targetDay =
        dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : toLocalDateKey(new Date());
      const current = cacheRef.current;
      const prevMap = current.study_minutes || {};
      const nextTotal = Math.min(1440, (prevMap[targetDay] || 0) + mins);
      persistCache({
        ...current,
        study_minutes: {
          ...prevMap,
          [targetDay]: nextTotal,
        },
      });
    },
    [persistCache]
  );

  // Study timer tick & active minute recorder
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      elapsedStudySecRef.current += 1;
      if (elapsedStudySecRef.current >= 60) {
        const minsToFlush = Math.floor(elapsedStudySecRef.current / 60);
        elapsedStudySecRef.current %= 60;
        handleAddStudyMinutes(minsToFlush);
      }

      setTimerSeconds((prev) => {
        if (prev === 1) {
          setTimerRunning(false);
          if (elapsedStudySecRef.current >= 30) {
            elapsedStudySecRef.current = 0;
            handleAddStudyMinutes(1);
          }
          if (account?.preferences.timerAlert !== false) {
            notify('Time is up for your study session.', 'timer');
          }
          return 0;
        }
        if (prev > 1) return prev - 1;
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, notify, account?.preferences.timerAlert, handleAddStudyMinutes]);

  const daysToExam = useMemo(() => {
    const targetStr = account?.examTargetDate || '2027-05-01';
    const target = new Date(targetStr);
    const diff = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return Number.isFinite(diff) && diff > 0 ? diff : 0;
  }, [account?.examTargetDate]);

  const handleToggleFlag = (code: string, name: string) => {
    const current = cache.flagged || [];
    const exists = current.some((f) => f.code === code);
    const nextFlagged = exists
      ? current.filter((f) => f.code !== code)
      : [...current, { code, name }];
    persistCache({ ...cache, flagged: nextFlagged });
  };

  const handleOpenPdf = (path: string, title: string, code?: string) => {
    if (code) {
      const currentRecent = cache.recent_papers || [];
      const nextRecent = [
        { name: title, path, code },
        ...currentRecent.filter((p) => p.code !== code),
      ].slice(0, 4);
      persistCache({ ...cache, recent_papers: nextRecent });
    }
    setPdfModal({ path, title });
  };

  const handleAddScoreLog = (
    marks: number,
    total: number,
    notes: string,
    name: string,
    meta?: LogScoreMetadata
  ) => {
    const currentLogs = cacheRef.current.logs || [];
    const newEntry: PaperLog = {
      id: Date.now(),
      name,
      marks,
      total,
      notes,
      date: new Date().toLocaleDateString(),
      ...(meta?.subject ? { subject: meta.subject } : {}),
      ...(meta?.paper ? { paper: meta.paper } : {}),
      ...(meta?.grade ? { grade: meta.grade } : {}),
      ...(typeof meta?.cutoffA === 'number' ? { cutoffA: meta.cutoffA } : {}),
    };
    persistCache({ ...cacheRef.current, logs: [newEntry, ...currentLogs] });
  };

  const handleToggleQuestionCompleted = useCallback(
    (questionId: string) => {
      const current = cacheRef.current;
      const existing = current.completed_questions || [];
      const exists = existing.includes(questionId);
      const next = exists
        ? existing.filter((id) => id !== questionId)
        : [questionId, ...existing];
      persistCache({ ...current, completed_questions: next });
    },
    [persistCache]
  );

  const handleMarkQuestionCompleted = useCallback(
    (questionId: string) => {
      const current = cacheRef.current;
      const existing = current.completed_questions || [];
      if (existing.includes(questionId)) return;
      persistCache({ ...current, completed_questions: [questionId, ...existing] });
    },
    [persistCache]
  );

  const handleToggleQuestionReview = useCallback(
    (q: QuestionItem) => {
      const current = cacheRef.current;
      const existing = current.review_questions || [];
      const qId = String(q.id);
      const exists = existing.some((item) => item.id === qId);
      const next = exists
        ? existing.filter((item) => item.id !== qId)
        : [
            {
              id: qId,
              subject_code: String(q.subject_code),
              ...(q.paper !== undefined ? { paper: String(q.paper) } : {}),
              ...(q.paper_code ? { paper_code: q.paper_code } : {}),
              ...(q.topic ? { topic: q.topic } : {}),
              ...(q.q_image_path ? { q_image_path: q.q_image_path } : {}),
              ...(q.ms_image_path ? { ms_image_path: q.ms_image_path } : {}),
              ...(q.answer ? { answer: q.answer } : {}),
              addedAt: new Date().toISOString().slice(0, 10),
            },
            ...existing,
          ];
      persistCache({ ...current, review_questions: next });
    },
    [persistCache]
  );

  const handleAddQuestionReview = useCallback(
    (q: QuestionItem) => {
      const current = cacheRef.current;
      const existing = current.review_questions || [];
      const qId = String(q.id);
      if (existing.some((item) => item.id === qId)) return;
      const next = [
        {
          id: qId,
          subject_code: String(q.subject_code),
          ...(q.paper !== undefined ? { paper: String(q.paper) } : {}),
          ...(q.paper_code ? { paper_code: q.paper_code } : {}),
          ...(q.topic ? { topic: q.topic } : {}),
          ...(q.q_image_path ? { q_image_path: q.q_image_path } : {}),
          ...(q.ms_image_path ? { ms_image_path: q.ms_image_path } : {}),
          ...(q.answer ? { answer: q.answer } : {}),
          addedAt: new Date().toISOString().slice(0, 10),
        },
        ...existing,
      ];
      persistCache({ ...current, review_questions: next });
    },
    [persistCache]
  );

  const handleSetMistakeTag = useCallback(
    (questionId: string, tag: MistakeTag | null, subjectCode: string, topic?: string) => {
      const current = cacheRef.current;
      const prevTags = { ...(current.mistake_tags || {}) };
      if (!tag) {
        delete prevTags[questionId];
      } else {
        prevTags[questionId] = {
          tag,
          subject_code: subjectCode,
          ...(topic ? { topic } : {}),
          updatedAt: new Date().toISOString().slice(0, 10),
        };
      }
      persistCache({ ...current, mistake_tags: prevTags });
    },
    [persistCache]
  );

  const handleSetFlashcardProgress = useCallback(
    (cardId: string, status: 'learning' | 'mastered') => {
      const current = cacheRef.current;
      const prevMap = { ...(current.flashcards_progress || {}) };
      prevMap[cardId] = {
        status,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      persistCache({ ...current, flashcards_progress: prevMap });
    },
    [persistCache]
  );

  const handleCompleteOnboarding = useCallback(() => {
    setTourOpen(false);
    const current = cacheRef.current;
    if (!current.onboarding_completed) {
      persistCache({ ...current, onboarding_completed: true });
    }
  }, [persistCache]);

  const handleSetTopicConfidence = (
    subject: string,
    topic: string,
    status: Exclude<TopicConfidence, 'none'>
  ) => {
    const nextTopics = {
      ...(cache.topics || {}),
      [subject]: {
        ...((cache.topics || {})[subject] || {}),
        [topic]: status,
      },
    };
    persistCache({ ...cache, topics: nextTopics });
  };

  if (bootstrappingSession && !authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5F0] dark:bg-[#141615] text-[#5A5F58] dark:text-[#A3A69E] text-xs font-mono">
        Loading workspace...
      </div>
    );
  }

  if (!authenticated || !account) {
    return (
      <>
        <AuthScreen
          onSuccess={handleLoginSuccess}
          colorMode={preLoginColorMode}
          onToggleColorMode={handleTogglePreLoginColorMode}
          verifyingToken={verifyingToken}
          verifyError={verifyError}
          onClearVerifyError={() => setVerifyError('')}
          onVerifyToken={handleVerifyEmailToken}
          resetToken={resetToken}
          onClearResetToken={() => setResetToken(null)}
          googleClientId={googleClientId}
          onOpenLegal={(section) => setLegalModal(section)}
        />
        <TermsModal
          open={legalModal !== null}
          initialSection={legalModal || 'terms'}
          onClose={() => setLegalModal(null)}
        />
        <CookieBanner
          forceOpen={cookieBannerForced}
          onDismissForce={() => setCookieBannerForced(false)}
          onOpenLegal={(section) => setLegalModal(section)}
        />
      </>
    );
  }

  const defaultSubject = account.targetSubjects[0] || '9701';
  const studyLevel: StudyLevel = account.preferences.studyLevel || 'ALL';
  const isCompact = account.preferences.density === 'compact';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F5F0] dark:bg-[#141615] text-[#1E211E] dark:text-[#ECEBE6]">
      <PortalHeader
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        userName={account.name}
        streak={cache.streak || 0}
        daysToExam={daysToExam}
        examSessionLabel={account.examSessionLabel || 'May/June 2027'}
        timerSeconds={timerSeconds}
        timerRunning={timerRunning}
        defaultTimerMinutes={account.preferences.defaultTimerMinutes || 75}
        onToggleTimer={() => {
          unlockAudio();
          setTimerRunning((r) => {
            if (r && elapsedStudySecRef.current >= 30) {
              elapsedStudySecRef.current = 0;
              handleAddStudyMinutes(1);
            }
            return !r;
          });
        }}
        onPresetTimer={(minutes) => {
          unlockAudio();
          setTimerRunning(false);
          setTimerSeconds(minutes * 60);
        }}
        onResetTimer={() => {
          setTimerRunning(false);
          if (elapsedStudySecRef.current >= 30) {
            elapsedStudySecRef.current = 0;
            handleAddStudyMinutes(1);
          } else {
            elapsedStudySecRef.current = 0;
          }
          setTimerSeconds(0);
        }}
        colorMode={account.preferences.colorMode}
        onToggleColorMode={handleToggleColorMode}
        studyLevel={studyLevel}
        onChangeStudyLevel={(lvl) => void handleChangeStudyLevel(lvl)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 sm:py-7 pb-24 lg:pb-8 flex-1 w-full space-y-6">
          {(activeTab === 'practice' || activeTab === 'notes') && (
            <div className="bg-white dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] px-4 py-2.5 rounded-xl flex items-center gap-3 shadow-[0_1px_4px_rgba(24,24,21,0.03)] no-print">
            <Search className="w-4 h-4 text-[#5A5F58] dark:text-[#9C9F97] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search past papers, codes, formulas, or syllabus guides..."
              className="w-full bg-transparent text-sm text-[#1E211E] dark:text-[#ECEBE6] placeholder-[#8A8E85] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="text-[#5A5F58] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {activeTab === 'practice' && (
          <PracticeTab
            searchQuery={searchQuery}
            defaultSubjectCode={defaultSubject}
            studyLevel={studyLevel}
            onChangeStudyLevel={(lvl) => void handleChangeStudyLevel(lvl)}
            compact={isCompact}
            logs={cache.logs || []}
            flagged={cache.flagged || []}
            recentPapers={cache.recent_papers || []}
            onToggleFlag={handleToggleFlag}
            onOpenPdf={handleOpenPdf}
            onOpenSplit={(g) => setSplitGroup(g)}
            onOpenMcq={(vCode, name, pdfPath, msPath) =>
              setMcqModal({ key: vCode, name, pdfPath, msPath })
            }
            onOpenLog={(name) => setLogModalPaper(name)}
            onNotify={notify}
          />
        )}

        {activeTab === 'checklist' && (
          <TopicsTab
            defaultSubjectCode={defaultSubject}
            studyLevel={studyLevel}
            onChangeStudyLevel={(lvl) => void handleChangeStudyLevel(lvl)}
            topicsState={cache.topics || {}}
            onSetConfidence={handleSetTopicConfidence}
          />
        )}

        {activeTab === 'notes' && (
          <NotesTab
            searchQuery={searchQuery}
            onReadNote={(note) => setNoteModal(note)}
            onOpenPdf={(path, title) => handleOpenPdf(path, title)}
          />
        )}

        {activeTab === 'flashcards' && (
          <FlashcardsTab
            defaultSubjectCode={defaultSubject}
            studyLevel={studyLevel}
            onChangeStudyLevel={(lvl) => void handleChangeStudyLevel(lvl)}
            progressMap={cache.flashcards_progress || {}}
            onSetProgress={handleSetFlashcardProgress}
            onNotify={notify}
          />
        )}

        {activeTab === 'tracker' && (
          <StatsTab
            currentUserName={account.name}
            cache={cache}
            onUpdateGoal={(goal) => persistCache({ ...cache, goal })}
            onAddStudyMinutes={(mins, dateKey) => {
              handleAddStudyMinutes(mins, dateKey);
              notify(`Logged ${mins}m study session.`, 'success');
            }}
            onDeleteLog={(id) =>
              persistCache({
                ...cache,
                logs: (cache.logs || []).filter((l) => l.id !== id),
              })
            }
            onToggleFlag={handleToggleFlag}
            onImportPeer={(peerUser, peerLogs) =>
              persistCache({
                ...cache,
                peer_data: { ...(cache.peer_data || {}), [peerUser]: peerLogs },
              })
            }
            onRestoreBackup={(restored) =>
              persistCache({
                ...cache,
                logs: restored.logs || cache.logs || [],
                flagged: restored.flagged || cache.flagged || [],
                topics: restored.topics || cache.topics || {},
                study_minutes: restored.study_minutes || cache.study_minutes || {},
                completed_questions: restored.completed_questions || cache.completed_questions || [],
                review_questions: restored.review_questions || cache.review_questions || [],
                mistake_tags: restored.mistake_tags || cache.mistake_tags || {},
                flashcards_progress: restored.flashcards_progress || cache.flashcards_progress || {},
                goal: restored.goal || cache.goal || '5',
              })
            }
            onDrillWeakTopics={(subj, targetTopics) => {
              setPresetDrill({ subject: subj, topics: targetTopics, nonce: Date.now() });
              handleSelectTab('generator');
              notify(
                `Loaded ${targetTopics.length} topic${targetTopics.length === 1 ? '' : 's'} in Generator.`
              );
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'timetable' && <TimetableTab />}

        {activeTab === 'generator' && (
          <GeneratorTab
            defaultSubjectCode={defaultSubject}
            studyLevel={studyLevel}
            onChangeStudyLevel={(lvl) => void handleChangeStudyLevel(lvl)}
            presetDrill={presetDrill}
            completedQuestionIds={cache.completed_questions || []}
            reviewQuestions={cache.review_questions || []}
            mistakeTags={cache.mistake_tags || {}}
            onToggleCompleted={handleToggleQuestionCompleted}
            onMarkCompleted={handleMarkQuestionCompleted}
            onToggleReview={handleToggleQuestionReview}
            onAddReview={handleAddQuestionReview}
            onSetMistakeTag={handleSetMistakeTag}
            onMergeLocalCompleted={(localIds) => {
              const merged = Array.from(
                new Set([...(cacheRef.current.completed_questions || []), ...localIds])
              );
              if (merged.length > (cacheRef.current.completed_questions || []).length) {
                persistCache({ ...cacheRef.current, completed_questions: merged });
              }
            }}
            onLogWorksheet={(marks, total, paperName, subjectCode) => {
              handleAddScoreLog(marks, total, 'Topical worksheet self-check', paperName, {
                subject: subjectCode,
              });
              notify(`Logged worksheet score: ${marks}/${total}`, 'success');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'account' && (
          <AccountTab
            account={account}
            cache={cache}
            onAccountUpdated={(updated) => {
              const lvl = updated.preferences?.studyLevel;
              if (lvl === 'AS' || lvl === 'A2' || lvl === 'ALL') {
                saveStudyLevelFallback(updated.id, lvl);
              }
              setAccount(updated);
            }}
            onUpdateGoal={(goal) => persistCache({ ...cache, goal })}
            onClearedData={() => {
              setCache({});
              saveLocalMirror(account.id, {});
            }}
            onDeletedAccount={() => {
              localStorage.removeItem(`portal_cache_${account.id}`);
              resetToAuth();
              notify('Your account has been permanently deleted.');
            }}
            onReplayTour={() => setTourOpen(true)}
            onLogout={resetToAuth}
            onNotify={notify}
            onOpenLegal={(section) => setLegalModal(section)}
            onOpenCookiePrefs={() => setCookieBannerForced(true)}
          />
          )}

          <footer className="pt-6 pb-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A5F58] dark:text-[#9C9F97] no-print">
            <span>A-Level Desk · Independent CAIE Revision Workspace</span>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setLegalModal('terms')}
                className="hover:text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="hover:text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                Cookies &amp; Privacy
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setCookieBannerForced(true)}
                className="hover:text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                Cookie Preferences
              </button>
            </div>
          </footer>
        </main>
      </div>

      <OnboardingTour
        open={authenticated && cacheLoaded && tourOpen}
        userName={account.name}
        onSelectTab={handleSelectTab}
        onComplete={handleCompleteOnboarding}
      />

      {scrollState.hasOverflow && (
        <div
          aria-label="Page scroll controls"
          className="hidden lg:inline-flex fixed bottom-4 right-4 z-40 items-center gap-1 bg-white/95 dark:bg-[#1B1E1C]/95 backdrop-blur border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-xl p-1 shadow-md no-print"
        >
          <button
            type="button"
            disabled={!scrollState.canScrollUp}
            onClick={() =>
              window.scrollBy({
                top: -Math.round(window.innerHeight * 0.78),
                behavior: 'smooth',
              })
            }
            aria-label="Scroll page up"
            title="Page Up"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg text-[#1E211E] dark:text-[#ECEBE6] hover:bg-[#EDEBE4] dark:hover:bg-[#242826] disabled:opacity-35 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-default"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Up</span>
          </button>
          <button
            type="button"
            disabled={!scrollState.canScrollDown}
            onClick={() =>
              window.scrollBy({
                top: Math.round(window.innerHeight * 0.78),
                behavior: 'smooth',
              })
            }
            aria-label="Scroll page down"
            title="Page Down"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg text-[#1E211E] dark:text-[#ECEBE6] hover:bg-[#EDEBE4] dark:hover:bg-[#242826] disabled:opacity-35 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-default"
          >
            <span>Down</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {scrollState.canScrollUp && (
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Jump to top"
              title="Back to top"
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--accent-solid)] text-[var(--accent-fg)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Top</span>
            </button>
          )}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 bg-stone-900 dark:bg-stone-100 text-stone-100 dark:text-stone-900 text-xs font-medium px-4 py-3 rounded-lg shadow-xl flex items-center gap-3 max-w-sm no-print"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <PdfViewerModal
        filePath={pdfModal?.path || null}
        title={pdfModal?.title || ''}
        onClose={() => setPdfModal(null)}
      />

      <SplitSolverModal
        group={splitGroup}
        onClose={() => setSplitGroup(null)}
        onOpenLog={(name) => setLogModalPaper(name)}
      />

      <NoteReaderModal
        note={noteModal}
        onClose={() => setNoteModal(null)}
        onOpenPdf={(path, title) => handleOpenPdf(path, title)}
      />

      <McqSolverModal
        paperKey={mcqModal?.key || null}
        paperName={mcqModal?.name || ''}
        pdfPath={mcqModal?.pdfPath || null}
        msPath={mcqModal?.msPath || null}
        onClose={() => setMcqModal(null)}
        onSaveScore={(score, total, name) => {
          handleAddScoreLog(
            score,
            total,
            `Auto-graded via Interactive MCQ Solver (${score}/${total})`,
            `${name} (Interactive MCQ)`
          );
          notify(`Saved MCQ score: ${score}/${total}`, 'success');
        }}
      />

      <LogScoreModal
        paperName={logModalPaper}
        onClose={() => setLogModalPaper(null)}
        onSubmit={(marks, total, notes, meta) => {
          if (logModalPaper) {
            handleAddScoreLog(marks, total, notes, logModalPaper, meta);
            notify(`Logged score for ${logModalPaper}`, 'success');
          }
          setLogModalPaper(null);
        }}
      />

      <TermsModal
        open={legalModal !== null}
        initialSection={legalModal || 'terms'}
        onClose={() => setLegalModal(null)}
      />

      <CookieBanner
        forceOpen={cookieBannerForced}
        onDismissForce={() => setCookieBannerForced(false)}
        onOpenLegal={(section) => setLegalModal(section)}
      />
    </div>
  );
}
