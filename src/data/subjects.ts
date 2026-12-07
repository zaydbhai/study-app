export interface SubjectSpec {
  code: string;
  name: string;
  label: string;
  shortLabel: string;
  mcqPapers: string[];
}

export const SUBJECT_CATALOG: SubjectSpec[] = [
  { code: '9709', name: 'Mathematics', label: 'Mathematics (9709)', shortLabel: 'Maths', mcqPapers: [] },
  { code: '9702', name: 'Physics', label: 'Physics (9702)', shortLabel: 'Physics', mcqPapers: ['1'] },
  { code: '9701', name: 'Chemistry', label: 'Chemistry (9701)', shortLabel: 'Chem', mcqPapers: ['1'] },
  { code: '9700', name: 'Biology', label: 'Biology (9700)', shortLabel: 'Bio', mcqPapers: ['1'] },
  { code: '9708', name: 'Economics', label: 'Economics (9708)', shortLabel: 'Econ', mcqPapers: ['1', '3'] },
  { code: '9609', name: 'Business', label: 'Business (9609)', shortLabel: 'Business', mcqPapers: [] },
  { code: '9706', name: 'Accounting', label: 'Accounting (9706)', shortLabel: 'Accounting', mcqPapers: ['1', '3'] },
  { code: '9618', name: 'Computer Science', label: 'Computer Science (9618)', shortLabel: 'CS 9618', mcqPapers: [] },
  { code: '9608', name: 'Computer Science (Legacy)', label: 'Computer Science (9608)', shortLabel: 'CS 9608', mcqPapers: [] },
  { code: '9231', name: 'Further Mathematics', label: 'Further Mathematics (9231)', shortLabel: 'Further Math', mcqPapers: [] },
  { code: '9990', name: 'Psychology', label: 'Psychology (9990)', shortLabel: 'Psych', mcqPapers: [] },
  { code: '9093', name: 'English Language', label: 'English Language (9093)', shortLabel: 'English', mcqPapers: [] },
];

export const ALL_SUBJECT_CODES: string[] = SUBJECT_CATALOG.map((s) => s.code);

export const ALLOWED_SUBJECT_CODES = new Set<string>(ALL_SUBJECT_CODES);

export const SUBJECT_NAMES: Record<string, string> = Object.fromEntries(
  SUBJECT_CATALOG.map((s) => [s.code, s.label])
);

export function isMcqSubjectPaper(subjectCode: string, paper: string): boolean {
  const spec = SUBJECT_CATALOG.find((s) => s.code === String(subjectCode));
  if (!spec) return false;
  return spec.mcqPapers.includes(String(paper));
}
