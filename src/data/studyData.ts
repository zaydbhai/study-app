import type { RichNote, StudyLevel } from '../types/portal';

export type SyllabusLevel = 'AS' | 'A2' | 'BOTH';
export type MathStrand = 'Pure' | 'Stats' | 'Mechanics';

export interface StructuredChecklistItem {
  topic: string;
  level: SyllabusLevel;
  section: string;
  strand?: MathStrand;
}

export interface GeneratorTopicSpec {
  level: SyllabusLevel;
  section: string;
  strand?: MathStrand;
  papers?: string[];
}

export interface PaperComponentOption {
  val: string;
  label: string;
  level: 'AS' | 'A2';
  strand?: MathStrand;
}

export const PORTAL_ACCOUNTS = [
  { id: 'zayd', label: 'Zayd' },
  { id: 'ahmed', label: 'Ahmed' },
  { id: 'talha', label: 'Talha' },
  { id: 'suleiman', label: 'Suleiman' },
  { id: 'abdul bari khan', label: 'Abdul Bari Khan' },
  { id: 'sufyan', label: 'Sufyan' },
  { id: 'Ayan', label: 'Ayan' },
] as const;

export const CHECKLIST_STRUCTURED: Record<string, StructuredChecklistItem[]> = {
  '9701': [
    { topic: 'Atomic Structure', level: 'AS', section: 'Physical Chemistry · AS' },
    { topic: 'Chemical Bonding', level: 'AS', section: 'Physical Chemistry · AS' },
    { topic: 'States of Matter', level: 'AS', section: 'Physical Chemistry · AS' },
    { topic: 'Chemical Energetics', level: 'BOTH', section: 'Physical Chemistry · AS & A2' },
    { topic: 'Electrochemistry', level: 'BOTH', section: 'Physical Chemistry · AS & A2' },
    { topic: 'Equilibria', level: 'BOTH', section: 'Physical Chemistry · AS & A2' },
    { topic: 'Reaction Kinetics', level: 'BOTH', section: 'Physical Chemistry · AS & A2' },
    { topic: 'Group 2 & 17', level: 'BOTH', section: 'Inorganic Chemistry' },
    { topic: 'Nitrogen & Sulfur', level: 'AS', section: 'Inorganic Chemistry' },
    { topic: 'Organic Intro', level: 'AS', section: 'Organic Chemistry · AS' },
    { topic: 'Hydrocarbons', level: 'AS', section: 'Organic Chemistry · AS' },
    { topic: 'Halogenoalkanes', level: 'AS', section: 'Organic Chemistry · AS' },
    { topic: 'Hydroxy Compounds', level: 'AS', section: 'Organic Chemistry · AS' },
    { topic: 'Carbonyl Compounds', level: 'AS', section: 'Organic Chemistry · AS' },
    { topic: 'Carboxylic Acids & Esters', level: 'BOTH', section: 'Organic Chemistry · A2 & Synthesis' },
  ],
  '9702': [
    { topic: 'Physical Quantities & Units', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Kinematics', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Dynamics', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Forces, Density & Pressure', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Work, Energy & Power', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Deformation of Solids', level: 'AS', section: 'Mechanics & Materials · AS' },
    { topic: 'Waves & Superposition', level: 'AS', section: 'Waves & Electricity · AS' },
    { topic: 'Current Electricity', level: 'AS', section: 'Waves & Electricity · AS' },
    { topic: 'D.C. Circuits', level: 'AS', section: 'Waves & Electricity · AS' },
    { topic: 'Particle Physics', level: 'AS', section: 'Waves & Electricity · AS' },
    { topic: 'Circular Motion', level: 'A2', section: 'Fields, Thermal & Quantum · A2' },
    { topic: 'Gravitational Fields', level: 'A2', section: 'Fields, Thermal & Quantum · A2' },
    { topic: 'Oscillations', level: 'A2', section: 'Fields, Thermal & Quantum · A2' },
    { topic: 'Electric Fields', level: 'A2', section: 'Fields, Thermal & Quantum · A2' },
  ],
  '9709': [
    { topic: 'Algebra & Functions', level: 'AS', section: 'Pure Mathematics 1 · AS', strand: 'Pure' },
    { topic: 'Coordinate Geometry', level: 'AS', section: 'Pure Mathematics 1 · AS', strand: 'Pure' },
    { topic: 'Trigonometry', level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure' },
    { topic: 'Series & Binomial Expansion', level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure' },
    { topic: 'Differentiation', level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure' },
    { topic: 'Integration', level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure' },
    { topic: 'Numerical Solutions', level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure' },
    { topic: 'Vectors', level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure' },
    { topic: 'Differential Equations', level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure' },
    { topic: 'Complex Numbers', level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure' },
    { topic: 'Data Representation & Probability (S1)', level: 'AS', section: 'Probability & Statistics · AS (Paper 5)', strand: 'Stats' },
    { topic: 'Permutations, Discrete & Normal Dist. (S1)', level: 'AS', section: 'Probability & Statistics · AS (Paper 5)', strand: 'Stats' },
    { topic: 'Poisson, Continuous & Hypothesis Tests (S2)', level: 'A2', section: 'Probability & Statistics · A2 (Paper 6)', strand: 'Stats' },
    { topic: 'Mechanics - Kinematics', level: 'AS', section: 'Mechanics · Paper 4 (Optional M1)', strand: 'Mechanics' },
    { topic: 'Mechanics - Forces', level: 'AS', section: 'Mechanics · Paper 4 (Optional M1)', strand: 'Mechanics' },
  ],
  '9608': [
    { topic: 'Information Representation', level: 'AS', section: 'AS Computing Fundamentals' },
    { topic: 'Communication & Networking', level: 'BOTH', section: 'AS Computing Fundamentals' },
    { topic: 'Hardware & Processors', level: 'BOTH', section: 'AS Computing Fundamentals' },
    { topic: 'System Software', level: 'BOTH', section: 'AS Computing Fundamentals' },
    { topic: 'Security, Privacy & Data', level: 'BOTH', section: 'AS Computing Fundamentals' },
    { topic: 'Ethics & Ownership', level: 'AS', section: 'AS Computing Fundamentals' },
    { topic: 'Database & Data Modelling', level: 'BOTH', section: 'Algorithms & Programming' },
    { topic: 'Algorithm Design & Problem-Solving', level: 'BOTH', section: 'Algorithms & Programming' },
    { topic: 'Data Types & Structures', level: 'BOTH', section: 'Algorithms & Programming' },
    { topic: 'Software Development', level: 'BOTH', section: 'Algorithms & Programming' },
  ],
  '9618': [
    { topic: 'Information Representation', level: 'AS', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Communication & Internet', level: 'BOTH', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Hardware & Processors', level: 'BOTH', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'System Software', level: 'BOTH', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Security, Privacy & Data', level: 'BOTH', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Ethics & Ownership', level: 'AS', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Databases', level: 'AS', section: 'Paper 1 & 2 · AS Foundations' },
    { topic: 'Algorithm Design & Problem-Solving', level: 'BOTH', section: 'Programming & Algorithms' },
    { topic: 'Data Types & Structures', level: 'BOTH', section: 'Programming & Algorithms' },
    { topic: 'Programming & Software Development', level: 'BOTH', section: 'Programming & Algorithms' },
    { topic: 'Further Programming & AI', level: 'A2', section: 'Paper 3 & 4 · A2 Advanced' },
  ],
  '9700': [
    { topic: 'Cell Structure', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'Biological Molecules', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'Enzymes', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'Cell Membranes & Transport', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'The Mitotic Cell Cycle', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'Nucleic Acids & Protein Synthesis', level: 'AS', section: 'Cells & Biochemistry · AS' },
    { topic: 'Transport in Plants', level: 'AS', section: 'Transport & Immunity · AS' },
    { topic: 'Transport in Mammals', level: 'AS', section: 'Transport & Immunity · AS' },
    { topic: 'Gas Exchange', level: 'AS', section: 'Transport & Immunity · AS' },
    { topic: 'Infectious Diseases & Immunity', level: 'AS', section: 'Transport & Immunity · AS' },
    { topic: 'Energy & Respiration', level: 'A2', section: 'Bioenergetics, Genetics & Evolution · A2' },
    { topic: 'Photosynthesis', level: 'A2', section: 'Bioenergetics, Genetics & Evolution · A2' },
    { topic: 'Homeostasis & Coordination', level: 'A2', section: 'Bioenergetics, Genetics & Evolution · A2' },
    { topic: 'Inheritance, Selection & Evolution', level: 'A2', section: 'Bioenergetics, Genetics & Evolution · A2' },
    { topic: 'Biodiversity & Genetic Technology', level: 'A2', section: 'Bioenergetics, Genetics & Evolution · A2' },
  ],
  '9708': [
    { topic: 'Basic Economic Ideas & Resource Allocation', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'The Price System & Microeconomy', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'Government Microeconomic Intervention', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'The Macroeconomy', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'Government Macroeconomic Intervention', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'International Economic Issues', level: 'BOTH', section: 'AS Microeconomics & Macro' },
    { topic: 'Utility, Efficiency & Market Failure', level: 'A2', section: 'A2 Advanced Micro & Macro' },
    { topic: 'Labour Markets & Income Distribution', level: 'A2', section: 'A2 Advanced Micro & Macro' },
    { topic: 'Money, Banking & Monetary Policy', level: 'A2', section: 'A2 Advanced Micro & Macro' },
    { topic: 'Economic Growth & Development', level: 'A2', section: 'A2 Advanced Micro & Macro' },
  ],
  '9609': [
    { topic: 'Enterprise & Business Structure', level: 'AS', section: 'AS Business Foundations' },
    { topic: 'Business Objectives & Stakeholders', level: 'BOTH', section: 'AS Business Foundations' },
    { topic: 'Management & Leadership', level: 'BOTH', section: 'AS Business Foundations' },
    { topic: 'Motivation & Human Resources', level: 'BOTH', section: 'AS Business Foundations' },
    { topic: 'Marketing & Market Research', level: 'BOTH', section: 'AS Business Foundations' },
    { topic: 'The Marketing Mix', level: 'BOTH', section: 'AS Business Foundations' },
    { topic: 'Operations & Inventory Management', level: 'BOTH', section: 'Operations & Finance' },
    { topic: 'Quality & Capacity Utilisation', level: 'A2', section: 'A2 Strategy & Decision-Making' },
    { topic: 'Business Finance & Cash Flow', level: 'AS', section: 'Operations & Finance' },
    { topic: 'Accounting Ratios & Investment Appraisal', level: 'A2', section: 'A2 Strategy & Decision-Making' },
    { topic: 'Strategic Analysis & Implementation', level: 'A2', section: 'A2 Strategy & Decision-Making' },
  ],
  '9706': [
    { topic: 'The Accounting Cycle & Double-Entry', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Books of Prime Entry & Control Accounts', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Non-Current Assets & Depreciation', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Accruals, Prepayments & Bad Debts', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Bank Reconciliation & Error Correction', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Sole Trader & Partnership Statements', level: 'AS', section: 'AS Financial & Cost Accounting' },
    { topic: 'Limited Company Financial Statements', level: 'BOTH', section: 'Financial Statements & Costing' },
    { topic: 'Marginal & Absorption Costing', level: 'AS', section: 'Financial Statements & Costing' },
    { topic: 'Accounting Ratios & Cash Flow Statements', level: 'A2', section: 'A2 Financial & Management Accounting' },
    { topic: 'Manufacturing Accounts & Incomplete Records', level: 'A2', section: 'A2 Financial & Management Accounting' },
    { topic: 'Budgeting, Standard Costing & Investment Appraisal', level: 'A2', section: 'A2 Financial & Management Accounting' },
  ],
  '9231': [
    { topic: 'Roots of Polynomial Equations', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Rational Functions & Graphs', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Summation of Series', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Matrices & Transformations', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Polar Coordinates', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Vectors & 3D Geometry', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Proof by Mathematical Induction', level: 'AS', section: 'Further Pure 1 · AS' },
    { topic: 'Hyperbolic Functions & Calculus', level: 'A2', section: 'Further Pure 2 & Applied · A2' },
    { topic: 'Differential Equations', level: 'A2', section: 'Further Pure 2 & Applied · A2' },
    { topic: 'Complex Numbers & De Moivre Theorem', level: 'A2', section: 'Further Pure 2 & Applied · A2' },
    { topic: 'Further Mechanics', level: 'BOTH', section: 'Applied · Mechanics & Statistics' },
    { topic: 'Further Probability & Statistics', level: 'BOTH', section: 'Applied · Mechanics & Statistics' },
  ],
  '9990': [
    { topic: 'Research Methods & Ethics', level: 'BOTH', section: 'AS Core Studies & Methods' },
    { topic: 'Biological Approach', level: 'AS', section: 'AS Core Studies & Methods' },
    { topic: 'Cognitive Approach', level: 'AS', section: 'AS Core Studies & Methods' },
    { topic: 'Learning Approach', level: 'AS', section: 'AS Core Studies & Methods' },
    { topic: 'Social Approach', level: 'AS', section: 'AS Core Studies & Methods' },
    { topic: 'Abnormality & Clinical Psychology', level: 'A2', section: 'A2 Specialist Options' },
    { topic: 'Consumer Psychology', level: 'A2', section: 'A2 Specialist Options' },
    { topic: 'Health Psychology', level: 'A2', section: 'A2 Specialist Options' },
    { topic: 'Organisational Psychology', level: 'A2', section: 'A2 Specialist Options' },
  ],
  '9093': [
    { topic: 'Form, Structure & Language Analysis', level: 'AS', section: 'AS Reading & Writing (P1 & P2)' },
    { topic: 'Directed & Reflective Writing', level: 'AS', section: 'AS Reading & Writing (P1 & P2)' },
    { topic: 'Shorter Writing & Commentary', level: 'AS', section: 'AS Reading & Writing (P1 & P2)' },
    { topic: 'Extended Discursive & Narrative Writing', level: 'AS', section: 'AS Reading & Writing (P1 & P2)' },
    { topic: 'Language Change & History of English', level: 'A2', section: 'A2 Language Analysis & Topics (P3 & P4)' },
    { topic: 'Child Language Acquisition', level: 'A2', section: 'A2 Language Analysis & Topics (P3 & P4)' },
    { topic: 'English in the World', level: 'A2', section: 'A2 Language Analysis & Topics (P3 & P4)' },
    { topic: 'Language & the Self', level: 'A2', section: 'A2 Language Analysis & Topics (P3 & P4)' },
  ],
};

export const TOPICS_DATA: Record<string, string[]> = Object.fromEntries(
  Object.entries(CHECKLIST_STRUCTURED).map(([code, items]) => [code, items.map((i) => i.topic)])
);

export const GENERATOR_TOPIC_META: Record<string, Record<string, GeneratorTopicSpec>> = {
  '9701': {
    'Atomic structure': { level: 'AS', section: 'Physical Chemistry · AS', papers: ['1', '2'] },
    'Atoms, molecules and stoichiometry': { level: 'AS', section: 'Physical Chemistry · AS', papers: ['1', '2'] },
    'Chemical bonding': { level: 'AS', section: 'Physical Chemistry · AS', papers: ['1', '2'] },
    'States of matter': { level: 'AS', section: 'Physical Chemistry · AS', papers: ['1', '2'] },
    'Chemical energetics': { level: 'BOTH', section: 'Physical Chemistry · AS & A2', papers: ['1', '2', '4'] },
    Electrochemistry: { level: 'BOTH', section: 'Physical Chemistry · AS & A2', papers: ['1', '2', '4'] },
    Equilibria: { level: 'BOTH', section: 'Physical Chemistry · AS & A2', papers: ['1', '2', '4'] },
    'Reaction kinetics': { level: 'BOTH', section: 'Physical Chemistry · AS & A2', papers: ['1', '2', '4'] },
    'The Periodic Table: chemical periodicity': { level: 'AS', section: 'Inorganic Chemistry · AS', papers: ['1', '2'] },
    'Group 2': { level: 'BOTH', section: 'Inorganic Chemistry · AS & A2', papers: ['1', '2', '4'] },
    'Group 17': { level: 'AS', section: 'Inorganic Chemistry · AS', papers: ['1', '2'] },
    'Nitrogen and sulfur': { level: 'AS', section: 'Inorganic Chemistry · AS', papers: ['1', '2'] },
    'Chemistry of transition elements': { level: 'A2', section: 'Inorganic Chemistry · A2', papers: ['4'] },
    'Introduction to organic chemistry': { level: 'AS', section: 'Organic Chemistry · AS', papers: ['1', '2'] },
    Hydrocarbons: { level: 'AS', section: 'Organic Chemistry · AS', papers: ['1', '2'] },
    'Halogen compounds': { level: 'AS', section: 'Organic Chemistry · AS', papers: ['1', '2'] },
    'Hydroxy compounds': { level: 'AS', section: 'Organic Chemistry · AS', papers: ['1', '2'] },
    'Carbonyl compounds': { level: 'AS', section: 'Organic Chemistry · AS', papers: ['1', '2'] },
    'Carboxylic acids and derivatives': { level: 'BOTH', section: 'Organic Chemistry · AS & A2', papers: ['1', '2', '4'] },
    Arenes: { level: 'A2', section: 'Advanced Organic & Analysis · A2', papers: ['4'] },
    'Nitrogen compounds': { level: 'A2', section: 'Advanced Organic & Analysis · A2', papers: ['4'] },
    Polymerisation: { level: 'BOTH', section: 'Organic Chemistry · AS & A2', papers: ['1', '2', '4'] },
    'Organic synthesis': { level: 'BOTH', section: 'Organic Chemistry · AS & A2', papers: ['1', '2', '4'] },
    'Analytical techniques': { level: 'BOTH', section: 'Organic Chemistry · AS & A2', papers: ['1', '2', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9702': {
    'Physical quantities and units': { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    Kinematics: { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    Dynamics: { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    'Forces, density and pressure': { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    'Work, energy and power': { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    'Deformation of solids': { level: 'AS', section: 'Mechanics & Materials · AS', papers: ['1', '2'] },
    Waves: { level: 'AS', section: 'Waves & Electricity · AS', papers: ['1', '2'] },
    Superposition: { level: 'AS', section: 'Waves & Electricity · AS', papers: ['1', '2'] },
    'Current of electricity': { level: 'AS', section: 'Waves & Electricity · AS', papers: ['1', '2'] },
    'D.C. circuits': { level: 'AS', section: 'Waves & Electricity · AS', papers: ['1', '2'] },
    'Particle physics': { level: 'AS', section: 'Waves & Electricity · AS', papers: ['1', '2'] },
    'Motion in a circle': { level: 'A2', section: 'Thermal, Circular & Oscillations · A2', papers: ['4'] },
    'Gravitational fields': { level: 'A2', section: 'Thermal, Circular & Oscillations · A2', papers: ['4'] },
    'Temperature and ideal gases': { level: 'A2', section: 'Thermal, Circular & Oscillations · A2', papers: ['4'] },
    'Thermal properties of materials': { level: 'A2', section: 'Thermal, Circular & Oscillations · A2', papers: ['4'] },
    Oscillations: { level: 'A2', section: 'Thermal, Circular & Oscillations · A2', papers: ['4'] },
    'Electric fields': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    Capacitance: { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Magnetic fields': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Electromagnetic induction': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Alternating currents': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Quantum physics': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Atomic and nuclear physics': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    'Medical physics': { level: 'A2', section: 'Fields, Induction & Quantum · A2', papers: ['4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9709': {
    Quadratics: { level: 'AS', section: 'Pure Mathematics 1 · AS', strand: 'Pure', papers: ['1'] },
    Functions: { level: 'AS', section: 'Pure Mathematics 1 · AS', strand: 'Pure', papers: ['1', '2', '3'] },
    'Coordinate geometry': { level: 'AS', section: 'Pure Mathematics 1 · AS', strand: 'Pure', papers: ['1'] },
    Series: { level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure', papers: ['1', '3'] },
    Algebra: { level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure', papers: ['1', '2', '3'] },
    Trigonometry: { level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure', papers: ['1', '2', '3'] },
    Differentiation: { level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure', papers: ['1', '2', '3'] },
    Integration: { level: 'BOTH', section: 'Pure Mathematics · AS & A2', strand: 'Pure', papers: ['1', '2', '3'] },
    'Logarithmic and exponential functions': { level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure', papers: ['2', '3'] },
    'Numerical solution of equations': { level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure', papers: ['2', '3'] },
    Vectors: { level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure', papers: ['3'] },
    'Differential equations': { level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure', papers: ['3'] },
    'Complex numbers': { level: 'A2', section: 'Pure Mathematics 2 & 3 · A2', strand: 'Pure', papers: ['3'] },
    'Representation of data': { level: 'AS', section: 'Probability & Statistics 1 · AS (P5)', strand: 'Stats', papers: ['5'] },
    'Permutations and combinations': { level: 'AS', section: 'Probability & Statistics 1 · AS (P5)', strand: 'Stats', papers: ['5'] },
    Probability: { level: 'AS', section: 'Probability & Statistics 1 · AS (P5)', strand: 'Stats', papers: ['5'] },
    'Discrete random variables': { level: 'AS', section: 'Probability & Statistics 1 · AS (P5)', strand: 'Stats', papers: ['5'] },
    'The normal distribution': { level: 'BOTH', section: 'Probability & Statistics · P5 & P6', strand: 'Stats', papers: ['5', '6'] },
    'The Poisson distribution': { level: 'A2', section: 'Probability & Statistics 2 · A2 (P6)', strand: 'Stats', papers: ['6'] },
    'Continuous random variables': { level: 'A2', section: 'Probability & Statistics 2 · A2 (P6)', strand: 'Stats', papers: ['6'] },
    'Sampling and estimation': { level: 'A2', section: 'Probability & Statistics 2 · A2 (P6)', strand: 'Stats', papers: ['6'] },
    'Hypothesis tests': { level: 'A2', section: 'Probability & Statistics 2 · A2 (P6)', strand: 'Stats', papers: ['6'] },
    'Kinematics of motion in a straight line': { level: 'AS', section: 'Mechanics · Maths Paper 4 (M1)', strand: 'Mechanics', papers: ['4'] },
    'Forces and equilibrium': { level: 'AS', section: 'Mechanics · Maths Paper 4 (M1)', strand: 'Mechanics', papers: ['4'] },
    'Energy, work and power': { level: 'AS', section: 'Mechanics · Maths Paper 4 (M1)', strand: 'Mechanics', papers: ['4'] },
    Momentum: { level: 'AS', section: 'Mechanics · Maths Paper 4 (M1)', strand: 'Mechanics', papers: ['4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9608': {
    'Information representation': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1', '2'] },
    'Communication and Internet technologies': { level: 'BOTH', section: 'Systems & Networks', papers: ['1', '3'] },
    Hardware: { level: 'BOTH', section: 'Systems & Networks', papers: ['1', '3'] },
    'Processor fundamentals': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1'] },
    'System software': { level: 'BOTH', section: 'Systems & Networks', papers: ['1', '3'] },
    'Security, privacy and data integrity': { level: 'BOTH', section: 'Systems & Networks', papers: ['1', '3'] },
    'Ethics and ownership': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1'] },
    Databases: { level: 'BOTH', section: 'Algorithms, Data & Software', papers: ['1', '3'] },
    'Algorithm design and problem-solving': { level: 'BOTH', section: 'Algorithms, Data & Software', papers: ['2', '4'] },
    'Data types and structures': { level: 'BOTH', section: 'Algorithms, Data & Software', papers: ['2', '4'] },
    Programming: { level: 'BOTH', section: 'Algorithms, Data & Software', papers: ['2', '4'] },
    'Software development': { level: 'BOTH', section: 'Algorithms, Data & Software', papers: ['2', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9618': {
    'Information representation': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1', '2'] },
    Communication: { level: 'BOTH', section: 'Theory & Hardware', papers: ['1', '3'] },
    Hardware: { level: 'BOTH', section: 'Theory & Hardware', papers: ['1', '3'] },
    'Processor fundamentals': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1'] },
    'System software': { level: 'BOTH', section: 'Theory & Hardware', papers: ['1', '3'] },
    'Security, privacy and data integrity': { level: 'BOTH', section: 'Theory & Hardware', papers: ['1', '3'] },
    'Ethics and ownership': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1'] },
    Databases: { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['1'] },
    'Algorithm design and problem-solving': { level: 'BOTH', section: 'Programming & Algorithms', papers: ['2', '4'] },
    'Data types and structures': { level: 'BOTH', section: 'Programming & Algorithms', papers: ['2', '4'] },
    Programming: { level: 'BOTH', section: 'Programming & Algorithms', papers: ['2', '4'] },
    'Software development': { level: 'AS', section: 'Paper 1 & 2 · AS Foundations', papers: ['2'] },
    'Further programming and AI': { level: 'A2', section: 'Paper 3 & 4 · A2 Advanced', papers: ['3', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9700': {
    'Cell structure': { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    'Biological molecules': { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    Enzymes: { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    'Cell membranes and transport': { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    'The mitotic cell cycle': { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    'Nucleic acids and protein synthesis': { level: 'AS', section: 'Cells & Biochemistry · AS', papers: ['1', '2'] },
    'Transport in plants': { level: 'AS', section: 'Transport & Immunity · AS', papers: ['1', '2'] },
    'Transport in mammals': { level: 'AS', section: 'Transport & Immunity · AS', papers: ['1', '2'] },
    'Gas exchange': { level: 'AS', section: 'Transport & Immunity · AS', papers: ['1', '2'] },
    'Infectious diseases': { level: 'AS', section: 'Transport & Immunity · AS', papers: ['1', '2'] },
    Immunity: { level: 'AS', section: 'Transport & Immunity · AS', papers: ['1', '2'] },
    'Energy and respiration': { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    Photosynthesis: { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    Homeostasis: { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    'Control and coordination': { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    Inheritance: { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    'Selection and evolution': { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    'Classification, biodiversity and conservation': { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    'Genetic technology': { level: 'A2', section: 'Bioenergetics, Genetics & Ecology · A2', papers: ['4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9708': {
    'Basic economic ideas and resource allocation': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'The price system and the microeconomy': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'Government microeconomic intervention': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'The macroeconomy': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'Government macroeconomic intervention': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'International economic issues': { level: 'BOTH', section: 'Microeconomics & Macro · AS & A2' },
    'Utility, efficiency and market failure': { level: 'A2', section: 'Advanced Micro & Development · A2', papers: ['3', '4'] },
    'Labour markets and income distribution': { level: 'A2', section: 'Advanced Micro & Development · A2', papers: ['3', '4'] },
    'Money and banking': { level: 'A2', section: 'Advanced Micro & Development · A2', papers: ['3', '4'] },
    'Economic growth and development': { level: 'A2', section: 'Advanced Micro & Development · A2', papers: ['3', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9609': {
    'Enterprise and business structure': { level: 'AS', section: 'AS Business Foundations', papers: ['1', '2'] },
    'Business objectives and stakeholders': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'Management and leadership': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'Motivation and human resource management': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'Marketing and market research': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'The marketing mix': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'Operations and inventory management': { level: 'BOTH', section: 'People, Marketing & Operations' },
    'Business finance and cash flow': { level: 'AS', section: 'AS Business Foundations', papers: ['1', '2'] },
    'Quality and capacity utilisation': { level: 'A2', section: 'A2 Strategy & Quantitative Decisions', papers: ['3', '4'] },
    'Accounting ratios and investment appraisal': { level: 'A2', section: 'A2 Strategy & Quantitative Decisions', papers: ['3', '4'] },
    'Strategic analysis and implementation': { level: 'A2', section: 'A2 Strategy & Quantitative Decisions', papers: ['3', '4'] },
    'External influences on business': { level: 'BOTH', section: 'A2 Strategy & Quantitative Decisions' },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9706': {
    'The accounting cycle and double-entry': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Books of prime entry and control accounts': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Non-current assets and depreciation': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Accruals, prepayments and irrecoverable debts': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Bank reconciliation and correction of errors': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Financial statements of sole traders and partnerships': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Limited company financial statements': { level: 'BOTH', section: 'Financial & Cost Reporting' },
    'Marginal and absorption costing': { level: 'AS', section: 'AS Financial & Cost Accounting', papers: ['1', '2'] },
    'Accounting ratios and statements of cash flows': { level: 'A2', section: 'A2 Financial & Management Accounting', papers: ['3', '4'] },
    'Manufacturing accounts and incomplete records': { level: 'A2', section: 'A2 Financial & Management Accounting', papers: ['3', '4'] },
    'Budgeting and standard costing': { level: 'A2', section: 'A2 Financial & Management Accounting', papers: ['3', '4'] },
    'Investment appraisal': { level: 'A2', section: 'A2 Financial & Management Accounting', papers: ['3', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9231': {
    'Roots of polynomial equations': { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    'Rational functions and graphs': { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    'Summation of series': { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    Matrices: { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    'Polar coordinates': { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    Vectors: { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    'Proof by induction': { level: 'AS', section: 'Further Pure 1 · AS', papers: ['1'] },
    'Hyperbolic functions': { level: 'A2', section: 'Further Pure 2 · A2', papers: ['2'] },
    'Differentiation and integration': { level: 'BOTH', section: 'Further Pure · AS & A2', papers: ['1', '2'] },
    'Complex numbers': { level: 'A2', section: 'Further Pure 2 · A2', papers: ['2'] },
    'Differential equations': { level: 'A2', section: 'Further Pure 2 · A2', papers: ['2'] },
    'Further mechanics': { level: 'BOTH', section: 'Further Mechanics & Statistics', papers: ['3'] },
    'Further probability and statistics': { level: 'BOTH', section: 'Further Mechanics & Statistics', papers: ['4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9990': {
    'Research methods and ethics': { level: 'BOTH', section: 'AS Core Studies & Methods' },
    'Biological approach': { level: 'AS', section: 'AS Core Studies & Methods', papers: ['1', '2'] },
    'Cognitive approach': { level: 'AS', section: 'AS Core Studies & Methods', papers: ['1', '2'] },
    'Learning approach': { level: 'AS', section: 'AS Core Studies & Methods', papers: ['1', '2'] },
    'Social approach': { level: 'AS', section: 'AS Core Studies & Methods', papers: ['1', '2'] },
    'Clinical psychology': { level: 'A2', section: 'A2 Specialist Options', papers: ['3', '4'] },
    'Consumer psychology': { level: 'A2', section: 'A2 Specialist Options', papers: ['3', '4'] },
    'Health psychology': { level: 'A2', section: 'A2 Specialist Options', papers: ['3', '4'] },
    'Organisational psychology': { level: 'A2', section: 'A2 Specialist Options', papers: ['3', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
  '9093': {
    'Text analysis and commentary': { level: 'AS', section: 'AS Reading & Writing (P1 & P2)', papers: ['1', '2'] },
    'Directed writing': { level: 'AS', section: 'AS Reading & Writing (P1 & P2)', papers: ['1', '2'] },
    'Extended writing': { level: 'AS', section: 'AS Reading & Writing (P1 & P2)', papers: ['2'] },
    'Language change': { level: 'A2', section: 'A2 Language Topics (P3 & P4)', papers: ['3', '4'] },
    'Child language acquisition': { level: 'A2', section: 'A2 Language Topics (P3 & P4)', papers: ['3', '4'] },
    'English in the world': { level: 'A2', section: 'A2 Language Topics (P3 & P4)', papers: ['3', '4'] },
    'Language and the self': { level: 'A2', section: 'A2 Language Topics (P3 & P4)', papers: ['3', '4'] },
    Unclassified: { level: 'BOTH', section: 'Other / Unclassified' },
  },
};

export const GENERATOR_TOPICS: Record<string, string[]> = Object.fromEntries(
  Object.entries(GENERATOR_TOPIC_META).map(([code, map]) => [code, Object.keys(map)])
);

export const PAPER_COMPONENTS: Record<string, PaperComponentOption[]> = {
  '9701': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)', level: 'AS' },
    { val: '2', label: 'Paper 2 (AS Structured Questions)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Advanced Practical Skills)', level: 'AS' },
    { val: '4', label: 'Paper 4 (A Level Structured Questions)', level: 'A2' },
    { val: '5', label: 'Paper 5 (Planning, Analysis & Evaluation)', level: 'A2' },
  ],
  '9702': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)', level: 'AS' },
    { val: '2', label: 'Paper 2 (AS Structured Questions)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Advanced Practical Skills)', level: 'AS' },
    { val: '4', label: 'Paper 4 (A Level Structured Questions)', level: 'A2' },
    { val: '5', label: 'Paper 5 (Planning, Analysis & Evaluation)', level: 'A2' },
  ],
  '9700': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)', level: 'AS' },
    { val: '2', label: 'Paper 2 (AS Structured Questions)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Advanced Practical Skills)', level: 'AS' },
    { val: '4', label: 'Paper 4 (A Level Structured Questions)', level: 'A2' },
    { val: '5', label: 'Paper 5 (Planning, Analysis & Evaluation)', level: 'A2' },
  ],
  '9709': [
    { val: '1', label: 'Paper 1 (Pure Mathematics 1 · AS)', level: 'AS', strand: 'Pure' },
    { val: '2', label: 'Paper 2 (Pure Mathematics 2 · AS)', level: 'AS', strand: 'Pure' },
    { val: '3', label: 'Paper 3 (Pure Mathematics 3 · A2)', level: 'A2', strand: 'Pure' },
    { val: '4', label: 'Paper 4 (Mechanics · M1)', level: 'AS', strand: 'Mechanics' },
    { val: '5', label: 'Paper 5 (Probability & Statistics 1 · AS)', level: 'AS', strand: 'Stats' },
    { val: '6', label: 'Paper 6 (Probability & Statistics 2 · A2)', level: 'A2', strand: 'Stats' },
  ],
  '9231': [
    { val: '1', label: 'Paper 1 (Further Pure Mathematics 1)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Further Pure Mathematics 2)', level: 'A2' },
    { val: '3', label: 'Paper 3 (Further Mechanics)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Further Probability & Statistics)', level: 'A2' },
  ],
  '9708': [
    { val: '1', label: 'Paper 1 (AS Multiple Choice - MCQ)', level: 'AS' },
    { val: '2', label: 'Paper 2 (AS Data Response & Essays)', level: 'AS' },
    { val: '3', label: 'Paper 3 (A Level Multiple Choice - MCQ)', level: 'A2' },
    { val: '4', label: 'Paper 4 (A Level Data Response & Essays)', level: 'A2' },
  ],
  '9609': [
    { val: '1', label: 'Paper 1 (Business Concepts 1)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Business Concepts 2)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Business Decision-Making)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Business Strategy)', level: 'A2' },
  ],
  '9706': [
    { val: '1', label: 'Paper 1 (Multiple Choice - MCQ)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Fundamentals of Accounting)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Financial Accounting)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Cost & Management Accounting)', level: 'A2' },
  ],
  '9608': [
    { val: '1', label: 'Paper 1 (Theory Fundamentals)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Problem-Solving & Programming)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Advanced Theory)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Further Problem-Solving)', level: 'A2' },
  ],
  '9618': [
    { val: '1', label: 'Paper 1 (Theory Fundamentals)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Fundamental Problem-solving & Programming)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Advanced Theory)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Practical)', level: 'A2' },
  ],
  '9990': [
    { val: '1', label: 'Paper 1 (Approaches, Issues & Debates)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Research Methods)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Specialist Options: Approaches, Issues & Debates)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Specialist Options: Application & Research Methods)', level: 'A2' },
  ],
  '9093': [
    { val: '1', label: 'Paper 1 (Reading)', level: 'AS' },
    { val: '2', label: 'Paper 2 (Writing)', level: 'AS' },
    { val: '3', label: 'Paper 3 (Language Analysis)', level: 'A2' },
    { val: '4', label: 'Paper 4 (Language Topics)', level: 'A2' },
  ],
};

export function getComponentsForCurriculum(
  subjectCode: string,
  studyLevel: StudyLevel = 'ALL'
): PaperComponentOption[] {
  const list = PAPER_COMPONENTS[subjectCode] || [];
  if (studyLevel === 'ALL') return list;
  const filtered = list.filter((opt) => opt.level === studyLevel);
  return filtered.length > 0 ? filtered : list;
}

export function getAllowedComponentsForQuery(
  subjectCode: string,
  studyLevel: StudyLevel = 'ALL',
  includeMathMechanics = false
): string[] | null {
  const all = PAPER_COMPONENTS[subjectCode] || [];
  if (all.length === 0) return null;

  const needsLevelFilter = studyLevel !== 'ALL';
  const needsMathFilter = subjectCode === '9709' && !includeMathMechanics;
  if (!needsLevelFilter && !needsMathFilter) return null;

  return all
    .filter((opt) => {
      if (needsLevelFilter && opt.level !== studyLevel) return false;
      if (needsMathFilter && opt.strand === 'Mechanics') return false;
      return true;
    })
    .map((opt) => opt.val);
}

export interface GroupedGeneratorSection {
  section: string;
  topics: string[];
}

export function groupAndFilterGeneratorTopics(
  subjectCode: string,
  rawTopics: string[],
  opts: {
    studyLevel: StudyLevel;
    component: string;
    includeMathMechanics?: boolean;
  }
): GroupedGeneratorSection[] {
  const metaMap = GENERATOR_TOPIC_META[subjectCode] || {};
  const metaOrder = Object.keys(metaMap);
  const rankMap = new Map(metaOrder.map((t, idx) => [t.toLowerCase(), idx]));

  const filtered = rawTopics.filter((topic) => {
    const lower = topic.trim().toLowerCase();
    const spec =
      metaMap[topic] ||
      Object.entries(metaMap).find(([k]) => k.toLowerCase() === lower)?.[1];

    if (!spec) {
      return true;
    }

    // For 9709 Maths: hide Paper 4 Mechanics unless user picked Paper 4 or opted in
    if (subjectCode === '9709' && spec.strand === 'Mechanics') {
      if (opts.component !== '4' && !opts.includeMathMechanics) {
        return false;
      }
    }

    // Filter obvious wrong-component topic tags when a single paper is selected
    if (opts.component !== 'all' && spec.papers && spec.papers.length > 0) {
      if (!spec.papers.includes(opts.component)) {
        return false;
      }
    }

    // Filter by AS vs A2 curriculum setting (when component === 'all')
    if (opts.component === 'all') {
      if (opts.studyLevel === 'AS' && spec.level === 'A2') {
        return false;
      }
      if (opts.studyLevel === 'A2' && spec.level === 'AS') {
        return false;
      }
    }

    return true;
  });

  // Fallback to rawTopics (minus non-Mechanics if 9709 Pure/Stats) only if all filtered out unexpectedly
  const effectiveTopics =
    filtered.length > 0
      ? filtered
      : rawTopics.filter((t) => {
          if (subjectCode === '9709' && opts.component !== '4' && !opts.includeMathMechanics) {
            const spec = metaMap[t];
            if (spec?.strand === 'Mechanics') return false;
          }
          return true;
        });

  effectiveTopics.sort((a, b) => {
    const aUn = a.toLowerCase() === 'unclassified';
    const bUn = b.toLowerCase() === 'unclassified';
    if (aUn !== bUn) return aUn ? 1 : -1;
    const ra = rankMap.get(a.toLowerCase());
    const rb = rankMap.get(b.toLowerCase());
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.localeCompare(b);
  });

  const sections = new Map<string, string[]>();
  for (const topic of effectiveTopics) {
    const lower = topic.trim().toLowerCase();
    const spec =
      metaMap[topic] ||
      Object.entries(metaMap).find(([k]) => k.toLowerCase() === lower)?.[1];
    const sectionName =
      spec?.section || (lower === 'unclassified' ? 'Other / Unclassified' : 'General Syllabus');
    const existing = sections.get(sectionName);
    if (existing) {
      existing.push(topic);
    } else {
      sections.set(sectionName, [topic]);
    }
  }

  return Array.from(sections.entries()).map(([section, topics]) => ({ section, topics }));
}

export interface GroupedChecklistSection {
  section: string;
  isMechanics: boolean;
  items: StructuredChecklistItem[];
}

export function groupChecklistTopics(
  subjectCode: string,
  opts: {
    studyLevel: StudyLevel;
    includeMathMechanics?: boolean;
  }
): GroupedChecklistSection[] {
  const all = CHECKLIST_STRUCTURED[subjectCode] || [];
  const filtered = all.filter((item) => {
    if (subjectCode === '9709' && item.strand === 'Mechanics' && !opts.includeMathMechanics) {
      return false;
    }
    if (opts.studyLevel === 'AS' && item.level === 'A2') return false;
    if (opts.studyLevel === 'A2' && item.level === 'AS') return false;
    return true;
  });

  const sections = new Map<string, { isMechanics: boolean; items: StructuredChecklistItem[] }>();
  for (const item of filtered) {
    const cur = sections.get(item.section);
    if (cur) {
      cur.items.push(item);
    } else {
      sections.set(item.section, {
        isMechanics: item.strand === 'Mechanics',
        items: [item],
      });
    }
  }

  return Array.from(sections.entries()).map(([section, data]) => ({
    section,
    isMechanics: data.isMechanics,
    items: data.items,
  }));
}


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
