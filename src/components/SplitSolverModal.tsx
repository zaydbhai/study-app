import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pause,
  Play,
  RotateCcw,
  TriangleAlert,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SUBJECT_NAMES } from '../data/gradeThresholds';
import type { GroupedPaperItem, PaperDocRef } from '../types/portal';
import { apiFetch } from '../utils/api';

interface SplitSolverModalProps {
  group: GroupedPaperItem | null;
  onClose: () => void;
  onOpenLog: (paperName: string) => void;
}

type RightPaneKind = 'ms' | 'er' | 'gt' | 'ins' | 'ci';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SplitSolverModal: React.FC<SplitSolverModalProps> = ({
  group,
  onClose,
  onOpenLog,
}) => {
  const [rightKind, setRightKind] = useState<RightPaneKind>('ms');
  const [showRightPane, setShowRightPane] = useState(true);
  const [mobilePane, setMobilePane] = useState<'left' | 'right'>('left');

  const [blobMap, setBlobMap] = useState<Record<string, string>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string>>({});
  const activeUrlsRef = useRef<Record<string, string>>({});

  // Built-in exam stopwatch & zoom
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [pdfZoom, setPdfZoom] = useState(100);

  const availableRightTabs = useMemo(() => {
    if (!group) return [] as Array<{ kind: RightPaneKind; label: string; doc: PaperDocRef }>;
    const tabs: Array<{ kind: RightPaneKind; label: string; doc: PaperDocRef }> = [];
    if (group.ms) tabs.push({ kind: 'ms', label: 'Mark Scheme', doc: group.ms });
    if (group.ins) tabs.push({ kind: 'ins', label: 'Insert', doc: group.ins });
    if (group.ci) tabs.push({ kind: 'ci', label: 'Conf. Instructions', doc: group.ci });
    if (group.er) tabs.push({ kind: 'er', label: 'Examiner Report', doc: group.er });
    if (group.gt) tabs.push({ kind: 'gt', label: 'Thresholds', doc: group.gt });
    return tabs;
  }, [group]);

  useEffect(() => {
    // Cleanup previous blob URLs whenever modal closes or paper group changes
    Object.values(activeUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    activeUrlsRef.current = {};
    setBlobMap({});
    setLoadingMap({});
    setErrorMap({});
    setSeconds(0);
    setRunning(false);
    setMobilePane('left');
    setPdfZoom(100);

    if (group) {
      if (group.ms) setRightKind('ms');
      else if (group.ins) setRightKind('ins');
      else if (group.ci) setRightKind('ci');
      else if (group.er) setRightKind('er');
      else if (group.gt) setRightKind('gt');
      setShowRightPane(Boolean(group.ms || group.ins || group.ci || group.er || group.gt));
    }

    return () => {
      Object.values(activeUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      activeUrlsRef.current = {};
    };
  }, [group]);

  useEffect(() => {
    if (!running || !group) return;
    const id = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, group]);

  const leftDoc = group?.qp || availableRightTabs[0]?.doc || null;
  const activeRightTab =
    availableRightTabs.find((t) => t.kind === rightKind) || availableRightTabs[0] || null;

  const ensurePdfLoaded = (doc: PaperDocRef | null | undefined) => {
    if (!doc?.fullPath) return;
    const path = doc.fullPath;
    if (activeUrlsRef.current[path] || loadingMap[path] || errorMap[path]) return;

    setLoadingMap((prev) => ({ ...prev, [path]: true }));
    apiFetch(`/api/pdf?file=${encodeURIComponent(path)}`)
      .then(async (res) => {
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'PDF not found on server.');
        }
        return res.blob();
      })
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        activeUrlsRef.current[path] = url;
        setBlobMap((prev) => ({ ...prev, [path]: url }));
      })
      .catch((err: unknown) => {
        setErrorMap((prev) => ({
          ...prev,
          [path]: err instanceof Error ? err.message : 'Unable to load PDF.',
        }));
      })
      .finally(() => {
        setLoadingMap((prev) => ({ ...prev, [path]: false }));
      });
  };

  useEffect(() => {
    if (!group) return;
    ensurePdfLoaded(leftDoc);
    if (showRightPane && activeRightTab) {
      ensurePdfLoaded(activeRightTab.doc);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, leftDoc?.fullPath, activeRightTab?.doc.fullPath, showRightPane]);

  if (!group) return null;

  const subjectLabel = SUBJECT_NAMES[group.subject] || group.subject || 'A-Level';
  const logLabel =
    group.subject && group.subject !== 'other' ? `${group.name} · ${group.subject}` : group.name;

  const renderPdfPane = (doc: PaperDocRef | null, paneTitle: string) => {
    if (!doc) {
      return (
        <div className="h-full flex items-center justify-center text-xs text-stone-500 p-6">
          Document unavailable for this paper.
        </div>
      );
    }
    const url = blobMap[doc.fullPath];
    const isLoading = loadingMap[doc.fullPath];
    const errMsg = errorMap[doc.fullPath];

    if (isLoading && !url) {
      return (
        <div className="h-full flex items-center justify-center text-xs text-stone-500">
          Loading {paneTitle}...
        </div>
      );
    }
    if (errMsg) {
      return (
        <div className="h-full flex items-center justify-center p-6">
          <div className="max-w-sm text-center space-y-2 bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl p-5">
            <TriangleAlert className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto" />
            <p className="text-xs text-stone-600 dark:text-stone-400">{errMsg}</p>
          </div>
        </div>
      );
    }
    if (!url) return null;

    return (
      <iframe
        key={`${url}-${pdfZoom}`}
        src={`${url}#zoom=${pdfZoom}`}
        title={doc.name}
        className="w-full h-full rounded-lg border border-stone-200 dark:border-stone-800 bg-white"
      />
    );
  };

  return (
    <div className="fixed inset-0 bg-stone-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 rounded-xl w-full max-w-[1440px] h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Solver Toolbar */}
        <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <Columns2 className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {group.name}
              </h3>
              <p className="text-[11px] font-mono text-stone-500 dark:text-stone-400 truncate">
                {subjectLabel} · {group.code}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Stopwatch */}
            <div className="inline-flex items-center gap-1.5 bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 rounded-lg px-2.5 py-1 text-xs font-mono tabular-nums">
              <span className="text-stone-900 dark:text-stone-100 font-semibold min-w-[44px]">
                {formatElapsed(seconds)}
              </span>
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                aria-label={running ? 'Pause timer' : 'Start timer'}
                className="p-1 text-[var(--accent-ink)] hover:opacity-80 cursor-pointer"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSeconds(0);
                }}
                aria-label="Reset timer"
                className="p-1 text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="inline-flex items-center gap-1 bg-[#FAF8F4] dark:bg-[#0D1015] border border-stone-300 dark:border-stone-700 rounded-lg px-1.5 py-1 text-xs font-mono">
              <button
                type="button"
                disabled={pdfZoom <= 50}
                onClick={() => setPdfZoom((z) => Math.max(50, z - 25))}
                aria-label="Zoom out papers"
                className="p-0.5 text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer disabled:opacity-40"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 tabular-nums text-stone-900 dark:text-stone-100 font-semibold min-w-[42px] text-center">
                {pdfZoom}%
              </span>
              <button
                type="button"
                disabled={pdfZoom >= 250}
                onClick={() => setPdfZoom((z) => Math.min(250, z + 25))}
                aria-label="Zoom in papers"
                className="p-0.5 text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer disabled:opacity-40"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {availableRightTabs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRightPane((s) => !s)}
                className="px-3 py-1.5 bg-[#FAF8F4] dark:bg-[#1B1F27] border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                {showRightPane ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showRightPane ? 'Hide Reference' : 'Show Mark Scheme'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenLog(logLabel)}
              className="px-3 py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Log Score</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close split solver"
              className="p-2 text-stone-500 hover:text-stone-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-bar for Right Reference Switcher & Mobile Pane Switcher */}
        {showRightPane && availableRightTabs.length > 0 && (
          <div className="px-4 py-2 border-b border-stone-200 dark:border-stone-800 bg-[#FAF8F4] dark:bg-[#101318] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex lg:hidden items-center gap-1 bg-white dark:bg-[#14171D] p-0.5 rounded-lg border border-stone-200 dark:border-stone-800">
              <button
                type="button"
                onClick={() => setMobilePane('left')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  mobilePane === 'left'
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Question Paper
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('right')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  mobilePane === 'right'
                    ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {activeRightTab?.label || 'Reference'}
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <FileText className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Left: {leftDoc ? leftDoc.name : 'Document'}</span>
              {leftDoc && blobMap[leftDoc.fullPath] && (
                <a
                  href={blobMap[leftDoc.fullPath]}
                  download={leftDoc.code || 'question-paper.pdf'}
                  className="text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1 ml-1"
                >
                  <Download className="w-3 h-3" />
                  <span>PDF</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-stone-500 dark:text-stone-400 mr-1 hidden sm:inline">
                Right Pane:
              </span>
              {availableRightTabs.map((tab) => (
                <button
                  key={tab.kind}
                  type="button"
                  onClick={() => {
                    setRightKind(tab.kind);
                    setMobilePane('right');
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    activeRightTab?.kind === tab.kind
                      ? 'bg-[var(--accent-solid)] text-[var(--accent-fg)]'
                      : 'bg-white dark:bg-[#14171D] border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {activeRightTab && blobMap[activeRightTab.doc.fullPath] && (
                <a
                  href={blobMap[activeRightTab.doc.fullPath]}
                  download={activeRightTab.doc.code || 'reference.pdf'}
                  className="ml-1 text-xs text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>PDF</span>
                </a>
              )}
            </div>
          </div>
        )}

        {/* Dual Pane Viewport */}
        <div
          className={`flex-1 bg-[#FAF8F4] dark:bg-[#0D1015] p-2 sm:p-3 overflow-hidden grid gap-3 ${
            showRightPane && activeRightTab ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          <div
            className={`h-full min-h-0 ${
              showRightPane && activeRightTab && mobilePane === 'right' ? 'hidden lg:block' : 'block'
            }`}
          >
            {renderPdfPane(leftDoc, 'Question Paper')}
          </div>

          {showRightPane && activeRightTab && (
            <div
              className={`h-full min-h-0 ${
                mobilePane === 'left' ? 'hidden lg:block' : 'block'
              }`}
            >
              {renderPdfPane(activeRightTab.doc, activeRightTab.label)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
