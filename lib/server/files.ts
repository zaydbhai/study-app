import fs from 'node:fs';
import path from 'node:path';

export interface RawQuestionRecord {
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

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
};

export function findQuestionsFile(): string | null {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, 'data/questions.json'),
    path.resolve(cwd, 'public/questions.json'),
    path.resolve(cwd, 'questions.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

export function filterQuestions(
  data: RawQuestionRecord[],
  subjectCode: string,
  component: string,
  topic: string
): RawQuestionRecord[] {
  return data.filter((q) => {
    if (q.subject_code === undefined || String(q.subject_code) !== String(subjectCode)) {
      return false;
    }

    if (topic !== 'all') {
      const qTopic = String(q.topic ?? '').trim().toLowerCase();
      if (qTopic !== topic.trim().toLowerCase()) {
        return false;
      }
    }

    if (component !== 'all') {
      if (q.paper !== undefined && String(q.paper) === String(component)) {
        return true;
      }
      if (q.paper_no !== undefined && String(q.paper_no) === String(component)) {
        return true;
      }
      const pCode = String(q.paper_code ?? '');
      const match = /_(\d)\d$/.exec(pCode);
      if (match) {
        return match[1] === String(component);
      }
      return false;
    }

    return true;
  });
}

export function getResourceAlevelRoots(): string[] {
  const cwd = fs.realpathSync(process.cwd());
  const candidates = [
    process.env.RESOURCES_DIR?.trim()
      ? path.resolve(process.env.RESOURCES_DIR.trim(), 'Alevel')
      : '',
    process.env.RESOURCES_DIR?.trim() || '',
    path.resolve(cwd, 'resources/Alevel'),
    path.resolve(cwd, 'public/resources/Alevel'),
    path.resolve(cwd, '../resources/Alevel'),
    path.resolve(cwd, 'Alevel'),
  ].filter(Boolean);

  const unique: string[] = [];
  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) continue;
      const real = fs.realpathSync(dir);
      if (fs.statSync(real).isDirectory() && !unique.includes(real)) {
        unique.push(real);
      }
    } catch {
      // Ignore inaccessible candidate paths
    }
  }
  return unique;
}

export function resolveSafeResourceFile(
  requestedPath: string,
  allowedExtensions: readonly string[]
): { filepath: string; mimeType: string } | { error: string; status: number } {
  const sanitized = requestedPath.replace(/\0/g, '').replace(/^[/\\]+/, '');
  if (!sanitized || sanitized.includes('..')) {
    return { error: 'Invalid file path.', status: 400 };
  }

  const cwd = fs.realpathSync(process.cwd());
  const strippedAlevel = sanitized.replace(/^resources\/Alevel\//, '').replace(/^Alevel\//, '');
  const strippedResources = sanitized.replace(/^resources\//, '');

  const alevelRoots = getResourceAlevelRoots();
  const allowedRoots = [
    cwd,
    path.resolve(cwd, 'resources'),
    path.resolve(cwd, 'public'),
    path.resolve(cwd, '../resources'),
    ...alevelRoots,
  ].filter((dir) => {
    try {
      return fs.existsSync(dir);
    } catch {
      return false;
    }
  }).map((dir) => fs.realpathSync(dir));

  const candidatePaths = [
    path.resolve(cwd, sanitized),
    path.resolve(cwd, 'public', sanitized),
    path.resolve(cwd, strippedResources),
    path.resolve(cwd, '../resources', strippedResources),
    ...alevelRoots.flatMap((root) => [
      path.resolve(root, strippedAlevel),
      path.resolve(root, sanitized),
    ]),
  ];

  let resolvedFile: string | null = null;
  for (const candidate of candidatePaths) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const real = fs.realpathSync(candidate);
      const insideAllowedRoot = allowedRoots.some(
        (root) => real.startsWith(root + path.sep)
      );
      if (insideAllowedRoot && fs.statSync(real).isFile()) {
        resolvedFile = real;
        break;
      }
    } catch {
      // Continue trying remaining candidates
    }
  }

  if (!resolvedFile) {
    return { error: 'Resource file not found on server.', status: 404 };
  }

  const ext = path.extname(resolvedFile).toLowerCase();
  if (!allowedExtensions.includes(ext) || !IMAGE_MIME_TYPES[ext]) {
    return { error: 'Unsupported file type.', status: 403 };
  }

  return { filepath: resolvedFile, mimeType: IMAGE_MIME_TYPES[ext] };
}

export interface ScannedPaperItem {
  code: string;
  name: string;
  subject: string;
  year: string;
  session: string;
  paper: string;
  variant: string;
  category: string;
  fullPath: string;
  vCode: string;
  isP1: boolean;
  isChemOrPhys: boolean;
}

const SESSION_MAP: Record<string, string> = {
  m: 'Spring',
  s: 'Summer',
  w: 'Winter',
};

const DOC_TYPE_MAP: Record<string, { category: string; label: string }> = {
  qp: { category: 'Question Papers', label: 'Question Paper' },
  ms: { category: 'Mark Schemes', label: 'Mark Scheme' },
  er: { category: 'Examiner Reports', label: 'Examiner Report' },
  gt: { category: 'Grade Thresholds', label: 'Grade Thresholds' },
  in: { category: 'Other Documents', label: 'Insert' },
  ci: { category: 'Other Documents', label: 'Confidential Instructions' },
  tn: { category: 'Other Documents', label: 'Teacher Notes' },
  sf: { category: 'Other Documents', label: 'Source Files' },
};

function parsePaperItem(relFromAlevel: string, fileName: string): ScannedPaperItem {
  const relSlash = relFromAlevel.replace(/\\/g, '/').replace(/^\/+/, '');
  const fullPath = `resources/Alevel/${relSlash}`;
  const lowerPath = fullPath.toLowerCase();

  let subject = '';
  let year = '';
  let session = '';
  let sessChar = '';
  let yrShort = '';
  let paper = '';
  let variant = '';
  let category = '';
  let typeLabel = '';

  const stdMatch =
    /(9701|9702|9709|9608|9618)[_-]([smw])(\d{2})[_-]([a-z]{2})(?:[_-](\d)(\d))?/i.exec(
      fileName
    );

  if (stdMatch) {
    subject = stdMatch[1];
    sessChar = stdMatch[2].toLowerCase();
    session = SESSION_MAP[sessChar] || '';
    yrShort = stdMatch[3];
    year = `20${yrShort}`;
    const typeCode = stdMatch[4].toLowerCase();
    const mapped = DOC_TYPE_MAP[typeCode];
    if (mapped) {
      category = mapped.category;
      typeLabel = mapped.label;
    } else {
      category = 'Other Documents';
      typeLabel = typeCode.toUpperCase();
    }
    if (stdMatch[5] && stdMatch[6]) {
      paper = stdMatch[5];
      variant = stdMatch[6];
    }
  }

  if (!subject) {
    const subMatch = /\b(9701|9702|9709|9608|9618)\b/.exec(relSlash);
    if (subMatch) {
      subject = subMatch[1];
    } else if (lowerPath.includes('chem')) {
      subject = '9701';
    } else if (lowerPath.includes('phys')) {
      subject = '9702';
    } else if (lowerPath.includes('math')) {
      subject = '9709';
    } else if (lowerPath.includes('computer') || lowerPath.includes('9608')) {
      subject = '9608';
    } else {
      subject = 'other';
    }
  }

  if (!year) {
    const yrMatch = /\b(201\d|202\d)\b/.exec(relSlash);
    if (yrMatch) {
      year = yrMatch[1];
      yrShort = year.slice(2);
    }
  }

  if (!session) {
    if (/\b(spring|feb|mar|march)\b/i.test(relSlash)) {
      session = 'Spring';
      sessChar = 'm';
    } else if (/\b(summer|may|jun|june)\b/i.test(relSlash)) {
      session = 'Summer';
      sessChar = 's';
    } else if (/\b(winter|oct|nov|november)\b/i.test(relSlash)) {
      session = 'Winter';
      sessChar = 'w';
    }
  }

  if (!category) {
    if (lowerPath.includes('mark_scheme') || lowerPath.includes('mark scheme') || /[_-]ms\b/i.test(fileName)) {
      category = 'Mark Schemes';
      typeLabel = 'Mark Scheme';
    } else if (lowerPath.includes('examiner') || /[_-]er\b/i.test(fileName)) {
      category = 'Examiner Reports';
      typeLabel = 'Examiner Report';
    } else if (lowerPath.includes('threshold') || /[_-]gt\b/i.test(fileName)) {
      category = 'Grade Thresholds';
      typeLabel = 'Grade Thresholds';
    } else if (lowerPath.includes('question paper') || /[_-]qp\b/i.test(fileName)) {
      category = 'Question Papers';
      typeLabel = 'Question Paper';
    } else if (lowerPath.includes('past papers')) {
      category = 'Question Papers';
      typeLabel = 'Past Paper';
    } else {
      category = 'Other Documents';
      typeLabel = 'Document';
    }
  }

  if (!paper || !variant) {
    const pvMatch = /(?:paper\s*|[_-])(\d)(\d)(?:\D|$)/i.exec(fileName.replace(/\.pdf$/i, ''));
    if (pvMatch) {
      paper = pvMatch[1];
      variant = pvMatch[2];
    }
  }

  let name = '';
  if (paper && variant && year && session) {
    name = `Paper ${paper}${variant} - ${typeLabel} (${year} ${session})`;
  } else if (category === 'Grade Thresholds' && year && session) {
    name = `Grade Thresholds (${year} ${session})`;
  } else {
    const cleanBase = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    name = year && session ? `${cleanBase} (${year} ${session})` : cleanBase;
  }

  const vCode =
    subject !== 'other' && sessChar && yrShort && paper && variant
      ? `${subject}_${sessChar}${yrShort}_ms_${paper}${variant}`
      : fileName.replace(/\.pdf$/i, '');

  return {
    code: fileName,
    name,
    subject,
    year,
    session,
    paper,
    variant,
    category,
    fullPath,
    vCode,
    isP1: paper === '1',
    isChemOrPhys: subject === '9701' || subject === '9702',
  };
}

const PAPERS_CACHE_TTL_MS = 5 * 60 * 1000;

export function scanPastPapersIndex(forceRefresh = false): {
  papers: ScannedPaperItem[];
  sourceFound: boolean;
} {
  const roots = getResourceAlevelRoots();
  if (roots.length === 0) {
    return { papers: [], sourceFound: false };
  }

  const cacheDir = path.resolve(process.cwd(), '.data');
  const cacheFile = path.join(cacheDir, 'papers-index.json');
  const rootSig = roots.join('|');

  if (!forceRefresh && fs.existsSync(cacheFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as {
        generatedAt?: number;
        rootSig?: string;
        papers?: ScannedPaperItem[];
      };
      if (
        cached.rootSig === rootSig &&
        typeof cached.generatedAt === 'number' &&
        Date.now() - cached.generatedAt < PAPERS_CACHE_TTL_MS &&
        Array.isArray(cached.papers)
      ) {
        return { papers: cached.papers, sourceFound: true };
      }
    } catch {
      // Ignore stale/corrupt cache and rescan
    }
  }

  const seenPaths = new Set<string>();
  const collected: ScannedPaperItem[] = [];
  const MAX_DEPTH = 8;
  const MAX_ENTRIES = 25000;

  const walk = (baseRoot: string, currentDir: string, depth: number) => {
    if (depth > MAX_DEPTH || collected.length >= MAX_ENTRIES) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (collected.length >= MAX_ENTRIES) break;
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;

      const absPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        const lowerName = entry.name.toLowerCase();
        if (depth === 0 && (lowerName === 'questions' || lowerName === 'alevel notes')) {
          continue;
        }
        walk(baseRoot, absPath, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        const rel = path.relative(baseRoot, absPath).replace(/\\/g, '/');
        if (!rel || rel.startsWith('..') || seenPaths.has(rel)) continue;
        seenPaths.add(rel);
        collected.push(parsePaperItem(rel, entry.name));
      }
    }
  };

  for (const root of roots) {
    walk(root, root, 0);
  }

  const sessionOrder: Record<string, number> = { Winter: 3, Summer: 2, Spring: 1, '': 0 };
  const catOrder: Record<string, number> = {
    'Question Papers': 1,
    'Mark Schemes': 2,
    'Examiner Reports': 3,
    'Grade Thresholds': 4,
    'Other Documents': 5,
  };

  collected.sort((a, b) => {
    const yDiff = (Number(b.year) || 0) - (Number(a.year) || 0);
    if (yDiff !== 0) return yDiff;
    const sDiff = (sessionOrder[b.session] || 0) - (sessionOrder[a.session] || 0);
    if (sDiff !== 0) return sDiff;
    if (a.subject !== b.subject) return a.subject.localeCompare(b.subject);
    const cDiff = (catOrder[a.category] || 9) - (catOrder[b.category] || 9);
    if (cDiff !== 0) return cDiff;
    const pDiff = (Number(a.paper) || 99) - (Number(b.paper) || 99);
    if (pDiff !== 0) return pDiff;
    const vDiff = (Number(a.variant) || 99) - (Number(b.variant) || 99);
    if (vDiff !== 0) return vDiff;
    return a.code.localeCompare(b.code);
  });

  try {
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }
    fs.writeFileSync(
      cacheFile,
      JSON.stringify({ generatedAt: Date.now(), rootSig, papers: collected }),
      'utf8'
    );
  } catch {
    // Ignore cache write failures on read-only serverless platforms
  }

  return { papers: collected, sourceFound: true };
}

export function queryPastPapers(params: {
  subject?: string;
  year?: string;
  session?: string;
  variant?: string;
  category?: string;
  q?: string;
  refresh?: boolean;
  random?: boolean;
  limit?: number;
  offset?: number;
}) {
  const { papers: allPapers, sourceFound } = scanPastPapersIndex(Boolean(params.refresh));

  const subjects = Array.from(new Set(allPapers.map((p) => p.subject).filter(Boolean))).sort();
  const years = Array.from(new Set(allPapers.map((p) => p.year).filter(Boolean))).sort(
    (a, b) => Number(b) - Number(a)
  );
  const sessions = ['Spring', 'Summer', 'Winter'].filter((s) =>
    allPapers.some((p) => p.session === s)
  );
  const variants = Array.from(new Set(allPapers.map((p) => p.variant).filter(Boolean))).sort();
  const categories = [
    'Question Papers',
    'Mark Schemes',
    'Examiner Reports',
    'Grade Thresholds',
    'Other Documents',
  ].filter((c) => allPapers.some((p) => p.category === c));

  const qLower = (params.q || '').trim().toLowerCase();
  const matched = allPapers.filter((p) => {
    if (params.subject && params.subject !== 'all' && p.subject !== params.subject) return false;
    if (params.year && params.year !== 'all' && p.year !== params.year) return false;
    if (params.session && params.session !== 'all' && p.session !== params.session) return false;
    if (params.variant && params.variant !== 'all' && p.variant !== params.variant) return false;
    if (params.category && params.category !== 'all' && p.category !== params.category) return false;
    if (qLower && !`${p.name} ${p.code} ${p.fullPath}`.toLowerCase().includes(qLower)) {
      return false;
    }
    return true;
  });

  if (params.random) {
    const pool = matched.length > 0 ? matched : allPapers;
    const picked = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;
    return {
      sourceFound,
      totalIndexed: allPapers.length,
      totalMatched: pool.length,
      randomPaper: picked,
      papers: picked ? [picked] : [],
      facets: { subjects, years, sessions, variants, categories },
    };
  }

  const offset = Math.max(0, params.offset || 0);
  const limit = Math.min(200, Math.max(1, params.limit || 60));

  return {
    sourceFound,
    totalIndexed: allPapers.length,
    totalMatched: matched.length,
    papers: matched.slice(offset, offset + limit),
    facets: {
      subjects,
      years,
      sessions,
      variants,
      categories,
    },
  };
}
