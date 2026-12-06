import type { RichNote } from '../types/portal';

export const PORTAL_ACCOUNTS = [
  { id: 'zayd', label: 'Zayd' },
  { id: 'ahmed', label: 'Ahmed' },
  { id: 'talha', label: 'Talha' },
  { id: 'suleiman', label: 'Suleiman' },
  { id: 'abdul bari khan', label: 'Abdul Bari Khan' },
  { id: 'sufyan', label: 'Sufyan' },
  { id: 'Ayan', label: 'Ayan' },
] as const;

export const TOPICS_DATA: Record<string, string[]> = {
  '9701': [
    'Atomic Structure',
    'Chemical Bonding',
    'States of Matter',
    'Chemical Energetics',
    'Electrochemistry',
    'Equilibria',
    'Reaction Kinetics',
    'Group 2 & 17',
    'Nitrogen & Sulfur',
    'Organic Intro',
    'Hydrocarbons',
    'Halogenoalkanes',
    'Hydroxy Compounds',
    'Carbonyl Compounds',
    'Carboxylic Acids & Esters',
  ],
  '9702': [
    'Physical Quantities & Units',
    'Kinematics',
    'Dynamics',
    'Forces, Density & Pressure',
    'Work, Energy & Power',
    'Deformation of Solids',
    'Waves & Superposition',
    'Electric Fields',
    'Current Electricity',
    'D.C. Circuits',
    'Particle Physics',
    'Circular Motion',
    'Gravitational Fields',
    'Oscillations',
  ],
  '9709': [
    'Algebra & Functions',
    'Coordinate Geometry',
    'Trigonometry',
    'Series & Binomial Expansion',
    'Differentiation',
    'Integration',
    'Numerical Solutions',
    'Vectors',
    'Differential Equations',
    'Complex Numbers',
    'Mechanics - Kinematics',
    'Mechanics - Forces',
  ],
  '9608': [
    'Information Representation',
    'Communication & Networking',
    'Hardware & Processors',
    'System Software',
    'Security, Privacy & Data',
    'Ethics & Ownership',
    'Database & Data Modelling',
    'Algorithm Design & Problem-Solving',
    'Data Types & Structures',
    'Software Development',
  ],
};

export const GENERATOR_TOPICS: Record<string, string[]> = {
  '9701': [
    'Analytical techniques',
    'Arenes',
    'Atomic structure',
    'Atoms, molecules and stoichiometry',
    'Carbonyl compounds',
    'Carboxylic acids and derivatives',
    'Chemical bonding',
    'Chemical energetics',
    'Chemistry of transition elements',
    'Electrochemistry',
    'Equilibria',
    'Group 2',
    'Group 17',
    'Halogen compounds',
    'Hydrocarbons',
    'Hydroxy compounds',
    'Introduction to organic chemistry',
    'Nitrogen and sulfur',
    'Nitrogen compounds',
    'Organic synthesis',
    'Polymerisation',
    'Reaction kinetics',
    'States of matter',
    'The Periodic Table: chemical periodicity',
    'Unclassified',
  ],
  '9702': [
    'Alternating currents',
    'Atomic and nuclear physics',
    'Capacitance',
    'Current of electricity',
    'D.C. circuits',
    'Deformation of solids',
    'Dynamics',
    'Electric fields',
    'Electromagnetic induction',
    'Forces, density and pressure',
    'Gravitational fields',
    'Kinematics',
    'Magnetic fields',
    'Medical physics',
    'Motion in a circle',
    'Oscillations',
    'Particle physics',
    'Physical quantities and units',
    'Quantum physics',
    'Superposition',
    'Temperature and ideal gases',
    'Thermal properties of materials',
    'Waves',
    'Work, energy and power',
    'Unclassified',
  ],
  '9709': [
    'Algebra',
    'Complex numbers',
    'Continuous random variables',
    'Coordinate geometry',
    'Differential equations',
    'Differentiation',
    'Discrete random variables',
    'Energy, work and power',
    'Forces and equilibrium',
    'Functions',
    'Hypothesis tests',
    'Integration',
    'Kinematics of motion in a straight line',
    'Logarithmic and exponential functions',
    'Momentum',
    'Numerical solution of equations',
    'Permutations and combinations',
    'Probability',
    'Quadratics',
    'Representation of data',
    'Sampling and estimation',
    'Series',
    'The normal distribution',
    'The Poisson distribution',
    'Trigonometry',
    'Vectors',
    'Unclassified',
  ],
  '9608': [
    'Algorithm design and problem-solving',
    'Communication and Internet technologies',
    'Data types and structures',
    'Databases',
    'Ethics and ownership',
    'Hardware',
    'Information representation',
    'Processor fundamentals',
    'Programming',
    'Security, privacy and data integrity',
    'Software development',
    'System software',
    'Unclassified',
  ],
  '9618': [
    'Information representation',
    'Communication',
    'Hardware',
    'Processor fundamentals',
    'System software',
    'Security, privacy and data integrity',
    'Ethics and ownership',
    'Databases',
    'Algorithm design and problem-solving',
    'Data types and structures',
    'Programming',
    'Software development',
    'Unclassified',
  ],
};

export const PAPER_COMPONENTS: Record<string, Array<{ val: string; label: string }>> = {
  '9701': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)' },
    { val: '2', label: 'Paper 2 (AS Structured Questions)' },
    { val: '3', label: 'Paper 3 (Advanced Practical Skills)' },
    { val: '4', label: 'Paper 4 (A Level Structured Questions)' },
    { val: '5', label: 'Paper 5 (Planning, Analysis & Evaluation)' },
  ],
  '9702': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)' },
    { val: '2', label: 'Paper 2 (AS Structured Questions)' },
    { val: '3', label: 'Paper 3 (Advanced Practical Skills)' },
    { val: '4', label: 'Paper 4 (A Level Structured Questions)' },
    { val: '5', label: 'Paper 5 (Planning, Analysis & Evaluation)' },
  ],
  '9709': [
    { val: '1', label: 'Paper 1 (Pure Mathematics 1)' },
    { val: '2', label: 'Paper 2 (Pure Mathematics 2)' },
    { val: '3', label: 'Paper 3 (Pure Mathematics 3)' },
    { val: '4', label: 'Paper 4 (Mechanics)' },
    { val: '5', label: 'Paper 5 (Probability & Statistics 1)' },
    { val: '6', label: 'Paper 6 (Probability & Statistics 2)' },
  ],
  '9608': [
    { val: '1', label: 'Paper 1 (Theory Fundamentals)' },
    { val: '2', label: 'Paper 2 (Problem-Solving & Programming)' },
    { val: '3', label: 'Paper 3 (Advanced Theory)' },
    { val: '4', label: 'Paper 4 (Processor Fundamentals & OOP)' },
  ],
  '9618': [
    { val: '1', label: 'Paper 1 (Theory Fundamentals)' },
    { val: '2', label: 'Paper 2 (Fundamental Problem-solving & Programming)' },
    { val: '3', label: 'Paper 3 (Advanced Theory)' },
    { val: '4', label: 'Paper 4 (Practical)' },
  ],
};

export const RICH_NOTES: RichNote[] = [
  {
    category: 'chem',
    type: 'PDF Guide',
    time: '15 min read',
    title: 'Chemistry 9701 Syllabus & Core Checklist',
    path: 'resources/Alevel/Alevel notes/alevel stllabusses/chemistry 9701.pdf',
    summary:
      'Comprehensive official guide covering physical, inorganic, and organic chemistry. Essential for tracking exam boundaries.',
    keyPoints: [
      'Atomic structure & stoichiometry',
      'Chemical energetics (Hess Law)',
      'Reaction mechanisms & functional groups',
    ],
  },
  {
    category: 'math',
    type: 'Syllabus',
    time: '10 min read',
    title: 'Mathematics 9709 Official Syllabus',
    path: 'resources/Alevel/Alevel notes/alevel stllabusses/maths 9709.pdf',
    summary:
      'Complete breakdown of Pure Mathematics 1, 3, Mechanics, and Probability & Statistics components.',
    keyPoints: [
      'Algebra & calculus standards',
      'Trigonometric identities (MF19)',
      'Vector geometry fundamentals',
    ],
  },
  {
    category: 'phys',
    type: 'Syllabus',
    time: '12 min read',
    title: 'Physics 9702 Official Syllabus',
    path: 'resources/Alevel/Alevel notes/alevel stllabusses/physics 9702.pdf',
    summary:
      'Guide to physical quantities, mechanics, waves, electricity, and practical exam paper structures.',
    keyPoints: [
      'SI base units & uncertainty analysis',
      'Kinematics & projectile motion',
      'Superposition & double slit equations',
    ],
  },
  {
    category: 'cs',
    type: 'Syllabus',
    time: '15 min read',
    title: 'Computer Science 9608 Official Syllabus',
    path: 'resources/Alevel/Alevel notes/alevel stllabusses/computer science 9608.pdf',
    summary:
      'Full syllabus overview covering data representation, software development, pseudocode rules, and databases.',
    keyPoints: [
      'Information representation & logic gates',
      'Pseudocode standard syntax rules',
      'Relational database concepts',
    ],
  },
];

export interface ExamCalendarDay {
  day: number;
  label?: string;
  subject?: 'chem' | 'phys' | 'math' | 'cs';
}

export interface MonthCalendar {
  title: string;
  examCount: string;
  leadingEmpty: number;
  totalDays: number;
  highlights: Record<number, { label: string; subject: 'chem' | 'phys' | 'math' | 'cs' }>;
  summaryLines: Array<{ date: string; text: string; subject: 'chem' | 'phys' | 'math' | 'cs' }>;
}

export const TIMETABLE_MONTHS: MonthCalendar[] = [
  {
    title: 'April 2027',
    examCount: '3 Exams',
    leadingEmpty: 3,
    totalDays: 30,
    highlights: {
      27: { label: 'Chem P33', subject: 'chem' },
      28: { label: 'Math P12', subject: 'math' },
      29: { label: 'Phys P33', subject: 'phys' },
    },
    summaryLines: [
      { date: 'Apr 27', text: 'Chem P33 (AM)', subject: 'chem' },
      { date: 'Apr 28', text: 'Math P12 (PM)', subject: 'math' },
      { date: 'Apr 29', text: 'Phys P33 (AM)', subject: 'phys' },
    ],
  },
  {
    title: 'May 2027',
    examCount: '10 Exams',
    leadingEmpty: 5,
    totalDays: 31,
    highlights: {
      5: { label: 'Chem P42', subject: 'chem' },
      7: { label: 'Math P22 & P42', subject: 'math' },
      10: { label: 'Phys P42 & CS P12', subject: 'phys' },
      11: { label: 'Math P52', subject: 'math' },
      12: { label: 'Phys P22 & P52', subject: 'phys' },
      13: { label: 'CS P22', subject: 'cs' },
      18: { label: 'Phys P34', subject: 'phys' },
      19: { label: 'Chem P22 & P52', subject: 'chem' },
      27: { label: 'Chem P34', subject: 'chem' },
    },
    summaryLines: [
      { date: 'May 5', text: 'Chem P42', subject: 'chem' },
      { date: 'May 7', text: 'Math P22 & P42', subject: 'math' },
      { date: 'May 10', text: 'Phys P42 & CS P12', subject: 'phys' },
      { date: 'May 11', text: 'Math P52', subject: 'math' },
      { date: 'May 12', text: 'Phys P22 & P52', subject: 'phys' },
      { date: 'May 13', text: 'CS P22', subject: 'cs' },
      { date: 'May 18', text: 'Phys P34', subject: 'phys' },
      { date: 'May 19', text: 'Chem P22 & P52', subject: 'chem' },
      { date: 'May 27', text: 'Chem P34', subject: 'chem' },
    ],
  },
  {
    title: 'June 2027',
    examCount: '2 Exams',
    leadingEmpty: 1,
    totalDays: 30,
    highlights: {
      8: { label: 'Chem P12', subject: 'chem' },
      10: { label: 'Phys P12', subject: 'phys' },
    },
    summaryLines: [
      { date: 'June 8', text: 'Chem P12 (AM)', subject: 'chem' },
      { date: 'June 10', text: 'Phys P12 (AM)', subject: 'phys' },
    ],
  },
];

export interface SubjectScheduleCard {
  subject: 'chem' | 'phys' | 'math' | 'cs';
  title: string;
  zone: string;
  papers: Array<{ name: string; date: string; session: 'AM' | 'PM' }>;
}

export const SUBJECT_SCHEDULES: SubjectScheduleCard[] = [
  {
    subject: 'chem',
    title: 'Chemistry (9701)',
    zone: 'Zone 4',
    papers: [
      { name: 'Paper 33 (Advanced Practical Skills 1)', date: 'Tuesday, 27 April 2027', session: 'AM' },
      { name: 'Paper 42 (A Level Structured Questions)', date: 'Wednesday, 5 May 2027', session: 'AM' },
      { name: 'Paper 22 (AS Level Structured Questions)', date: 'Wednesday, 19 May 2027', session: 'AM' },
      { name: 'Paper 52 (Planning, Analysis & Evaluation)', date: 'Wednesday, 19 May 2027', session: 'AM' },
      { name: 'Paper 34 (Advanced Practical Skills 2)', date: 'Thursday, 27 May 2027', session: 'AM' },
      { name: 'Paper 12 (Multiple Choice)', date: 'Tuesday, 8 June 2027', session: 'AM' },
    ],
  },
  {
    subject: 'phys',
    title: 'Physics (9702)',
    zone: 'Zone 4',
    papers: [
      { name: 'Paper 33 (Advanced Practical Skills 1)', date: 'Thursday, 29 April 2027', session: 'AM' },
      { name: 'Paper 42 (A Level Structured Questions)', date: 'Monday, 10 May 2027', session: 'AM' },
      { name: 'Paper 52 (Planning, Analysis & Evaluation)', date: 'Wednesday, 12 May 2027', session: 'AM' },
      { name: 'Paper 22 (AS Level Structured Questions)', date: 'Wednesday, 12 May 2027', session: 'AM' },
      { name: 'Paper 34 (Advanced Practical Skills 2)', date: 'Tuesday, 18 May 2027', session: 'AM' },
      { name: 'Paper 12 (Multiple Choice)', date: 'Thursday, 10 June 2027', session: 'AM' },
    ],
  },
  {
    subject: 'math',
    title: 'Mathematics (9709)',
    zone: 'Zone 4',
    papers: [
      { name: 'Paper 12 (Pure Mathematics 1)', date: 'Wednesday, 28 April 2027', session: 'PM' },
      { name: 'Paper 22 (Pure Mathematics 2)', date: 'Friday, 7 May 2027', session: 'PM' },
      { name: 'Paper 42 (Mechanics)', date: 'Friday, 7 May 2027', session: 'PM' },
      { name: 'Paper 52 (Probability & Statistics 1)', date: 'Tuesday, 11 May 2027', session: 'PM' },
    ],
  },
  {
    subject: 'cs',
    title: 'Computer Science (9618)',
    zone: 'Zone 4',
    papers: [
      { name: 'Paper 12 (Theory Fundamentals)', date: 'Monday, 10 May 2027', session: 'PM' },
      { name: 'Paper 22 (Problem-Solving & Programming)', date: 'Thursday, 13 May 2027', session: 'PM' },
    ],
  },
];

export function getLetterGrade(percentage: number): { grade: string; colorClass: string } {
  if (percentage >= 85) return { grade: 'A*', colorClass: 'text-emerald-700 dark:text-emerald-400' };
  if (percentage >= 75) return { grade: 'A', colorClass: 'text-emerald-600 dark:text-emerald-300' };
  if (percentage >= 65) return { grade: 'B', colorClass: 'text-sky-700 dark:text-sky-400' };
  if (percentage >= 55) return { grade: 'C', colorClass: 'text-amber-700 dark:text-amber-400' };
  if (percentage >= 45) return { grade: 'D', colorClass: 'text-orange-700 dark:text-orange-400' };
  if (percentage >= 35) return { grade: 'E', colorClass: 'text-rose-700 dark:text-rose-400' };
  return { grade: 'U', colorClass: 'text-rose-800 dark:text-rose-500' };
}
