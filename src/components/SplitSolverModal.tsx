import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  Maximize2,
  Minimize2,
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

  // Built-in exam stopwatch, zoom & fullscreen state
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [pdfZoom, setPdfZoom] = useState(100);
  const [isMaximized, setIsMaximized] = useState(false);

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
    Object.values(activeUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    activeUrlsRef.current = {};
    setBlobMap({});
    setLoadingMap({});
    setErrorMap({});
    setSeconds(0);
    setRunning(false);
    setMobilePane('left');
    setPdfZoom(100);
    setIsMaximized(false);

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
    if (!group) return;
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
  }, [group, isMaximized, onClose]);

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
        <div className="h-full flex items-center justify-center text-xs text-[#5A5F58] dark:text-[#9C9F97] p-6">
          Document unavailable for this paper.
        </div>
      );
    }
    const url = blobMap[doc.fullPath];
    const isLoading = loadingMap[doc.fullPath];
    const errMsg = errorMap[doc.fullPath];

    if (isLoading && !url) {
      return (
        <div className="h-full flex items-center justify-center text-xs text-[#5A5F58] dark:text-[#9C9F97]">
          Loading {paneTitle}...
        </div>
      );
    }
    if (errMsg) {
      return (
        <div className="h-full flex items-center justify-center p-6">
          <div className="max-w-sm text-center space-y-2 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-[10px] p-5">
            <TriangleAlert className="w-6 h-6 text-[#B4690E] dark:text-[#E3A04F] mx-auto" />
            <p className="text-xs text-[#5A5F58] dark:text-[#9C9F97]">{errMsg}</p>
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
        className={`w-full h-full bg-white ${
          isMaximized ? 'border-0 rounded-none' : 'rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C]'
        }`}
      />
    );
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        isMaximized ? 'bg-[#101211] p-0' : 'bg-[#141615]/75 backdrop-blur-sm p-0 sm:p-4'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={group.name}
    >
      <div
        className={`bg-[#FFFFFF] dark:bg-[#1B1E1C] w-full flex flex-col shadow-2xl overflow-hidden ${
          isMaximized
            ? 'max-w-none h-[100dvh] rounded-none border-0'
            : 'border-0 sm:border border-[#E4E2DA] dark:border-[#2B2F2C] rounded-none sm:rounded-[12px] max-w-[1440px] h-[100dvh] sm:h-[94vh]'
        }`}
      >
        {/* Slim 54px Top Solver Toolbar */}
        <div className="px-3 sm:px-4 h-[54px] border-b border-[#E4E2DA] dark:border-[#2B2F2C] flex items-center justify-between gap-2 shrink-0 bg-[#FAF9F5] dark:bg-[#171A18]">
          <div className="min-w-0 flex items-center gap-2">
            <Columns2 className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-semibold text-[#1E211E] dark:text-[#ECEBE6] truncate">
                {group.name}
              </h3>
              <p className="text-[10px] sm:text-[11px] font-mono text-[#5A5F58] dark:text-[#9C9F97] truncate">
                {subjectLabel} · {group.code}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Stopwatch */}
            <div className="inline-flex items-center gap-1 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-2 py-1 text-[11px] sm:text-xs font-mono tabular-nums">
              <span className="text-[#1E211E] dark:text-[#ECEBE6] font-semibold min-w-[38px] sm:min-w-[44px]">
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
                className="hidden sm:inline-flex p-1 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="hidden sm:inline-flex items-center gap-1 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] rounded-lg px-1.5 py-1 text-xs font-mono">
              <button
                type="button"
                disabled={pdfZoom <= 50}
                onClick={() => setPdfZoom((z) => Math.max(50, z - 25))}
                aria-label="Zoom out papers"
                className="p-0.5 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer disabled:opacity-40"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 tabular-nums text-[#1E211E] dark:text-[#ECEBE6] font-semibold min-w-[42px] text-center">
                {pdfZoom}%
              </span>
              <button
                type="button"
                disabled={pdfZoom >= 250}
                onClick={() => setPdfZoom((z) => Math.min(250, z + 25))}
                aria-label="Zoom in papers"
                className="p-0.5 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer disabled:opacity-40"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {availableRightTabs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRightPane((s) => !s)}
                aria-label={showRightPane ? 'Hide Reference' : 'Show Mark Scheme'}
                className="p-2 sm:px-3 sm:py-1.5 bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#D8D5CB] dark:border-[#2B2F2C] hover:border-[var(--accent-solid)] text-[#1E211E] dark:text-[#ECEBE6] text-xs font-semibold rounded-lg hidden sm:inline-flex items-center gap-1.5 cursor-pointer"
              >
                {showRightPane ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showRightPane ? 'Hide Reference' : 'Show Mark Scheme'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenLog(logLabel)}
              aria-label="Log score"
              className="px-2.5 py-2 sm:px-3 sm:py-1.5 bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:opacity-95 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log Score</span>
              <span className="sm:hidden">Log</span>
            </button>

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
              <span className="hidden lg:inline">{isMaximized ? 'Exit Fullscreen' : 'Maximize'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close split solver"
              className="p-2 text-[#5A5F58] dark:text-[#9C9F97] hover:text-[#1E211E] dark:hover:text-[#ECEBE6] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-bar for Right Reference Switcher & Mobile Pane Switcher */}
        {showRightPane && availableRightTabs.length > 0 && (
          <div className="px-3 sm:px-4 py-1.5 sm:py-2 border-b border-[#E4E2DA] dark:border-[#2B2F2C] bg-[#F6F5F0] dark:bg-[#141615] flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
            <div className="flex lg:hidden items-center gap-1 bg-[#EDEBE4] dark:bg-[#1B1E1C] p-0.5 rounded-lg border border-[#E4E2DA] dark:border-[#2B2F2C] shrink-0">
              <button
                type="button"
                onClick={() => setMobilePane('left')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  mobilePane === 'left'
                    ? 'bg-[#FFFFFF] dark:bg-[#141615] text-[var(--accent-ink)] shadow-xs'
                    : 'text-[#5A5F58] dark:text-[#9C9F97]'
                }`}
              >
                Question Paper
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('right')}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  mobilePane === 'right'
                    ? 'bg-[#FFFFFF] dark:bg-[#141615] text-[var(--accent-ink)] shadow-xs'
                    : 'text-[#5A5F58] dark:text-[#9C9F97]'
                }`}
              >
                {activeRightTab?.label || 'Reference'}
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-2 text-xs text-[#5A5F58] dark:text-[#9C9F97]">
              <FileText className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Left: {leftDoc ? leftDoc.name : 'Document'}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] text-[#5A5F58] dark:text-[#9C9F97] mr-1 hidden sm:inline">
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
                  className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    activeRightTab?.kind === tab.kind
                      ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                      : 'bg-[#FFFFFF] dark:bg-[#1B1E1C] border border-[#E4E2DA] dark:border-[#2B2F2C] text-[#5A5F58] dark:text-[#9C9F97]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Dual Pane Warm Studio Surround */}
        <div
          className={`flex-1 bg-[#E7E5DE] dark:bg-[#101211] overflow-hidden grid gap-2 sm:gap-3 ${
            isMaximized ? 'p-0' : 'p-1 sm:p-3'
          } ${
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
