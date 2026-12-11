import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Maximize2,
  Minimize2,
  RotateCcw,
  TriangleAlert,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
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
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomPct, setZoomPct] = useState(150);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  useEffect(() => {
    const nextPrimary = filePath
      ? resolveApiUrl(`/api/image?file=${encodeURIComponent(filePath)}`)
      : '';
    setSrcUrl(nextPrimary);
    setTriedPhpFallback(false);
    setLoaded(false);
    setError(!filePath);
    setZoomOpen(false);
  }, [filePath]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomPct((z) => Math.min(300, z + 25));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoomPct((z) => Math.max(75, z - 25));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomPct(100);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  if (error || !srcUrl) {
    return (
      <div className="text-xs text-[#B4690E] dark:text-[#E3A04F] bg-[#FDF8EE] dark:bg-[#281F12] border border-[#E5CFA8] dark:border-[#533D1B] rounded-[10px] px-4 py-3 text-center flex items-center justify-center gap-2">
        <TriangleAlert className="w-4 h-4 shrink-0" />
        <span>
          Image not found on server: <code className="font-mono">{filePath}</code>
        </span>
      </div>
    );
  }

  return (
    <>
      <div
        className={`relative group flex justify-center ${
          !loaded ? 'w-full min-h-28 bg-[#EDEBE4] dark:bg-[#171A18] rounded-[10px]' : ''
        }`}
      >
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-[#5A5F58] dark:text-[#9C9F97] pointer-events-none">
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
          onClick={() => {
            if (!zoomable) return;
            setZoomPct(150);
            setZoomOpen(true);
          }}
          title={zoomable ? 'Click to zoom in' : undefined}
          className={`h-auto rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] bg-white p-2 text-[#1E211E] transition-opacity duration-150 ${
            loaded ? 'opacity-100' : 'opacity-0'
          } ${zoomable ? 'w-full max-w-2xl cursor-zoom-in' : ''} ${className}`}
        />

        {zoomable && loaded && (
          <button
            type="button"
            onClick={() => {
              setZoomPct(150);
              setZoomOpen(true);
            }}
            aria-label={`Zoom in on ${alt}`}
            className="no-print absolute top-2 right-2 px-2 py-1 bg-[#1E211E]/85 hover:bg-[#1E211E] text-white text-[11px] font-semibold rounded-md inline-flex items-center gap-1 opacity-85 group-hover:opacity-100 transition-opacity cursor-pointer shadow"
          >
            <ZoomIn className="w-3 h-3" />
            <span>Zoom</span>
          </button>
        )}
      </div>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#141615]/85 backdrop-blur-sm flex flex-col p-3 sm:p-5 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`${alt} zoom viewer`}
        >
          <div className="bg-[#FAF9F5] dark:bg-[#171A18] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-t-[12px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
              <Maximize2 className="w-4 h-4 text-[var(--accent-ink)]" />
              <span>{alt}</span>
              <span className="text-[#5A5F58] dark:text-[#9C9F97] font-normal hidden sm:inline">
                · Click &amp; drag to pan
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={zoomPct <= 75}
                onClick={() => setZoomPct((z) => Math.max(75, z - 25))}
                aria-label="Zoom out"
                className="px-2.5 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ZoomOut className="w-3.5 h-3.5" />
                <span>−</span>
              </button>
              <span className="px-2.5 py-1 text-xs font-mono tabular-nums font-semibold text-[#1E211E] dark:text-[#ECEBE6] min-w-[54px] text-center">
                {zoomPct}%
              </span>
              <button
                type="button"
                disabled={zoomPct >= 300}
                onClick={() => setZoomPct((z) => Math.min(300, z + 25))}
                aria-label="Zoom in"
                className="px-2.5 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>+</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                className="px-2.5 py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>100%</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close zoom viewer"
                className="ml-1 px-2.5 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            onMouseDown={(e) => {
              const el = viewportRef.current;
              if (!el) return;
              dragStateRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                scrollLeft: el.scrollLeft,
                scrollTop: el.scrollTop,
              };
            }}
            onMouseMove={(e) => {
              const el = viewportRef.current;
              if (!el || !dragStateRef.current.active) return;
              el.scrollLeft = dragStateRef.current.scrollLeft - (e.clientX - dragStateRef.current.startX);
              el.scrollTop = dragStateRef.current.scrollTop - (e.clientY - dragStateRef.current.startY);
            }}
            onMouseUp={() => {
              dragStateRef.current.active = false;
            }}
            onMouseLeave={() => {
              dragStateRef.current.active = false;
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setZoomOpen(false);
              }
            }}
            className="flex-1 bg-[#E7E5DE] dark:bg-[#101211] border-x border-b border-[#E4E2DA] dark:border-[#2B2F2C] rounded-b-[12px] overflow-auto p-6 cursor-grab active:cursor-grabbing"
          >
            <div className="min-w-full min-h-full flex items-start justify-center">
              <img
                src={srcUrl}
                alt={`${alt} zoomed`}
                draggable={false}
                style={{ width: `${Math.round((zoomPct / 100) * 680)}px`, maxWidth: 'none' }}
                className="h-auto rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] bg-white p-3 shadow-xl select-none"
              />
            </div>
          </div>
        </div>
      )}
    </>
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
  const [pdfZoom, setPdfZoom] = useState<number>(100);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!filePath) return;
    let active = true;
    let currentUrl: string | null = null;
    setLoading(true);
    setError('');
    setBlobUrl(null);
    setPdfZoom(100);
    setIsMaximized(false);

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

  useEffect(() => {
    if (!filePath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMaximized) {
          setIsMaximized(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filePath, isMaximized, onClose]);

  if (!filePath) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        isMaximized ? 'bg-[#101211] p-0' : 'bg-[#141615]/75 backdrop-blur-sm p-0 sm:p-5'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`bg-[#FFFFFF] dark:bg-[#1B1E1C] flex flex-col shadow-2xl overflow-hidden w-full ${
          isMaximized
            ? 'max-w-none h-[100dvh] rounded-none border-0'
            : 'border-0 sm:border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-none sm:rounded-[12px] max-w-6xl h-[100dvh] sm:h-[92vh]'
        }`}
      >
        <div className="px-3 sm:px-5 h-[54px] bg-[#FAF9F5] dark:bg-[#171A18] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex justify-between items-center gap-2 sm:gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            <h3 className="text-xs sm:text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {blobUrl && (
              <>
                <button
                  type="button"
                  disabled={pdfZoom <= 50}
                  onClick={() => setPdfZoom((z) => Math.max(50, z - 25))}
                  aria-label="Zoom out PDF"
                  className="p-2 sm:px-2 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1 text-[11px] sm:text-xs font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97] min-w-[38px] sm:min-w-[46px] text-center">
                  {pdfZoom}%
                </span>
                <button
                  type="button"
                  disabled={pdfZoom >= 250}
                  onClick={() => setPdfZoom((z) => Math.min(250, z + 25))}
                  aria-label="Zoom in PDF"
                  className="p-2 sm:px-2 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsMaximized((m) => !m)}
              aria-label={isMaximized ? 'Exit fullscreen' : 'Maximize paper'}
              title={isMaximized ? 'Exit fullscreen' : 'Maximize paper'}
              className="p-2 sm:px-2.5 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-solid)]"
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              )}
              <span className="hidden sm:inline">{isMaximized ? 'Exit Fullscreen' : 'Maximize'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF viewer"
              className="p-2 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={`flex-1 bg-[#E7E5DE] dark:bg-[#101211] flex items-center justify-center overflow-hidden ${
            isMaximized ? 'p-0' : 'p-1.5 sm:p-4'
          }`}
        >
          {loading && <p className="text-sm text-[#5A5F58] dark:text-[#9C9F97]">Loading document...</p>}
          {error && (
            <div className="max-w-md text-center space-y-3 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-6 m-4">
              <TriangleAlert className="w-7 h-7 text-[#B4690E] dark:text-[#E3A04F] mx-auto" />
              <h4 className="text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6]">
                Document Not Found on Server
              </h4>
              <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97] leading-relaxed">
                {error} Place your Cambridge PDFs inside{' '}
                <code className="font-mono text-[var(--accent-ink)]">{filePath}</code> on your
                server (such as <code className="font-mono">public_html/</code> on Hostinger or in
                your repository).
              </p>
            </div>
          )}
          {blobUrl && !loading && !error && (
            <iframe
              key={`${blobUrl}-${pdfZoom}`}
              src={`${blobUrl}#zoom=${pdfZoom}`}
              title={title}
              className={`w-full h-full bg-white ${
                isMaximized ? 'border-0 rounded-none' : 'rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C]'
              }`}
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
    <div className="fixed inset-0 bg-[#141615]/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#FAF9F5] dark:bg-[#171A18] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex justify-between items-center gap-4">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-mono text-[var(--accent-ink)]">
              {note.category.toUpperCase()} · {note.type} · {note.time}
            </p>
            <h3 className="font-display text-lg font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] truncate">
              {note.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close note"
            className="text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] p-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-[#1E211E] dark:text-[#ECEBE6]">
          <div className="pb-4 border-b border-[#E4E2DA] dark:border-[#2B2F2C] space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
              Overview
            </h4>
            <p className="leading-relaxed text-[#5A5F58] dark:text-[#9C9F97]">{note.summary}</p>
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
              Core Syllabus Concepts
            </h4>
            <div className="divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C]">
              {note.keyPoints.map((kp) => (
                <div key={kp} className="py-2.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" />
                  <span className="leading-snug">{kp}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#141615] flex justify-between items-center">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPdf(note.path, note.title);
            }}
            className="px-4 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[var(--accent-ink)] text-xs font-semibold rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--accent-solid)]"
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
  pdfPath?: string | null;
  msPath?: string | null;
  onClose: () => void;
  onSaveScore: (score: number, total: number, paperName: string) => void;
}

function mergeAnswerArrays(primary: string[] | null, fallback: string[] | null): string[] | null {
  if (primary && primary.length > 0 && fallback && fallback.length > 0) {
    const len = Math.max(primary.length, fallback.length);
    return Array.from({ length: len }, (_, idx) => primary[idx] || fallback[idx] || '');
  }
  if (primary && primary.length > 0) return primary;
  if (fallback && fallback.length > 0) return fallback;
  return null;
}

export const McqSolverModal: React.FC<McqSolverModalProps> = ({
  paperKey,
  paperName,
  pdfPath = null,
  msPath = null,
  onClose,
  onSaveScore,
}) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [serverAnswers, setServerAnswers] = useState<string[] | null>(null);
  const [keyLoading, setKeyLoading] = useState(false);

  // Side-by-side PDF state
  const [resolvedQpPath, setResolvedQpPath] = useState<string | null>(pdfPath);
  const [resolvedMsPath, setResolvedMsPath] = useState<string | null>(msPath);
  const [docTab, setDocTab] = useState<'qp' | 'ms'>('qp');
  const [showPaper, setShowPaper] = useState(true);
  const [mobilePane, setMobilePane] = useState<'pdf' | 'sheet'>('pdf');
  const [pdfZoom, setPdfZoom] = useState(100);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);
  const [quickQ, setQuickQ] = useState(1);

  useEffect(() => {
    setAnswers({});
    setSubmitted(false);
    setScore(null);
    setServerAnswers(null);
    setResolvedQpPath(pdfPath || null);
    setResolvedMsPath(msPath || null);
    setDocTab(pdfPath ? 'qp' : msPath ? 'ms' : 'qp');
    setShowPaper(true);
    setMobilePane('pdf');
    setPdfZoom(100);
    setPdfError('');
    setIsMaximized(false);
    setQuickQ(1);
  }, [msPath, paperKey, pdfPath]);

  useEffect(() => {
    if (!paperKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMaximized) {
          setIsMaximized(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMaximized, onClose, paperKey]);

  // Fetch paper MCQ answer key from consolidated data/mcq_answers.json via /api/mcq-answers
  useEffect(() => {
    if (!paperKey) return;
    let cancelled = false;
    setKeyLoading(true);
    apiFetch(`/api/mcq-answers?paper_key=${encodeURIComponent(paperKey)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { found?: boolean; answers?: string[] } | null) => {
        if (cancelled) return;
        if (data?.found && Array.isArray(data.answers) && data.answers.length > 0) {
          setServerAnswers(data.answers);
        }
      })
      .catch(() => {
        // Fallback to static MCQ_DATABASE when available
      })
      .finally(() => {
        if (!cancelled) setKeyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paperKey]);

  // Lookup companion QP/MS automatically if opened without pdfPath (e.g. from Files view on an MS row)
  useEffect(() => {
    if (!paperKey || pdfPath) return;
    const identity = /^(\d{4})_([smwy]\d{2})_ms_(\d)(\d?)$/i.exec(paperKey);
    if (!identity) return;
    const [, subj, sessYr, paperNum, variantNum] = identity;
    let cancelled = false;
    apiFetch(
      `/api/papers?grouped=1&subject=${encodeURIComponent(subj)}&q=${encodeURIComponent(`${subj}_${sessYr}`)}&limit=30`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            groupedPapers?: Array<{
              vCode?: string;
              paper?: string;
              variant?: string;
              qp?: { fullPath?: string } | null;
              ms?: { fullPath?: string } | null;
            }>;
          } | null
        ) => {
          if (cancelled || !data?.groupedPapers) return;
          const match =
            data.groupedPapers.find((g) => g.vCode === paperKey) ||
            data.groupedPapers.find(
              (g) => g.paper === paperNum && (!variantNum || g.variant === variantNum)
            );
          if (match) {
            if (match.qp?.fullPath) {
              setResolvedQpPath(match.qp.fullPath);
              setDocTab('qp');
            }
            if (match.ms?.fullPath) {
              setResolvedMsPath(match.ms.fullPath);
            }
          }
        }
      )
      .catch(() => {
        // Non-fatal fallback
      });
    return () => {
      cancelled = true;
    };
  }, [paperKey, pdfPath]);

  const activeDocPath =
    docTab === 'ms' && resolvedMsPath
      ? resolvedMsPath
      : resolvedQpPath || resolvedMsPath || null;

  useEffect(() => {
    if (!paperKey || !activeDocPath || !showPaper) {
      setPdfBlobUrl(null);
      setPdfLoading(false);
      setPdfError('');
      return;
    }
    let active = true;
    let currentUrl: string | null = null;
    setPdfLoading(true);
    setPdfError('');
    setPdfBlobUrl(null);

    apiFetch(`/api/pdf?file=${encodeURIComponent(activeDocPath)}`)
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
        setPdfBlobUrl(currentUrl);
      })
      .catch((err: unknown) => {
        if (active) {
          setPdfError(err instanceof Error ? err.message : 'Could not load PDF.');
        }
      })
      .finally(() => {
        if (active) setPdfLoading(false);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [activeDocPath, paperKey, showPaper]);

  if (!paperKey) return null;

  const mergedKey = mergeAnswerArrays(serverAnswers, MCQ_DATABASE[paperKey] ?? null);
  const hasVerifiedKey = Boolean(mergedKey && mergedKey.some((opt) => Boolean(opt)));
  const defaultQuestionCount = /^(9708|9706)_/.test(paperKey) ? 30 : 40;
  const sheetRows = mergedKey ?? Array.from({ length: defaultQuestionCount }, () => '');

  const answeredCount = Object.keys(answers).length;
  const hasAnyPdf = Boolean(resolvedQpPath || resolvedMsPath);
  const splitActive = hasAnyPdf && showPaper;

  const handleGrade = () => {
    if (submitted) return;
    if (!hasVerifiedKey) {
      setSubmitted(true);
      if (resolvedMsPath) {
        setDocTab('ms');
      }
      return;
    }
    let totalCorrect = 0;
    let gradableTotal = 0;
    sheetRows.forEach((ans, idx) => {
      if (!ans) return;
      gradableTotal += 1;
      if (answers[idx + 1] === ans) totalCorrect += 1;
    });
    const finalTotal = gradableTotal || sheetRows.length;
    setScore(totalCorrect);
    setSubmitted(true);
    onSaveScore(totalCorrect, finalTotal, paperName);
  };

  const percentage =
    score !== null ? Math.round((score / sheetRows.length) * 100) : null;

  const safeQuickQ = Math.max(1, Math.min(sheetRows.length, quickQ));
  const quickCorrectOpt = sheetRows[safeQuickQ - 1] || '';
  const quickUserOpt = answers[safeQuickQ];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        isMaximized ? 'bg-[#101211] p-0' : 'bg-[#141615]/75 backdrop-blur-sm p-0 sm:p-4'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`Interactive Solver: ${paperName}`}
    >
      <div
        className={`bg-[#FFFFFF] dark:bg-[#1B1E1C] w-full flex flex-col shadow-2xl overflow-hidden ${
          isMaximized
            ? 'max-w-none h-[100dvh] rounded-none border-0'
            : splitActive
              ? 'border-0 sm:border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-none sm:rounded-[12px] max-w-[1440px] h-[100dvh] sm:h-[92vh]'
              : 'border-0 sm:border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-none sm:rounded-[12px] max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90vh]'
        }`}
      >
        {/* Top Modal Header */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 bg-[#FAF9F5] dark:bg-[#171A18] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex justify-between items-center gap-2 sm:gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-xs sm:text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] truncate">
              Interactive Solver: {paperName}
            </h3>
            <p className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] truncate">
              {answeredCount}/{sheetRows.length} answered
              <span className="hidden sm:inline">
                {' '}
                ·{' '}
                {keyLoading
                  ? 'Loading MCQ answer key...'
                  : hasVerifiedKey
                    ? `Select answers for Q1–Q${sheetRows.length} and submit to auto-grade.`
                    : 'Answer key not yet in mcq_answers.json — fill choices & check Mark Scheme PDF.'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {hasAnyPdf && (
              <button
                type="button"
                onClick={() => setShowPaper((s) => !s)}
                aria-label={showPaper ? 'Hide Paper PDF' : 'Show Paper PDF'}
                className="px-2.5 py-2 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Columns2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span className="hidden sm:inline">
                  {showPaper ? 'Hide Paper PDF' : 'Show Paper PDF'}
                </span>
                <span className="sm:hidden">{showPaper ? 'Hide' : 'PDF'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMaximized((m) => !m)}
              aria-label={isMaximized ? 'Exit fullscreen' : 'Maximize paper'}
              title={isMaximized ? 'Exit fullscreen' : 'Maximize paper'}
              className="p-2 sm:px-2.5 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              )}
              <span className="hidden sm:inline">{isMaximized ? 'Exit Fullscreen' : 'Maximize'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MCQ solver"
              className="text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] p-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile pane switcher when paper PDF is visible */}
        {splitActive && (
          <div className="lg:hidden px-3 py-1.5 border-b border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#171A18] grid grid-cols-2 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane('pdf')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                mobilePane === 'pdf'
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                  : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
              }`}
            >
              {docTab === 'ms' ? 'Mark Scheme PDF' : 'Question Paper PDF'}
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('sheet')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                mobilePane === 'sheet'
                  ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                  : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
              }`}
            >
              Answer Sheet ({answeredCount}/{sheetRows.length})
            </button>
          </div>
        )}

        {/* Main Body: Side-by-Side PDF + MCQ Answer Grid */}
        <div
          className={`flex-1 min-h-0 ${
            splitActive ? 'grid grid-cols-1 lg:grid-cols-12' : 'flex flex-col'
          }`}
        >
          {/* Left Pane: Question Paper / Mark Scheme PDF */}
          {splitActive && (
            <div
              className={`${
                mobilePane === 'pdf' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-8 flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#E7E5DE] dark:bg-[#101211]`}
            >
              <div className="px-3 sm:px-4 py-1.5 sm:py-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#171A18] flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
                <div className="inline-flex bg-[#EDEBE4] dark:bg-[#141615] p-0.5 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] gap-0.5 shrink-0">
                  {resolvedQpPath && (
                    <button
                      type="button"
                      onClick={() => setDocTab('qp')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                        docTab === 'qp'
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                          : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                      }`}
                    >
                      Question Paper
                    </button>
                  )}
                  {resolvedMsPath && (
                    <button
                      type="button"
                      onClick={() => setDocTab('ms')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                        docTab === 'ms'
                          ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                          : 'text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6]'
                      }`}
                    >
                      Mark Scheme
                    </button>
                  )}
                </div>

                {pdfBlobUrl && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={pdfZoom <= 50}
                      onClick={() => setPdfZoom((z) => Math.max(50, z - 25))}
                      aria-label="Zoom out PDF"
                      className="p-1.5 sm:px-2 sm:py-1 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] text-xs rounded-md border border-[#D8D5CB] dark:border-[#2B2F2C] cursor-pointer disabled:opacity-40"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono tabular-nums text-[#5A5F58] dark:text-[#9C9F97] min-w-[38px] sm:min-w-[42px] text-center">
                      {pdfZoom}%
                    </span>
                    <button
                      type="button"
                      disabled={pdfZoom >= 250}
                      onClick={() => setPdfZoom((z) => Math.min(250, z + 25))}
                      aria-label="Zoom in PDF"
                      className="p-1.5 sm:px-2 sm:py-1 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] text-xs rounded-md border border-[#D8D5CB] dark:border-[#2B2F2C] cursor-pointer disabled:opacity-40"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div
                className={`flex-1 min-h-0 flex items-center justify-center ${
                  isMaximized ? 'p-0' : 'p-1 sm:p-2.5'
                }`}
              >
                {pdfLoading && (
                  <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">Loading paper PDF...</p>
                )}
                {pdfError && (
                  <div className="max-w-sm text-center space-y-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[12px] p-5 m-4">
                    <TriangleAlert className="w-6 h-6 text-[#B4690E] dark:text-[#E3A04F] mx-auto" />
                    <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">{pdfError}</p>
                  </div>
                )}
                {pdfBlobUrl && !pdfLoading && !pdfError && (
                  <iframe
                    key={`${pdfBlobUrl}-${pdfZoom}`}
                    src={`${pdfBlobUrl}#zoom=${pdfZoom}`}
                    title={paperName}
                    className={`w-full h-full bg-white ${
                      isMaximized
                        ? 'border-0 rounded-none'
                        : 'rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C]'
                    }`}
                  />
                )}
              </div>

              {/* Mobile Quick Answer Strip right below PDF so students don't have to flip tabs every question */}
              <div className="lg:hidden px-3 py-2 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#171A18] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={safeQuickQ <= 1}
                    onClick={() => setQuickQ((q) => Math.max(1, q - 1))}
                    aria-label="Previous question"
                    className="w-9 h-10 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono tabular-nums text-xs font-bold text-[#1E211E] dark:text-[#ECEBE6] min-w-[34px] text-center">
                    Q{safeQuickQ}
                  </span>
                  <button
                    type="button"
                    disabled={safeQuickQ >= sheetRows.length}
                    onClick={() => setQuickQ((q) => Math.min(sheetRows.length, q + 1))}
                    aria-label="Next question"
                    className="w-9 h-10 rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#FFFFFF] dark:bg-[#1B1E1C] text-[#1E211E] dark:text-[#ECEBE6] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                    const isSelected = quickUserOpt === opt;
                    const isCorrectOpt = Boolean(quickCorrectOpt) && quickCorrectOpt === opt;
                    let cls =
                      'border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#EDEBE4] dark:bg-[#141615] text-[#1E211E] dark:text-[#ECEBE6]';
                    if ((!submitted || !quickCorrectOpt) && isSelected) {
                      cls = 'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent';
                    } else if (submitted && quickCorrectOpt) {
                      if (isCorrectOpt) {
                        cls = isSelected
                          ? 'bg-[#157A4B] dark:bg-[#2FA87C] text-white dark:text-[#0B1913] border-transparent'
                          : 'border-[#157A4B] dark:border-[#2FA87C] text-[#157A4B] dark:text-[#57C49B] bg-[#E7F1EC] dark:bg-[#13261E]';
                      } else if (isSelected && !isCorrectOpt) {
                        cls = 'bg-[#B83232] text-white border-[#B83232]';
                      }
                    }
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submitted}
                        onClick={() => {
                          setAnswers((prev) => ({ ...prev, [safeQuickQ]: opt }));
                          if (safeQuickQ < sheetRows.length) {
                            setQuickQ((q) => Math.min(sheetRows.length, q + 1));
                          }
                        }}
                        className={`w-10 h-10 rounded-lg border text-xs font-bold transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setMobilePane('sheet')}
                  className="px-2.5 h-10 rounded-lg bg-[var(--accent-solid)] text-[var(--accent-fg)] text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  {submitted ? `${score ?? 0}/${sheetRows.length}` : 'Submit'}
                </button>
              </div>
            </div>
          )}

          {/* Right Pane (or full width if no PDF): MCQ Answer Sheet */}
          <div
            className={`${
              splitActive
                ? `${mobilePane === 'sheet' ? 'flex' : 'hidden lg:flex'} lg:col-span-4`
                : 'flex flex-1'
            } flex-col min-h-0`}
          >
            <div className="flex-1 overflow-y-auto divide-y divide-[#E4E2DA] dark:divide-[#2B2F2C] px-4 sm:px-5">
              {sheetRows.map((correctOpt, idx) => {
                const qNum = idx + 1;
                const userOpt = answers[qNum];
                const hasOptKey = Boolean(correctOpt);
                return (
                  <div
                    key={qNum}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#5A5F58] dark:text-[#9C9F97] w-9 shrink-0">
                      Q{qNum}
                    </span>
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                        const isSelected = userOpt === opt;
                        const isCorrectOpt = hasOptKey && correctOpt === opt;

                        let btnStyle =
                          'border-[#D8D5CB] dark:border-[#2B2F2C] bg-[#EDEBE4] dark:bg-[#141615] text-[#1E211E] dark:text-[#ECEBE6] hover:border-[var(--accent-solid)]';
                        if ((!submitted || !hasOptKey) && isSelected) {
                          btnStyle =
                            'bg-[var(--accent-solid)] text-[var(--accent-fg)] border-transparent';
                        } else if (submitted && hasOptKey) {
                          if (isCorrectOpt) {
                            btnStyle = isSelected
                              ? 'bg-[#157A4B] dark:bg-[#2FA87C] text-white dark:text-[#0B1913] border-transparent'
                              : 'border-[#157A4B] dark:border-[#2FA87C] text-[#157A4B] dark:text-[#57C49B] bg-[#E7F1EC] dark:bg-[#13261E]';
                          } else if (isSelected && !isCorrectOpt) {
                            btnStyle = 'bg-[#B83232] text-white border-[#B83232]';
                          }
                        }

                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [qNum]: opt }))}
                            className={`w-10 py-2 sm:w-9 sm:py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer disabled:cursor-default ${btnStyle}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {submitted && (
                      <span
                        className={`text-[11px] font-mono font-medium min-w-[58px] text-right ${
                          !hasOptKey
                            ? 'text-[#5A5F58] dark:text-[#9C9F97]'
                            : userOpt === correctOpt
                              ? 'text-[#157A4B] dark:text-[#57C49B]'
                              : userOpt
                                ? 'text-[#B83232] dark:text-[#F28B82]'
                                : 'text-[#5A5F58] dark:text-[#9C9F97]'
                        }`}
                      >
                        {!hasOptKey
                          ? userOpt
                            ? `Picked: ${userOpt}`
                            : 'Skipped'
                          : userOpt === correctOpt
                            ? 'Correct'
                            : `Ans: ${correctOpt}`}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#FAF9F5] dark:bg-[#141615] flex justify-between items-center gap-3 shrink-0">
              <div className="text-xs font-mono tabular-nums font-bold text-[#1E211E] dark:text-[#ECEBE6]">
                {score !== null
                  ? `Score: ${score}/${sheetRows.length} (${percentage}%)`
                  : `${answeredCount}/${sheetRows.length} filled`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] text-xs font-medium rounded-lg border border-[#D8D5CB] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
                >
                  Close
                </button>
                {!submitted && (
                  <button
                    type="button"
                    onClick={handleGrade}
                    className="px-4 py-2 bg-[var(--accent-solid)] text-[var(--accent-fg)] text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {hasVerifiedKey ? 'Submit & Grade' : 'Lock Choices'}
                  </button>
                )}
              </div>
            </div>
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
    <div className="fixed inset-0 bg-[#141615]/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-6 rounded-[12px] max-w-md w-full space-y-4 shadow-2xl"
      >
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#5A5F58] dark:text-[#9C9F97]">
            Cambridge Threshold Logger
          </p>
          <h3 className="font-display text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6] mt-0.5 truncate">
            {paperName}
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
              Subject
            </label>
            <select
              value={subject}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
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
            <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
              Component
            </label>
            <select
              value={paper}
              onChange={(e) => handlePaperChange(e.target.value)}
              disabled={!subject}
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs rounded-lg px-2.5 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)] disabled:opacity-50"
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
            <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
              Marks
            </label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 42"
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm font-mono rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
              Total
            </label>
            <input
              type="number"
              step="any"
              placeholder="e.g. 60"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm font-mono rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
              Grade A Cutoff
            </label>
            <input
              type="number"
              step="any"
              placeholder={previewGrade.cutoffA ? String(previewGrade.cutoffA) : 'Opt.'}
              value={customCutoffA}
              onChange={(e) => setCustomCutoffA(e.target.value)}
              className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm font-mono rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
            />
          </div>
        </div>

        {(previewGrade.cutoffA !== undefined || (!Number.isNaN(parsedMarks) && !Number.isNaN(parsedTotal) && parsedTotal > 0)) && (
          <div className="bg-[#FAF9F5] dark:bg-[#141615] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] px-3.5 py-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#5A5F58] dark:text-[#9C9F97]">{previewGrade.detailLabel}</span>
              {!Number.isNaN(parsedMarks) && !Number.isNaN(parsedTotal) && parsedTotal > 0 && (
                <span className={`font-mono font-bold ${previewGrade.colorClass}`}>
                  Grade {previewGrade.grade} ({Math.round((parsedMarks / parsedTotal) * 100)}%)
                </span>
              )}
            </div>
            {previewGrade.cutoffA !== undefined && (
              <p className="font-mono text-[11px] text-[#5A5F58] dark:text-[#9C9F97]">
                A* pace {previewGrade.aStarPace} · A {previewGrade.cutoffA} · B {previewGrade.cutoffB} · C {previewGrade.cutoffC} · D {previewGrade.cutoffD} · E {previewGrade.cutoffE}
              </p>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1">
            Mistakes &amp; Revision Notes (Optional)
          </label>
          <textarea
            rows={2}
            placeholder="e.g. Lost 5 marks on organic synthesis mechanism..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
          />
        </div>
        {error && <p className="text-xs text-[#B83232] dark:text-[#F28B82]">{error}</p>}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-medium rounded-lg text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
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
    <div className="fixed inset-0 bg-[#141615]/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(value);
        }}
        className="bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] p-6 rounded-[12px] max-w-sm w-full space-y-4 shadow-2xl"
      >
        <h3 className="font-display text-base font-medium tracking-[-0.015em] text-[#1E211E] dark:text-[#ECEBE6]">
          {title}
        </h3>
        <div>
          <label className="block text-xs text-[#5A5F58] dark:text-[#9C9F97] mb-1.5">
            {label}
          </label>
          <input
            type={inputType}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="w-full bg-[#EDEBE4] dark:bg-[#141615] border border-[#D8D5CB] dark:border-[#2B2F2C] text-sm rounded-lg px-3 py-2 text-[#1E211E] dark:text-[#ECEBE6] focus:outline-none focus:border-[var(--accent-solid)]"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] text-xs font-medium rounded-lg text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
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
