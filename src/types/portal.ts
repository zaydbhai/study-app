export type AccentId = 'forest' | 'cobalt' | 'ochre' | 'crimson' | 'plum';
export type ColorMode = 'light' | 'dark';
export type DensityMode = 'comfortable' | 'compact';

export type PortalTab =
  | 'practice'
  | 'checklist'
  | 'notes'
  | 'tracker'
  | 'timetable'
  | 'generator'
  | 'account';

export type TopicConfidence = 'weak' | 'mid' | 'strong' | 'none';

export interface AccountPreferences {
  colorMode: ColorMode;
  accent: AccentId;
  density: DensityMode;
  defaultTimerMinutes: number;
  timerAlert: boolean;
  soundEnabled?: boolean;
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

export interface UserPortalCache {
  logs?: PaperLog[];
  flagged?: FlaggedPaper[];
  topics?: Record<string, Record<string, Exclude<TopicConfidence, 'none'>>>;
  recent_papers?: RecentPaper[];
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
