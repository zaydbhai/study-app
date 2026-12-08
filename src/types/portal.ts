export type AccentId = 'forest' | 'cobalt' | 'ochre' | 'crimson' | 'plum';
export type ColorMode = 'light' | 'dark';
export type DensityMode = 'comfortable' | 'compact';

export type PortalTab =
  | 'practice'
  | 'checklist'
  | 'notes'
  | 'flashcards'
  | 'tracker'
  | 'timetable'
  | 'generator'
  | 'account';

export type TopicConfidence = 'weak' | 'mid' | 'strong' | 'none';
export type MistakeTag =
  | 'concept_gap'
  | 'missing_keyword'
  | 'calculation_slip'
  | 'misread_question';

export interface MistakeTagEntry {
  tag: MistakeTag;
  subject_code: string;
  topic?: string;
  updatedAt: string;
}

export interface FlashcardProgressEntry {
  status: 'learning' | 'mastered';
  updatedAt: string;
}

export type StudyLevel = 'AS' | 'A2' | 'ALL';

export interface AccountPreferences {
  colorMode: ColorMode;
  accent: AccentId;
  density: DensityMode;
  defaultTimerMinutes: number;
  timerAlert: boolean;
  soundEnabled?: boolean;
  studyLevel?: StudyLevel;
}

export interface AccountProfile {
  id: string;
  email: string;
  pendingEmail?: string | null;
  emailVerified?: boolean;
  name: string;
  createdAt: string;
  bio: string;
  examSessionLabel: string;
  examTargetDate: string;
  targetSubjects: string[];
  preferences: AccountPreferences;
  hasPassword?: boolean;
  googleConnected?: boolean;
}

export interface PaperLog {
  id: number;
  name: string;
  marks: number;
  total: number;
  notes?: string;
  date: string;
  subject?: string;
  paper?: string;
  grade?: string;
  cutoffA?: number;
}

export interface FlaggedPaper {
  code: string;
  name: string;
}

export interface RecentPaper {
  name: string;
  path: string;
  code: string;
}

export interface ReviewQuestionItem {
  id: string;
  subject_code: string;
  paper?: string;
  paper_code?: string;
  topic?: string;
  q_image_path?: string;
  ms_image_path?: string;
  answer?: string;
  addedAt?: string;
}

export interface UserPortalCache {
  logs?: PaperLog[];
  flagged?: FlaggedPaper[];
  topics?: Record<string, Record<string, Exclude<TopicConfidence, 'none'>>>;
  recent_papers?: RecentPaper[];
  completed_questions?: string[];
  review_questions?: ReviewQuestionItem[];
  mistake_tags?: Record<string, MistakeTagEntry>;
  flashcards_progress?: Record<string, FlashcardProgressEntry>;
  onboarding_completed?: boolean;
  goal?: string;
  streak?: number;
  last_active?: string;
  study_minutes?: Record<string, number>;
  peer_data?: Record<string, PaperLog[]>;
}

export interface QuestionItem {
  id: string;
  subject_code: string | number;
  paper?: string | number;
  paper_no?: string | number;
  paper_code?: string;
  topic?: string;
  q_image_path?: string;
  ms_image_path?: string;
  answer?: string;
  answer_status?: string;
}

export interface RichNote {
  category: 'chem' | 'phys' | 'math' | 'cs';
  type: string;
  time: string;
  title: string;
  path: string;
  summary: string;
  keyPoints: string[];
}

export interface PaperDocRef {
  code: string;
  name: string;
  fullPath: string;
}

export interface GroupedPaperItem {
  groupKey: string;
  code: string;
  name: string;
  subject: string;
  year: string;
  session: string;
  paper: string;
  variant: string;
  vCode: string;
  isP1: boolean;
  isChemOrPhys: boolean;
  isMcq?: boolean;
  qp?: PaperDocRef | null;
  ms?: PaperDocRef | null;
  er?: PaperDocRef | null;
  gt?: PaperDocRef | null;
  ins?: PaperDocRef | null;
  ci?: PaperDocRef | null;
  other?: PaperDocRef[];
}
