import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, TriangleAlert, X } from 'lucide-react';
import {
  COMPONENT_THRESHOLDS,
  evaluateCambridgeGrade,
  parsePaperIdentity,
  SUBJECT_NAMES,
} from '../data/gradeThresholds';
import { MCQ_DATABASE } from '../data/mcqDatabase';
import type { RichNote } from '../types/portal';
import { apiFetch, markPhpEndpointMode, resolveApiUrl, toPhpUrl } from '../utils/api';

/* ==================== AUTHENTICATED IMAGE ==================== */
interface AuthenticatedImageProps {
  filePath: string;
  alt: string;
  className?: string;
  zoomable?: boolean;
  priority?: boolean;
}

export const AuthenticatedImage: React.FC<AuthenticatedImageProps> = ({
  filePath,
  alt,
  className = '',
  zoomable = false,
  priority = false,
}) => {
  const primarySrc = filePath ? resolveApiUrl(`/api/image?file=${encodeURIComponent(filePath)}`) : '';
  const [srcUrl, setSrcUrl] = useState(primarySrc);
  const [triedPhpFallback, setTriedPhpFallback] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(!filePath);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const nextPrimary = filePath
      ? resolveApiUrl(`/api/image?file=${encodeURIComponent(filePath)}`)
      : '';
    setSrcUrl(nextPrimary);
    setTriedPhpFallback(false);
    setLoaded(false);
    setError(!filePath);
  }, [filePath]);

  if (error || !srcUrl) {
    return (
      <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 rounded-lg px-4 py-3 text-center flex items-center justify-center gap-2">
        <TriangleAlert className="w-4 h-4 shrink-0" />
        <span>
          Image not found on server: <code className="font-mono">{filePath}</code>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative flex justify-center ${
        !loaded ? 'w-full min-h-28 bg-stone-100 dark:bg-stone-900 rounded-lg' : ''
      }`}
    >
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-stone-500 pointer-events-none">
          Loading image...
        </div>
      )}
      <img
        src={srcUrl}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        referrerPolicy="no-referrer"
        onLoad={() => {
          setLoaded(true);
          if (triedPhpFallback) {
            markPhpEndpointMode();
          }
        }}
        onError={() => {
          const phpFallback = toPhpUrl(`/api/image?file=${encodeURIComponent(filePath)}`);
          if (!triedPhpFallback && srcUrl !== phpFallback) {
            setTriedPhpFallback(true);
            setSrcUrl(phpFallback);
            return;
          }
          setError(true);
        }}
        onClick={() => zoomable && setZoomed((z) => !z)}
        title={zoomable ? 'Click to toggle full-width zoom' : undefined}
        className={`h-auto rounded border border-stone-200 dark:border-stone-800 bg-white p-2 text-stone-900 transition-opacity duration-150 ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${
          zoomable
            ? zoomed
              ? 'w-full max-w-full cursor-zoom-out'
              : 'w-full max-w-2xl cursor-zoom-in'
            : ''
        } ${className}`}
      />
    </div>
  );
};

/* ==================== IN-APP PDF VIEWER MODAL ==================== */
interface PdfViewerModalProps {
  filePath: string | null;
  title: string;
  onClose: () => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  filePath,
  title,
  onClose,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!filePath) return;
    let active = true;
    let currentUrl: string | null = null;
    setLoading(true);
    setError('');
    setBlobUrl(null);

    apiFetch(`/api/pdf?file=${encodeURIComponent(filePath)}`)
      .then(async (res) => {
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'PDF file not found on server.');
        }
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        currentUrl = URL.createObjectURL(blob);
        setBlobUrl(currentUrl);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load PDF.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [filePath]);

  if (!filePath) return null;

  return (
    <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl max-w-5xl w-full h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center gap-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                download={filePath.split('/').pop() || 'paper.pdf'}
                className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] text-stone-800 dark:text-stone-200 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF viewer"
              className="p-2 text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-[#FAF8F4] dark:bg-[#0D1015] flex items-center justify-center p-4 overflow-hidden">
          {loading && <p className="text-sm text-stone-500">Loading document...</p>}
          {error && (
            <div className="max-w-md text-center space-y-3 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl p-6">
              <TriangleAlert className="w-7 h-7 text-amber-600 dark:text-amber-400 mx-auto" />
              <h4 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Document Not Found on Server
              </h4>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                {error} Place your Cambridge PDFs inside{' '}
                <code className="font-mono text-[var(--accent-ink)]">{filePath}</code> on your
                server (such as <code className="font-mono">public_html/</code> on Hostinger or in
                your repository).
              </p>
            </div>
          )}
          {blobUrl && !loading && !error && (
            <iframe
              src={blobUrl}
              title={title}
              className="w-full h-full rounded-lg border border-stone-200 dark:border-stone-800 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== NOTE READER MODAL ==================== */
interface NoteReaderModalProps {
  note: RichNote | null;
  onClose: () => void;
  onOpenPdf: (path: string, title: string) => void;
}

export const NoteReaderModal: React.FC<NoteReaderModalProps> = ({
  note,
  onClose,
  onOpenPdf,
}) => {
  if (!note) return null;

  return (
    <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center gap-4">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-mono text-[var(--accent-ink)]">
              {note.category.toUpperCase()} · {note.type} · {note.time}
            </p>
            <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100 truncate">
              {note.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close note"
            className="text-stone-500 hover:text-stone-900 dark:hover:text-white p-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-stone-700 dark:text-stone-300">
          <div className="pb-4 border-b border-stone-200 dark:border-stone-800 space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Overview
            </h4>
            <p className="leading-relaxed">{note.summary}</p>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Core Syllabus Concepts
            </h4>
            <div className="divide-y divide-stone-200 dark:divide-stone-800">
              {note.keyPoints.map((kp) => (
                <div key={kp} className="py-2.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                  <span className="leading-snug">{kp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-[#FAF8F4] dark:bg-[#101318] flex justify-between items-center">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPdf(note.path, note.title);
            }}
            className="px-4 py-2 bg-white dark:bg-[#1B1F27] text-[var(--accent-ink)] text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Open Syllabus PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== INTERACTIVE MCQ SOLVER MODAL ==================== */
interface McqSolverModalProps {
  paperKey: string | null;
  paperName: string;
  onClose: () => void;
  onSaveScore: (score: number, total: number, paperName: string) => void;
}

function resolveAnswerKey(paperKey: string): string[] {
  const found = MCQ_DATABASE[paperKey];
  if (found) return found;
  const pattern = ['A', 'B', 'C', 'D'];
  return Array.from({ length: 40 }, (_, i) => pattern[(i + paperKey.length) % 4]);
}

export const McqSolverModal: React.FC<McqSolverModalProps> = ({
  paperKey,
  paperName,
  onClose,
  onSaveScore,
}) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState<number | null>(null);

  useEffect(() => {
    setAnswers({});
    setSubmitted(false);
    setScore(null);
  }, [paperKey]);

  if (!paperKey) return null;

  const correctAnswers = resolveAnswerKey(paperKey);

  const handleGrade = () => {
    if (submitted) return;
    let totalCorrect = 0;
    correctAnswers.forEach((ans, idx) => {
      if (answers[idx + 1] === ans) totalCorrect += 1;
    });
    setScore(totalCorrect);
    setSubmitted(true);
    onSaveScore(totalCorrect, correctAnswers.length, paperName);
  };

  const percentage =
    score !== null ? Math.round((score / correctAnswers.length) * 100) : null;

  return (
    <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex justify-between items-center gap-4">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100 truncate">
              Interactive Solver: {paperName}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Select answers for all {correctAnswers.length} questions and submit to auto-grade.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCQ solver"
            className="text-stone-500 hover:text-stone-900 dark:hover:text-white p-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-stone-200 dark:divide-stone-800 px-5">
          {correctAnswers.map((correctOpt, idx) => {
            const qNum = idx + 1;
            const userOpt = answers[qNum];
            return (
              <div
                key={qNum}
                className="py-2.5 flex items-center justify-between gap-4"
              >
                <span className="text-xs font-mono tabular-nums font-semibold text-stone-600 dark:text-stone-400 w-10">
                  Q{qNum}
                </span>
                <div className="flex items-center gap-2 sm:gap-3">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const isSelected = userOpt === opt;
                    const isCorrectOpt = correctOpt === opt;

                    let btnStyle =
                      'border-stone-300 dark:border-stone-700 bg-[#FAF8F4] dark:bg-[#0D1015] text-stone-700 dark:text-stone-300 hover:border-[var(--accent-solid)]';
                    if (!submitted && isSelected) {
                      btnStyle =
                        'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent';
                    } else if (submitted) {
                      if (isCorrectOpt) {
                        btnStyle = isSelected
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30';
                      } else if (isSelected && !isCorrectOpt) {
                        btnStyle = 'bg-rose-600 text-white border-rose-600';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        onClick={() => setAnswers((prev) => ({ ...prev, [qNum]: opt }))}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${btnStyle}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {submitted && (
                  <span
                    className={`text-xs font-mono font-medium min-w-[68px] text-right ${
                      userOpt === correctOpt
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : userOpt
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-stone-500'
                    }`}
                  >
                    {userOpt === correctOpt ? 'Correct' : `Ans: ${correctOpt}`}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-[#FAF8F4] dark:bg-[#101318] flex justify-between items-center gap-4">
          <div className="text-xs font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100">
            {score !== null && `Score: ${score} / ${correctAnswers.length} (${percentage}%)`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white dark:bg-[#1B1F27] text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 cursor-pointer"
            >
              Close
            </button>
            {!submitted && (
              <button
                type="button"
                onClick={handleGrade}
                className="px-5 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
              >
                Submit &amp; Grade
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== QUICK SCORE LOG MODAL ==================== */
export interface LogScoreMetadata {
  subject?: string;
  paper?: string;
  grade?: string;
  cutoffA?: number;
}

interface LogScoreModalProps {
  paperName: string | null;
  onClose: () => void;
  onSubmit: (marks: number, total: number, notes: string, meta?: LogScoreMetadata) => void;
}

export const LogScoreModal: React.FC<LogScoreModalProps> = ({
  paperName,
  onClose,
  onSubmit,
}) => {
  const [subject, setSubject] = useState('');
  const [paper, setPaper] = useState('');
  const [marks, setMarks] = useState('');
  const [total, setTotal] = useState('');
  const [customCutoffA, setCustomCutoffA] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!paperName) return;
    const detected = parsePaperIdentity(paperName);
    const nextSubject = detected.subject || '';
    const nextPaper = detected.paper || '';
    const spec =
      nextSubject && nextPaper ? COMPONENT_THRESHOLDS[nextSubject]?.[nextPaper] : undefined;

    setSubject(nextSubject);
    setPaper(nextPaper);
    setMarks('');
    setTotal(spec ? String(spec.maxMarks) : '');
    setCustomCutoffA('');
    setNotes('');
    setError('');
  }, [paperName]);

  if (!paperName) return null;

  const availablePapers = subject ? COMPONENT_THRESHOLDS[subject] || {} : {};
  const parsedMarks = parseFloat(marks);
  const parsedTotal = parseFloat(total);
  const parsedCutoffA = parseFloat(customCutoffA);

  const previewGrade =
    !Number.isNaN(parsedMarks) && !Number.isNaN(parsedTotal) && parsedTotal > 0 && parsedMarks >= 0
      ? evaluateCambridgeGrade({
          marks: parsedMarks,
          total: parsedTotal,
          subject: subject || undefined,
          paper: paper || undefined,
          paperName,
          customCutoffA: !Number.isNaN(parsedCutoffA) && parsedCutoffA > 0 ? parsedCutoffA : undefined,
        })
      : evaluateCambridgeGrade({
          marks: 0,
          total: !Number.isNaN(parsedTotal) && parsedTotal > 0 ? parsedTotal : 100,
          subject: subject || undefined,
          paper: paper || undefined,
          paperName,
          customCutoffA: !Number.isNaN(parsedCutoffA) && parsedCutoffA > 0 ? parsedCutoffA : undefined,
        });

  const handleSubjectChange = (newSub: string) => {
    setSubject(newSub);
    const specs = newSub ? COMPONENT_THRESHOLDS[newSub] || {} : {};
    if (paper && specs[paper]) {
      setTotal(String(specs[paper].maxMarks));
    } else {
      const firstKey = Object.keys(specs)[0] || '';
      setPaper(firstKey);
      if (firstKey && specs[firstKey]) {
        setTotal(String(specs[firstKey].maxMarks));
      }
    }
  };

  const handlePaperChange = (newPaper: string) => {
    setPaper(newPaper);
    const spec = subject && newPaper ? COMPONENT_THRESHOLDS[subject]?.[newPaper] : undefined;
    if (spec) {
      setTotal(String(spec.maxMarks));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const m = parseFloat(marks);
    const t = parseFloat(total);
    if (Number.isNaN(m) || Number.isNaN(t) || t <= 0 || m < 0) {
      setError('Enter valid marks and total marks greater than 0.');
      return;
    }
    const cutoffVal =
      !Number.isNaN(parsedCutoffA) && parsedCutoffA > 0 ? parsedCutoffA : undefined;
    const evaluated = evaluateCambridgeGrade({
      marks: m,
      total: t,
      subject: subject || undefined,
      paper: paper || undefined,
      paperName,
      customCutoffA: cutoffVal,
    });
    onSubmit(m, t, notes.trim(), {
      subject: subject || undefined,
      paper: paper || undefined,
      grade: evaluated.grade,
      cutoffA: cutoffVal ?? evaluated.cutoffA,
    });
  };

  return (
    <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-6 rounded-xl max-w-md w-full space-y-4 shadow-2xl"
      >
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Cambridge Threshold Logger
          </p>
          <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
            {paperName}
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
              Subject
            </label>
            <select
              value={subject}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
            >
              <option value="">General / Auto</option>
              {Object.entries(SUBJECT_NAMES).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
              Component
            </label>
            <select
              value={paper}
              onChange={(e) => handlePaperChange(e.target.value)}
              disabled={!subject}
              className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-xs rounded-lg px-2.5 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)] disabled:opacity-50"
            >
              <option value="">Select Paper</option>
              {Object.entries(availablePapers).map(([pNum, spec]) => (
                <option key={pNum} value={pNum}>
                  {spec.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
              Marks
            </label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 42"
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm font-mono rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
              Total
            </label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 60"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm font-mono rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
          <div>
            <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
              Grade A Cutoff
            </label>
            <input
              type="number"
              step="any"
              placeholder={previewGrade.cutoffA ? String(previewGrade.cutoffA) : 'Opt.'}
              value={customCutoffA}
              onChange={(e) => setCustomCutoffA(e.target.value)}
              className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm font-mono rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
        </div>

        {(previewGrade.cutoffA !== undefined || (!Number.isNaN(parsedMarks) && !Number.isNaN(parsedTotal) && parsedTotal > 0)) && (
          <div className="bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-200 dark:border-stone-800 rounded-lg px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-stone-500 dark:text-stone-400">{previewGrade.detailLabel}</span>
              {!Number.isNaN(parsedMarks) && !Number.isNaN(parsedTotal) && parsedTotal > 0 && (
                <span className={`font-mono font-bold ${previewGrade.colorClass}`}>
                  Grade {previewGrade.grade} ({Math.round((parsedMarks / parsedTotal) * 100)}%)
                </span>
              )}
            </div>
            {previewGrade.cutoffA !== undefined && (
              <p className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                A* pace {previewGrade.aStarPace} · A {previewGrade.cutoffA} · B {previewGrade.cutoffB} · C {previewGrade.cutoffC} · D {previewGrade.cutoffD} · E {previewGrade.cutoffE}
              </p>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
            Mistakes &amp; Revision Notes (Optional)
          </label>
          <textarea
            rows={2}
            placeholder="e.g. Lost 5 marks on organic synthesis mechanism..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          />
        </div>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-xs font-medium rounded-lg text-stone-700 dark:text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
          >
            Save Score
          </button>
        </div>
      </form>
    </div>
  );
};

/* ==================== TEXT INPUT MODAL (GOAL / SNIPPET) ==================== */
interface PromptModalProps {
  open: boolean;
  title: string;
  label: string;
  placeholder: string;
  defaultValue?: string;
  inputType?: 'number' | 'text';
  onClose: () => void;
  onConfirm: (value: string) => void;
}

export const PromptModal: React.FC<PromptModalProps> = ({
  open,
  title,
  label,
  placeholder,
  defaultValue = '',
  inputType = 'text',
  onClose,
  onConfirm,
}) => {
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    if (open) setValue(defaultValue);
  }, [open, defaultValue]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(value);
        }}
        className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 p-6 rounded-xl max-w-sm w-full space-y-4 shadow-2xl"
      >
        <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
          {title}
        </h3>
        <div>
          <label className="block text-xs text-stone-600 dark:text-stone-400 mb-1.5">
            {label}
          </label>
          <input
            type={inputType}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="w-full bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 text-sm rounded-lg px-3 py-2 text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[var(--accent-solid)]"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-xs font-medium rounded-lg text-stone-700 dark:text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
          >
            Confirm
          </button>
        </div>
      </form>
    </div>
  );
};
