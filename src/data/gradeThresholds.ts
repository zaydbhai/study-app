import { getLetterGrade } from './studyData';
import { SUBJECT_NAMES } from './subjects';

export { SUBJECT_NAMES };

export interface ComponentThresholdSpec {
  label: string;
  maxMarks: number;
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
}

// Typical Cambridge International AS & A-Level component boundaries (out of component raw maxMarks).
export const COMPONENT_THRESHOLDS: Record<string, Record<string, ComponentThresholdSpec>> = {
  '9701': {
    '1': { label: 'Paper 1 (MCQ)', maxMarks: 40, A: 29, B: 25, C: 21, D: 17, E: 13 },
    '2': { label: 'Paper 2 (AS Structured)', maxMarks: 60, A: 41, B: 35, C: 29, D: 23, E: 18 },
    '3': { label: 'Paper 3 (Practical Skills)', maxMarks: 40, A: 27, B: 24, C: 20, D: 17, E: 14 },
    '4': { label: 'Paper 4 (A-Level Structured)', maxMarks: 100, A: 64, B: 54, C: 44, D: 34, E: 25 },
    '5': { label: 'Paper 5 (Planning & Analysis)', maxMarks: 30, A: 20, B: 17, C: 14, D: 11, E: 9 },
  },
  '9702': {
    '1': { label: 'Paper 1 (MCQ)', maxMarks: 40, A: 29, B: 25, C: 21, D: 17, E: 14 },
    '2': { label: 'Paper 2 (AS Structured)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
    '3': { label: 'Paper 3 (Practical Skills)', maxMarks: 40, A: 29, B: 25, C: 22, D: 19, E: 16 },
    '4': { label: 'Paper 4 (A-Level Structured)', maxMarks: 100, A: 62, B: 52, C: 42, D: 33, E: 24 },
    '5': { label: 'Paper 5 (Planning & Analysis)', maxMarks: 30, A: 21, B: 18, C: 15, D: 12, E: 9 },
  },
  '9700': {
    '1': { label: 'Paper 1 (MCQ)', maxMarks: 40, A: 28, B: 24, C: 20, D: 17, E: 14 },
    '2': { label: 'Paper 2 (AS Structured)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
    '3': { label: 'Paper 3 (Practical Skills)', maxMarks: 40, A: 28, B: 24, C: 20, D: 17, E: 14 },
    '4': { label: 'Paper 4 (A-Level Structured)', maxMarks: 100, A: 62, B: 52, C: 42, D: 33, E: 24 },
    '5': { label: 'Paper 5 (Planning & Analysis)', maxMarks: 30, A: 20, B: 17, C: 14, D: 11, E: 9 },
  },
  '9709': {
    '1': { label: 'Paper 1 (Pure Maths 1)', maxMarks: 75, A: 57, B: 49, C: 40, D: 32, E: 24 },
    '2': { label: 'Paper 2 (Pure Maths 2)', maxMarks: 50, A: 36, B: 30, C: 24, D: 19, E: 14 },
    '3': { label: 'Paper 3 (Pure Maths 3)', maxMarks: 75, A: 54, B: 46, C: 37, D: 29, E: 21 },
    '4': { label: 'Paper 4 (Mechanics)', maxMarks: 50, A: 38, B: 32, C: 26, D: 20, E: 15 },
    '5': { label: 'Paper 5 (Prob & Stats 1)', maxMarks: 50, A: 38, B: 33, C: 27, D: 21, E: 16 },
    '6': { label: 'Paper 6 (Prob & Stats 2)', maxMarks: 50, A: 37, B: 31, C: 25, D: 19, E: 14 },
  },
  '9231': {
    '1': { label: 'Paper 1 (Further Pure 1)', maxMarks: 75, A: 56, B: 48, C: 39, D: 31, E: 23 },
    '2': { label: 'Paper 2 (Further Pure 2)', maxMarks: 75, A: 54, B: 46, C: 37, D: 29, E: 21 },
    '3': { label: 'Paper 3 (Further Mechanics)', maxMarks: 50, A: 36, B: 30, C: 24, D: 19, E: 14 },
    '4': { label: 'Paper 4 (Further Stats)', maxMarks: 50, A: 37, B: 31, C: 25, D: 19, E: 14 },
  },
  '9708': {
    '1': { label: 'Paper 1 (AS MCQ)', maxMarks: 30, A: 22, B: 19, C: 16, D: 13, E: 10 },
    '2': { label: 'Paper 2 (AS Data & Essay)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
    '3': { label: 'Paper 3 (A-Level MCQ)', maxMarks: 30, A: 23, B: 20, C: 17, D: 14, E: 11 },
    '4': { label: 'Paper 4 (A-Level Data & Essay)', maxMarks: 60, A: 41, B: 35, C: 29, D: 23, E: 18 },
  },
  '9609': {
    '1': { label: 'Paper 1 (Business Concepts 1)', maxMarks: 40, A: 28, B: 24, C: 20, D: 17, E: 14 },
    '2': { label: 'Paper 2 (Business Concepts 2)', maxMarks: 60, A: 41, B: 35, C: 29, D: 23, E: 18 },
    '3': { label: 'Paper 3 (Decision-Making)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
    '4': { label: 'Paper 4 (Business Strategy)', maxMarks: 40, A: 27, B: 23, C: 19, D: 15, E: 12 },
  },
  '9706': {
    '1': { label: 'Paper 1 (MCQ)', maxMarks: 30, A: 22, B: 19, C: 16, D: 13, E: 10 },
    '2': { label: 'Paper 2 (Fundamentals)', maxMarks: 90, A: 62, B: 52, C: 42, D: 33, E: 24 },
    '3': { label: 'Paper 3 (Financial Accounting)', maxMarks: 75, A: 52, B: 44, C: 36, D: 28, E: 21 },
    '4': { label: 'Paper 4 (Cost & Management)', maxMarks: 50, A: 35, B: 29, C: 24, D: 19, E: 14 },
  },
  '9608': {
    '1': { label: 'Paper 1 (Theory Fundamentals)', maxMarks: 75, A: 52, B: 44, C: 36, D: 29, E: 22 },
    '2': { label: 'Paper 2 (Problem-Solving & Prog.)', maxMarks: 75, A: 49, B: 41, C: 33, D: 26, E: 19 },
    '3': { label: 'Paper 3 (Advanced Theory)', maxMarks: 75, A: 51, B: 43, C: 35, D: 27, E: 20 },
    '4': { label: 'Paper 4 (Further Problem-Solving)', maxMarks: 75, A: 50, B: 42, C: 34, D: 26, E: 19 },
  },
  '9618': {
    '1': { label: 'Paper 1 (Theory Fundamentals)', maxMarks: 75, A: 52, B: 44, C: 36, D: 29, E: 22 },
    '2': { label: 'Paper 2 (Problem-Solving & Prog.)', maxMarks: 75, A: 49, B: 41, C: 33, D: 26, E: 19 },
    '3': { label: 'Paper 3 (Advanced Theory)', maxMarks: 75, A: 51, B: 43, C: 35, D: 27, E: 20 },
    '4': { label: 'Paper 4 (Practical)', maxMarks: 75, A: 50, B: 42, C: 34, D: 26, E: 19 },
  },
  '9990': {
    '1': { label: 'Paper 1 (Approaches & Issues)', maxMarks: 60, A: 42, B: 36, C: 30, D: 24, E: 18 },
    '2': { label: 'Paper 2 (Research Methods)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
    '3': { label: 'Paper 3 (Specialist Options)', maxMarks: 60, A: 41, B: 35, C: 29, D: 23, E: 18 },
    '4': { label: 'Paper 4 (Application & Research)', maxMarks: 60, A: 40, B: 34, C: 28, D: 22, E: 17 },
  },
  '9093': {
    '1': { label: 'Paper 1 (Reading)', maxMarks: 50, A: 35, B: 30, C: 25, D: 20, E: 15 },
    '2': { label: 'Paper 2 (Writing)', maxMarks: 50, A: 36, B: 31, C: 26, D: 21, E: 16 },
    '3': { label: 'Paper 3 (Language Analysis)', maxMarks: 50, A: 35, B: 30, C: 25, D: 20, E: 15 },
    '4': { label: 'Paper 4 (Language Topics)', maxMarks: 50, A: 35, B: 30, C: 25, D: 20, E: 15 },
  },
};

export function getGradeColorClass(grade: string): string {
  switch (grade) {
    case 'A*':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'A':
      return 'text-emerald-600 dark:text-emerald-300';
    case 'B':
      return 'text-sky-700 dark:text-sky-400';
    case 'C':
      return 'text-amber-700 dark:text-amber-400';
    case 'D':
      return 'text-orange-700 dark:text-orange-400';
    case 'E':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-rose-800 dark:text-rose-500';
  }
}

export function parsePaperIdentity(text: string): {
  subject?: string;
  paper?: string;
  variant?: string;
} {
  const src = text || '';
  const lower = src.toLowerCase();
  let subject: string | undefined;

  const codeMatch =
    /(?:^|\D)(9701|9702|9709|9608|9618|9700|9708|9609|9706|9231|9990|9093)(?!\d)/.exec(src);
  if (codeMatch) {
    subject = codeMatch[1];
  } else if (lower.includes('further math')) {
    subject = '9231';
  } else if (lower.includes('chem')) {
    subject = '9701';
  } else if (lower.includes('phys')) {
    subject = '9702';
  } else if (lower.includes('bio')) {
    subject = '9700';
  } else if (lower.includes('math')) {
    subject = '9709';
  } else if (lower.includes('econ')) {
    subject = '9708';
  } else if (lower.includes('busi')) {
    subject = '9609';
  } else if (lower.includes('account')) {
    subject = '9706';
  } else if (lower.includes('psych')) {
    subject = '9990';
  } else if (lower.includes('english')) {
    subject = '9093';
  } else if (lower.includes('9618')) {
    subject = '9618';
  } else if (lower.includes('computer') || lower.includes('9608')) {
    subject = '9608';
  }

  let paper: string | undefined;
  let variant: string | undefined;

  const pvMatch = /(?:paper\s*|[_-])(\d)(\d)(?:\D|$)/i.exec(src);
  if (pvMatch) {
    paper = pvMatch[1];
    variant = pvMatch[2];
  } else {
    const pMatch = /\b(?:paper|p)\s*([1-6])\b/i.exec(src);
    if (pMatch) {
      paper = pMatch[1];
    } else {
      const bareEnd = /[_-]([1-6])(?:\.[a-z0-9]+)?$/i.exec(src.trim());
      if (bareEnd) {
        paper = bareEnd[1];
      }
    }
  }

  return { subject, paper, variant };
}

export function getComponentThreshold(
  subject?: string,
  paper?: string
): ComponentThresholdSpec | null {
  if (!subject || !paper) return null;
  return COMPONENT_THRESHOLDS[subject]?.[paper] ?? null;
}

export interface GradeEvaluation {
  grade: string;
  colorClass: string;
  mode: 'threshold' | 'custom' | 'percentage';
  cutoffA?: number;
  cutoffB?: number;
  cutoffC?: number;
  cutoffD?: number;
  cutoffE?: number;
  aStarPace?: number;
  expectedMax?: number;
  detailLabel: string;
}

export function evaluateCambridgeGrade(params: {
  marks: number;
  total: number;
  subject?: string;
  paper?: string;
  paperName?: string;
  customCutoffA?: number;
}): GradeEvaluation {
  const parsed = params.paperName ? parsePaperIdentity(params.paperName) : {};
  const subject = params.subject || parsed.subject;
  const paper = params.paper || parsed.paper;
  const spec = getComponentThreshold(subject, paper);

  const safeTotal = params.total > 0 ? params.total : spec?.maxMarks || 100;

  if (typeof params.customCutoffA === 'number' && Number.isFinite(params.customCutoffA) && params.customCutoffA > 0) {
    const cutA = Math.min(safeTotal, Math.round(params.customCutoffA));
    const step = Math.max(1, Math.round(safeTotal * 0.12));
    const cutB = Math.max(1, cutA - step);
    const cutC = Math.max(1, cutB - step);
    const cutD = Math.max(1, cutC - step);
    const cutE = Math.max(1, cutD - step);
    const aStarPace = Math.min(safeTotal, cutA + Math.ceil((safeTotal - cutA) * 0.45));

    let grade = 'U';
    if (params.marks >= aStarPace && cutA < safeTotal) grade = 'A*';
    else if (params.marks >= cutA) grade = 'A';
    else if (params.marks >= cutB) grade = 'B';
    else if (params.marks >= cutC) grade = 'C';
    else if (params.marks >= cutD) grade = 'D';
    else if (params.marks >= cutE) grade = 'E';

    return {
      grade,
      colorClass: getGradeColorClass(grade),
      mode: 'custom',
      cutoffA: cutA,
      cutoffB: cutB,
      cutoffC: cutC,
      cutoffD: cutD,
      cutoffE: cutE,
      aStarPace,
      expectedMax: safeTotal,
      detailLabel: `Custom Grade A cutoff >= ${cutA}/${safeTotal}`,
    };
  }

  if (spec) {
    const ratio = safeTotal / spec.maxMarks;
    const cutA = Math.round(spec.A * ratio);
    const cutB = Math.round(spec.B * ratio);
    const cutC = Math.round(spec.C * ratio);
    const cutD = Math.round(spec.D * ratio);
    const cutE = Math.round(spec.E * ratio);
    const aStarPace = Math.min(safeTotal, cutA + Math.ceil((safeTotal - cutA) * 0.45));

    let grade = 'U';
    if (params.marks >= aStarPace && cutA < safeTotal) grade = 'A*';
    else if (params.marks >= cutA) grade = 'A';
    else if (params.marks >= cutB) grade = 'B';
    else if (params.marks >= cutC) grade = 'C';
    else if (params.marks >= cutD) grade = 'D';
    else if (params.marks >= cutE) grade = 'E';

    return {
      grade,
      colorClass: getGradeColorClass(grade),
      mode: 'threshold',
      cutoffA: cutA,
      cutoffB: cutB,
      cutoffC: cutC,
      cutoffD: cutD,
      cutoffE: cutE,
      aStarPace,
      expectedMax: spec.maxMarks,
      detailLabel: `Cambridge ${subject} P${paper} cutoff: A >= ${cutA}/${safeTotal}`,
    };
  }

  const pct = safeTotal > 0 ? Math.round((params.marks / safeTotal) * 100) : 0;
  const fallback = getLetterGrade(pct);
  return {
    grade: fallback.grade,
    colorClass: fallback.colorClass,
    mode: 'percentage',
    detailLabel: 'Standard percentage grading',
  };
}
