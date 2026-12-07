export interface OpenFlashcardDeck {
  id: string;
  subjectCode: string;
  title: string;
  subtitle: string;
  /** Exact Wikipedia article titles fetched live via Wikipedia REST API (CC BY-SA 4.0). Zero local definitions. */
  articleTitles: string[];
}

export const OPEN_FLASHCARD_DECKS: OpenFlashcardDeck[] = [
  // 9701 Chemistry
  {
    id: '9701_atomic_bonding',
    subjectCode: '9701',
    title: 'Atomic Structure & Bonding',
    subtitle: 'Orbitals, ionisation trends, intermolecular forces & geometry',
    articleTitles: [
      'Atomic orbital',
      'Ionization energy',
      'Electronegativity',
      'Covalent bond',
      'Ionic bonding',
      'Hydrogen bond',
      'Van der Waals force',
      'VSEPR theory',
      'Sigma bond',
      'Pi bond',
    ],
  },
  {
    id: '9701_energetics_equilibria',
    subjectCode: '9701',
    title: 'Energetics, Kinetics & Equilibria',
    subtitle: 'Enthalpy cycles, Boltzmann distribution, Le Chatelier & buffers',
    articleTitles: [
      'Enthalpy',
      "Hess's law",
      'Born–Haber cycle',
      'Lattice energy',
      'Activation energy',
      'Catalysis',
      'Chemical equilibrium',
      "Le Chatelier's principle",
      'Buffer solution',
      'Solubility equilibrium',
    ],
  },
  {
    id: '9701_organic_electrochem',
    subjectCode: '9701',
    title: 'Organic Mechanisms & Electrochemistry',
    subtitle: 'Isomerism, substitution/addition pathways & electrode potentials',
    articleTitles: [
      'Structural isomer',
      'Stereoisomerism',
      'Nucleophilic substitution',
      'Electrophilic addition',
      'Free-radical reaction',
      'Esterification',
      'Standard electrode potential',
      'Electrolysis',
      'Transition metal',
      'Coordination complex',
    ],
  },

  // 9702 Physics
  {
    id: '9702_mechanics_materials',
    subjectCode: '9702',
    title: 'Mechanics, Materials & Fields',
    subtitle: 'Kinematics, momentum, elasticity, gravity & electric fields',
    articleTitles: [
      'Projectile motion',
      'Momentum',
      'Torque',
      "Hooke's law",
      "Young's modulus",
      "Newton's law of universal gravitation",
      'Escape velocity',
      "Coulomb's law",
      'Electric potential',
      'Capacitance',
    ],
  },
  {
    id: '9702_waves_electricity',
    subjectCode: '9702',
    title: 'Waves, Superposition & Circuits',
    subtitle: 'Diffraction, standing waves, Kirchhoff laws & electromagnetism',
    articleTitles: [
      'Standing wave',
      'Diffraction grating',
      'Doppler effect',
      'Polarization (waves)',
      "Kirchhoff's circuit laws",
      'Electromotive force',
      'Potential divider',
      "Faraday's law of induction",
      "Lenz's law",
      'Alternating current',
    ],
  },
  {
    id: '9702_quantum_nuclear_astro',
    subjectCode: '9702',
    title: 'Quantum, Nuclear & Medical/Astro',
    subtitle: 'Photoelectric effect, binding energy, ultrasound & cosmology',
    articleTitles: [
      'Photoelectric effect',
      'Matter wave',
      'Binding energy',
      'Radioactive decay',
      'Half-life',
      'Medical ultrasound',
      'Positron emission tomography',
      'Hertzsprung–Russell diagram',
      "Hubble's law",
      'Cosmic microwave background',
    ],
  },

  // 9709 Mathematics
  {
    id: '9709_pure_calculus',
    subjectCode: '9709',
    title: 'Pure Algebra & Calculus',
    subtitle: 'Series, logarithms, differentiation, integration & complex numbers',
    articleTitles: [
      'Quadratic formula',
      'Binomial theorem',
      'Arithmetic progression',
      'Geometric progression',
      'Logarithm',
      'Derivative',
      'Chain rule',
      'Integration by parts',
      'Differential equation',
      'Complex number',
    ],
  },
  {
    id: '9709_stats_mechanics',
    subjectCode: '9709',
    title: 'Probability, Statistics & Mechanics',
    subtitle: 'Distributions, hypothesis testing, kinematics & vectors',
    articleTitles: [
      'Standard deviation',
      'Permutations',
      'Combination',
      'Binomial distribution',
      'Normal distribution',
      'Poisson distribution',
      'Central limit theorem',
      'Statistical hypothesis testing',
      'Equations of motion',
      'Friction',
    ],
  },

  // 9608 / 9618 Computer Science
  {
    id: '9608_cs_systems',
    subjectCode: '9608',
    title: 'Architecture, Networks & Databases',
    subtitle: 'CPU cycle, logic, OSI/TCP-IP, normalisation & security',
    articleTitles: [
      'Von Neumann architecture',
      'Instruction cycle',
      'Logic gate',
      'Karnaugh map',
      'TCP/IP',
      'Relational database',
      'Database normalization',
      'Public-key cryptography',
      'Virtual memory',
      'Compiler',
    ],
  },
  {
    id: '9618_cs_algorithms',
    subjectCode: '9618',
    title: 'Algorithms, Data Structures & AI',
    subtitle: 'Sorting, searching, trees, recursion & machine learning',
    articleTitles: [
      'Binary search',
      'Merge sort',
      'Quicksort',
      'Linked list',
      'Binary search tree',
      'Hash table',
      'Recursion (computer science)',
      'Finite-state machine',
      'Dijkstra%27s algorithm',
      'Artificial neural network',
    ],
  },
];

export const WIKIBOOKS_PREFIX_MAP: Record<string, { prefix: string; label: string }> = {
  '9701': { prefix: 'A-level_Chemistry', label: 'Wikibooks · A-level Chemistry' },
  '9702': { prefix: 'A-level_Physics', label: 'Wikibooks · A-level Physics' },
  '9709': { prefix: 'A-level_Mathematics', label: 'Wikibooks · A-level Mathematics' },
  '9608': { prefix: 'A-level_Computing', label: 'Wikibooks · A-level Computing' },
  '9618': { prefix: 'A-level_Computing', label: 'Wikibooks · A-level Computing' },
};
