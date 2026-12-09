import fs from 'node:fs';
import path from 'node:path';
import { isMcqSubjectPaper } from '../../src/data/subjects';
import { isPaperMatchingStudyLevel } from '../../src/data/studyData';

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

const QUESTION_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const QUESTIONS_SCAN_CACHE_TTL_MS = 5 * 60 * 1000;
const MEMORY_ROOTS_CACHE_TTL_MS = 30 * 1000;
const MEMORY_RESOURCE_FILE_TTL_MS = 60 * 1000;

let cachedQuestionsDataset: {
  filePath: string | null;
  mtimeMs: number;
  size: number;
  mcqFilePath: string | null;
  mcqMtimeMs: number;
  mcqSize: number;
  cachedAt: number;
  sourceMode: 'dataset' | 'directory_scan' | 'sample' | 'none';
  allQuestions: RawQuestionRecord[];
} | null = null;

let cachedMcqAnswersDataset: {
  filePath: string | null;
  mtimeMs: number;
  size: number;
  cachedAt: number;
  papers: Record<string, Record<string, string>>;
} | null = null;

let cachedResourceRoots: {
  cwd: string;
  roots: string[];
  allowedRoots: string[];
  expiresAt: number;
} | null = null;

const resolvedResourceCache = new Map<
  string,
  { filepath: string; mimeType: string; ext: string; expiresAt: number }
>();

export function isSampleOnlyQuestionsDataset(records: unknown[]): boolean {
  if (records.length === 0 || records.length > 20) return false;
  return records.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const id = String((item as { id?: unknown }).id ?? '');
    return id.startsWith('sample_');
  });
}

function listCandidateQuestionJsonFiles(): string[] {
  const cwd = process.cwd();
  const configured = process.env.QUESTIONS_JSON_PATH?.trim();
  const candidates = [
    configured ? path.resolve(cwd, configured) : '',
    path.resolve(cwd, '../questions.json'),
    path.resolve(cwd, '../data/questions.json'),
    path.resolve(cwd, 'resources/questions.json'),
    path.resolve(cwd, 'resources/Alevel/questions.json'),
    path.resolve(cwd, 'data/questions.json'),
    path.resolve(cwd, 'public/questions.json'),
    path.resolve(cwd, 'questions.json'),
  ].filter(Boolean);

  for (const alevelRoot of getResourceAlevelRoots()) {
    candidates.push(path.join(alevelRoot, 'questions.json'));
    candidates.push(path.join(path.dirname(alevelRoot), 'questions.json'));
    candidates.push(path.join(path.dirname(path.dirname(alevelRoot)), 'questions.json'));
    candidates.push(path.join(path.dirname(path.dirname(alevelRoot)), 'data/questions.json'));
  }

  return Array.from(new Set(candidates));
}

export function findQuestionsFile(): string | null {
  let sampleFallback: string | null = null;
  for (const candidate of listCandidateQuestionJsonFiles()) {
    try {
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!Array.isArray(parsed)) continue;
      if (!isSampleOnlyQuestionsDataset(parsed)) {
        return candidate;
      }
      if (!sampleFallback) {
        sampleFallback = candidate;
      }
    } catch {
      // Ignore unreadable/invalid candidate
    }
  }
  return sampleFallback;
}

const VALID_MCQ_OPTIONS = new Set(['A', 'B', 'C', 'D']);

function isValidMcqOption(val: unknown): boolean {
  return typeof val === 'string' && VALID_MCQ_OPTIONS.has(val.trim().toUpperCase());
}

export function normalizeMcqPaperKey(rawKey: string): string {
  const stem = rawKey
    .trim()
    .replace(/\.(pdf|png|jpe?g|webp)$/i, '')
    .replace(/^(?:q|ms|m)_/i, '');
  const stdMatch = /^(\d{4})_([smwy]\d{2})(?:_(?:qp|ms))?_(\d{1,2})/i.exec(stem);
  if (stdMatch) {
    return `${stdMatch[1]}_${stdMatch[2].toLowerCase()}_${stdMatch[3]}`;
  }
  return stem.toLowerCase();
}

function listCandidateMcqAnswersJsonFiles(): string[] {
  const cwd = process.cwd();
  const configured = process.env.MCQ_ANSWERS_JSON_PATH?.trim();
  const candidates = [
    configured ? path.resolve(cwd, configured) : '',
    path.resolve(cwd, '../mcq_answers.json'),
    path.resolve(cwd, '../data/mcq_answers.json'),
    path.resolve(cwd, 'resources/mcq_answers.json'),
    path.resolve(cwd, 'resources/Alevel/mcq_answers.json'),
    path.resolve(cwd, 'data/mcq_answers.json'),
    path.resolve(cwd, 'public/mcq_answers.json'),
    path.resolve(cwd, 'mcq_answers.json'),
  ].filter(Boolean);

  for (const alevelRoot of getResourceAlevelRoots()) {
    candidates.push(path.join(alevelRoot, 'mcq_answers.json'));
    candidates.push(path.join(path.dirname(alevelRoot), 'mcq_answers.json'));
    candidates.push(path.join(path.dirname(path.dirname(alevelRoot)), 'mcq_answers.json'));
    candidates.push(path.join(path.dirname(path.dirname(alevelRoot)), 'data/mcq_answers.json'));
  }

  return Array.from(new Set(candidates));
}

function parseMcqPaperMapEntry(rawEntry: unknown): Record<string, string> {
  const clean: Record<string, string> = {};
  if (Array.isArray(rawEntry)) {
    rawEntry.forEach((opt, idx) => {
      const ans = String(opt ?? '').trim().toUpperCase();
      if (VALID_MCQ_OPTIONS.has(ans)) {
        clean[String(idx + 1)] = ans;
      }
    });
    return clean;
  }
  if (rawEntry && typeof rawEntry === 'object') {
    for (const [k, v] of Object.entries(rawEntry as Record<string, unknown>)) {
      const qNumMatch = /^(\d{1,2})$/.exec(String(k).trim());
      const ans = String(v ?? '').trim().toUpperCase();
      if (qNumMatch && VALID_MCQ_OPTIONS.has(ans)) {
        clean[String(Number(qNumMatch[1]))] = ans;
      }
    }
  }
  return clean;
}

export function loadMcqAnswersDataset(refresh = false): {
  papers: Record<string, Record<string, string>>;
  filePath: string | null;
  mtimeMs: number;
  size: number;
} {
  if (!refresh && cachedMcqAnswersDataset) {
    if (cachedMcqAnswersDataset.filePath) {
      try {
        const stat = fs.statSync(cachedMcqAnswersDataset.filePath);
        if (
          stat.isFile() &&
          stat.mtimeMs === cachedMcqAnswersDataset.mtimeMs &&
          stat.size === cachedMcqAnswersDataset.size
        ) {
          return cachedMcqAnswersDataset;
        }
      } catch {
        cachedMcqAnswersDataset = null;
      }
    } else if (Date.now() - cachedMcqAnswersDataset.cachedAt < MEMORY_ROOTS_CACHE_TTL_MS) {
      return cachedMcqAnswersDataset;
    }
  }

  let papers: Record<string, Record<string, string>> = {};
  let loadedPath: string | null = null;
  let loadedStat: { mtimeMs: number; size: number } | null = null;

  for (const candidate of listCandidateMcqAnswersJsonFiles()) {
    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;

      const rootObj = parsed as Record<string, unknown>;
      const rawPapers =
        rootObj.papers && typeof rootObj.papers === 'object' && !Array.isArray(rootObj.papers)
          ? (rootObj.papers as Record<string, unknown>)
          : rootObj;

      const nextPapers: Record<string, Record<string, string>> = {};
      for (const [rawCode, entry] of Object.entries(rawPapers)) {
        if (rawCode === 'version' || rawCode === 'updatedAt' || rawCode === 'paperCount' || rawCode === 'answerCount') {
          continue;
        }
        const normCode = normalizeMcqPaperKey(rawCode);
        const cleanMap = parseMcqPaperMapEntry(entry);
        if (normCode && Object.keys(cleanMap).length > 0) {
          nextPapers[normCode] = cleanMap;
        }
      }

      papers = nextPapers;
      loadedPath = candidate;
      loadedStat = { mtimeMs: stat.mtimeMs, size: stat.size };
      break;
    } catch {
      // Ignore unreadable candidate
    }
  }

  cachedMcqAnswersDataset = {
    filePath: loadedPath,
    mtimeMs: loadedStat ? loadedStat.mtimeMs : 0,
    size: loadedStat ? loadedStat.size : 0,
    cachedAt: Date.now(),
    papers,
  };
  return cachedMcqAnswersDataset;
}

function hydrateQuestionWithMcqAnswers(
  q: RawQuestionRecord,
  mcqPapers: Record<string, Record<string, string>>
): RawQuestionRecord {
  if (isValidMcqOption(q.answer)) {
    return q;
  }
  const pCode = q.paper_code ? normalizeMcqPaperKey(String(q.paper_code)) : '';
  const idMatch = /^(.+?)_(\d{1,2})$/.exec(String(q.id ?? '').trim());
  const lookupCode = pCode || (idMatch ? normalizeMcqPaperKey(idMatch[1]) : '');
  const qNoRaw =
    (q as { question_no?: unknown }).question_no !== undefined
      ? String((q as { question_no?: unknown }).question_no).trim()
      : idMatch
        ? idMatch[2]
        : '';
  const qNoNum = /^\d+$/.test(qNoRaw) ? String(Number(qNoRaw)) : '';
  if (!lookupCode || !qNoNum) {
    return q;
  }
  const ans = mcqPapers[lookupCode]?.[qNoNum];
  if (!ans) {
    return q;
  }
  return {
    ...q,
    answer: ans,
    answer_status: q.answer_status || 'verified',
  };
}

function extractQuestionPaperNumber(q: RawQuestionRecord): string {
  if (q.paper !== undefined && String(q.paper).trim()) {
    return String(q.paper).trim();
  }
  if (q.paper_no !== undefined && String(q.paper_no).trim()) {
    return String(q.paper_no).trim();
  }
  const pCode = String(q.paper_code ?? '');
  const match = /_(\d)\d?$/.exec(pCode);
  return match ? match[1] : '';
}

export function filterQuestions(
  data: RawQuestionRecord[],
  subjectCode: string,
  component: string,
  topicOrTopics: string | string[],
  components?: string[]
): RawQuestionRecord[] {
  const normalizedTopics = (
    Array.isArray(topicOrTopics)
      ? topicOrTopics
      : topicOrTopics && topicOrTopics !== 'all'
        ? [topicOrTopics]
        : []
  )
    .map((t) => String(t).trim().toLowerCase())
    .filter((t) => t && t !== 'all');
  const topicSet = normalizedTopics.length > 0 ? new Set(normalizedTopics) : null;
  const allowedCompSet =
    component === 'all' && components && components.length > 0
      ? new Set(components.map((c) => String(c).trim()))
      : null;

  return data.filter((q) => {
    if (q.subject_code === undefined || String(q.subject_code) !== String(subjectCode)) {
      return false;
    }

    if (topicSet) {
      const qTopic = String(q.topic ?? '').trim().toLowerCase();
      if (!topicSet.has(qTopic)) {
        return false;
      }
    }

    if (component !== 'all') {
      return extractQuestionPaperNumber(q) === String(component);
    }

    if (allowedCompSet) {
      const paperNum = extractQuestionPaperNumber(q);
      if (paperNum && !allowedCompSet.has(paperNum)) {
        return false;
      }
    }

    return true;
  });
}

export interface ParsedAssetMeta {
  subject: string;
  sessChar: string;
  yrShort: string;
  paper: string;
  variant: string;
  qnum: string;
  paperCode: string;
  canonicalKey: string;
  normalizedStem: string;
  baseQuestionKey: string;
}

export function parseQuestionAssetMeta(fileName: string, relPath: string): ParsedAssetMeta {
  const stem = fileName.replace(/\.[a-z0-9]+$/i, '');
  const subMatch = /(9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)/.exec(
    `${stem} ${relPath}`
  );
  const subject = subMatch ? subMatch[1] : '';

  const sessMatch = /(?:^|[_-])([smwy])(\d{2})(?:[_-]|$)/i.exec(stem);
  const sessChar = sessMatch ? sessMatch[1].toLowerCase() : '';
  const yrShort = sessMatch ? sessMatch[2] : '';

  const normalizedStem = stem
    .toLowerCase()
    .replace(/^(?:q|ms|m|a)[_-]/, '')
    .replace(/[_-](?:qp|ms)[_-]/g, '_')
    .replace(/[_-](?:qp|ms)$/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const tokens = normalizedStem.split('_').filter(Boolean);
  let paper = '';
  let variant = '';
  let qnum = '';

  const syy = sessChar && yrShort ? `${sessChar}${yrShort}` : '';
  const syyIdx = syy ? tokens.indexOf(syy) : -1;
  if (syyIdx >= 0) {
    const after = tokens.slice(syyIdx + 1).filter((t) => t !== 'qp' && t !== 'ms');
    if (after.length >= 1) {
      if (/^\d{2}$/.test(after[0])) {
        paper = after[0][0];
        variant = after[0][1];
        if (after.length >= 2) {
          qnum = after.slice(1).join('_').replace(/^q(?=\d)/i, '');
        }
      } else if (/^\d$/.test(after[0])) {
        paper = after[0];
        if (after.length >= 2) {
          qnum = after.slice(1).join('_').replace(/^q(?=\d)/i, '');
        }
      }
    }
  }

  if (!paper && tokens.length >= 2) {
    const pvIdx = tokens.findIndex((t, i) => i > 0 && /^[1-6][1-9]$/.test(t));
    if (pvIdx >= 0) {
      paper = tokens[pvIdx][0];
      variant = tokens[pvIdx][1];
      if (!qnum && tokens[pvIdx + 1]) {
        qnum = tokens
          .slice(pvIdx + 1)
          .join('_')
          .replace(/^q(?=\d)/i, '');
      }
    }
  }

  const pv = `${paper}${variant}`;
  const paperCode = subject && syy && pv ? `${subject}_${syy}_${pv}` : subject && syy ? `${subject}_${syy}` : stem;
  const canonicalKey = subject && syy && pv && qnum ? `${subject}_${syy}_${pv}_${qnum}` : '';
  const qnumBase = qnum.replace(/[a-z]+$/i, '');
  const baseQuestionKey =
    subject && syy && pv && qnumBase && qnumBase !== qnum
      ? `${subject}_${syy}_${pv}_${qnumBase}`
      : '';

  return {
    subject,
    sessChar,
    yrShort,
    paper,
    variant,
    qnum,
    paperCode,
    canonicalKey,
    normalizedStem,
    baseQuestionKey,
  };
}

function inferTopicFromSubfolder(relPath: string): string {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length <= 1) return 'Unclassified';
  for (let i = parts.length - 2; i >= 0; i--) {
    const folder = parts[i].trim();
    if (!folder) continue;
    if (
      /^(questions|mark_schemes|mark schemes|question_papers|question papers|examiner reports|grade thresholds|inserts|confidential instructions|alevel|resources|summer|winter|spring|specimen|may|june|oct|nov|feb|mar|9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)$/i.test(
        folder
      ) ||
      /^\d{4}[_-][a-z ]+$/i.test(folder)
    ) {
      continue;
    }
    if (/^(19\d{2}|20\d{2}|paper\s*\d+|p\d+)$/i.test(folder)) {
      continue;
    }
    return folder.replace(/[_-]+/g, ' ');
  }
  return 'Unclassified';
}

export function walkImageFiles(dirPath: string, maxDepth = 8, maxFiles = 200000): Array<{ abs: string; rel: string; name: string }> {
  const results: Array<{ abs: string; rel: string; name: string }> = [];
  const walk = (curr: string, depth: number) => {
    if (depth > maxDepth || results.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(curr, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const abs = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        walk(abs, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (QUESTION_IMAGE_EXTS.has(ext)) {
          const rel = path.relative(dirPath, abs).replace(/\\/g, '/');
          results.push({ abs, rel, name: entry.name });
        }
      }
    }
  };
  walk(dirPath, 0);
  return results;
}

export function scanQuestionsFromResources(forceRefresh = false): {
  questions: RawQuestionRecord[];
  scanned: boolean;
} {
  const roots = getResourceAlevelRoots();
  if (roots.length === 0) {
    return { questions: [], scanned: false };
  }

  const cacheDir = path.resolve(process.cwd(), '.data');
  const cacheFile = path.join(cacheDir, 'questions-scan-index.json');
  const rootSig = roots.join('|');

  if (!forceRefresh && fs.existsSync(cacheFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as {
        generatedAt?: number;
        rootSig?: string;
        questions?: RawQuestionRecord[];
      };
      if (
        cached.rootSig === rootSig &&
        typeof cached.generatedAt === 'number' &&
        Date.now() - cached.generatedAt < QUESTIONS_SCAN_CACHE_TTL_MS &&
        Array.isArray(cached.questions)
      ) {
        return { questions: cached.questions, scanned: cached.questions.length > 0 };
      }
    } catch {
      // Ignore corrupt cache and rescan
    }
  }

  const msByKey = new Map<string, string>();
  const msByBaseName = new Map<string, string>();

  const questionDirs: Array<{ dir: string; subdirName: string }> = [];
  const msDirs: Array<{ dir: string; subdirName: string }> = [];

  for (const alevelRoot of roots) {
    try {
      const topEntries = fs.readdirSync(alevelRoot, { withFileTypes: true });
      for (const entry of topEntries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const lower = entry.name.toLowerCase();
        const absSub = path.join(alevelRoot, entry.name);
        if (lower === 'questions') {
          questionDirs.push({ dir: absSub, subdirName: entry.name });
        } else if (lower === 'mark_schemes' || lower === 'mark schemes') {
          msDirs.push({ dir: absSub, subdirName: entry.name });
        }
      }
    } catch {
      // Ignore unreadable root
    }
  }

  for (const { dir, subdirName } of msDirs) {
    for (const file of walkImageFiles(dir)) {
      const resourcePath = `resources/Alevel/${subdirName}/${file.rel}`;
      const meta = parseQuestionAssetMeta(file.name, file.rel);
      if (meta.canonicalKey && !msByKey.has(meta.canonicalKey)) {
        msByKey.set(meta.canonicalKey, resourcePath);
      }
      if (meta.normalizedStem && !msByKey.has(meta.normalizedStem)) {
        msByKey.set(meta.normalizedStem, resourcePath);
      }
      msByBaseName.set(file.name.toLowerCase(), resourcePath);
    }
  }

  const seenIds = new Set<string>();
  const collected: Array<RawQuestionRecord & { _sortYear: number; _sortQ: number }> = [];

  for (const { dir, subdirName } of questionDirs) {
    for (const file of walkImageFiles(dir)) {
      const meta = parseQuestionAssetMeta(file.name, file.rel);
      if (!meta.subject) continue;

      const resourcePath = `resources/Alevel/${subdirName}/${file.rel}`;
      const lowerName = file.name.toLowerCase();
      const swappedMsName = lowerName.replace(/^q_/, 'ms_');
      const swappedMName = lowerName.replace(/^q_/, 'm_');

      const msPath =
        (meta.canonicalKey && msByKey.get(meta.canonicalKey)) ||
        (meta.normalizedStem && msByKey.get(meta.normalizedStem)) ||
        (meta.baseQuestionKey && msByKey.get(meta.baseQuestionKey)) ||
        msByBaseName.get(swappedMsName) ||
        msByBaseName.get(swappedMName) ||
        msByBaseName.get(lowerName) ||
        '';

      const id = meta.canonicalKey || meta.normalizedStem || file.name;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const qNumericMatch = /^\d+/.exec(meta.qnum);
      collected.push({
        id,
        subject_code: meta.subject,
        ...(meta.paper ? { paper: meta.paper, paper_no: meta.paper } : {}),
        paper_code: meta.paperCode,
        topic: inferTopicFromSubfolder(file.rel),
        q_image_path: resourcePath,
        ...(msPath ? { ms_image_path: msPath } : {}),
        _sortYear: meta.yrShort ? Number(`20${meta.yrShort}`) : 0,
        _sortQ: qNumericMatch ? Number(qNumericMatch[0]) : 999,
      });
    }
  }

  collected.sort((a, b) => {
    if (b._sortYear !== a._sortYear) return b._sortYear - a._sortYear;
    const pDiff = String(a.paper_code || '').localeCompare(String(b.paper_code || ''));
    if (pDiff !== 0) return pDiff;
    return a._sortQ - b._sortQ;
  });

  const cleanQuestions: RawQuestionRecord[] = collected.map(({ _sortYear: _y, _sortQ: _q, ...rest }) => rest);

  if (cleanQuestions.length > 0) {
    try {
      if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
      }
      fs.writeFileSync(
        cacheFile,
        JSON.stringify({ generatedAt: Date.now(), rootSig, questions: cleanQuestions }),
        'utf8'
      );
    } catch {
      // Ignore cache write errors on read-only paths
    }
  }

  return { questions: cleanQuestions, scanned: cleanQuestions.length > 0 };
}

export function loadAllQuestionsDataset(refresh = false): {
  allQuestions: RawQuestionRecord[];
  sourceMode: 'dataset' | 'directory_scan' | 'sample' | 'none';
} {
  const mcqDataset = loadMcqAnswersDataset(Boolean(refresh));

  if (!refresh && cachedQuestionsDataset) {
    const sameMcqFile =
      cachedQuestionsDataset.mcqFilePath === mcqDataset.filePath &&
      cachedQuestionsDataset.mcqMtimeMs === mcqDataset.mtimeMs &&
      cachedQuestionsDataset.mcqSize === mcqDataset.size;

    if (sameMcqFile) {
      if (cachedQuestionsDataset.filePath) {
        try {
          const stat = fs.statSync(cachedQuestionsDataset.filePath);
          if (
            stat.isFile() &&
            stat.mtimeMs === cachedQuestionsDataset.mtimeMs &&
            stat.size === cachedQuestionsDataset.size
          ) {
            return {
              allQuestions: cachedQuestionsDataset.allQuestions,
              sourceMode: cachedQuestionsDataset.sourceMode,
            };
          }
        } catch {
          cachedQuestionsDataset = null;
        }
      } else if (Date.now() - cachedQuestionsDataset.cachedAt < MEMORY_ROOTS_CACHE_TTL_MS) {
        return {
          allQuestions: cachedQuestionsDataset.allQuestions,
          sourceMode: cachedQuestionsDataset.sourceMode,
        };
      }
    }
  }

  let allQuestions: RawQuestionRecord[] = [];
  let sourceMode: 'dataset' | 'directory_scan' | 'sample' | 'none' = 'none';
  let loadedFilePath: string | null = null;
  let loadedStat: { mtimeMs: number; size: number } | null = null;
  let sampleFallback: {
    questions: RawQuestionRecord[];
    filePath: string;
    mtimeMs: number;
    size: number;
  } | null = null;

  for (const candidate of listCandidateQuestionJsonFiles()) {
    try {
      const stat = fs.statSync(candidate);
      if (!stat.isFile()) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!Array.isArray(parsed)) continue;
      if (isSampleOnlyQuestionsDataset(parsed)) {
        if (!sampleFallback) {
          sampleFallback = {
            questions: parsed as RawQuestionRecord[],
            filePath: candidate,
            mtimeMs: stat.mtimeMs,
            size: stat.size,
          };
        }
        continue;
      }
      allQuestions = parsed as RawQuestionRecord[];
      sourceMode = 'dataset';
      loadedFilePath = candidate;
      loadedStat = { mtimeMs: stat.mtimeMs, size: stat.size };
      break;
    } catch {
      // Ignore unreadable candidate
    }
  }

  if (sourceMode === 'none') {
    const scanRes = scanQuestionsFromResources(Boolean(refresh));
    if (scanRes.scanned) {
      allQuestions = scanRes.questions;
      sourceMode = 'directory_scan';
    } else if (sampleFallback) {
      allQuestions = sampleFallback.questions;
      sourceMode = 'sample';
      loadedFilePath = sampleFallback.filePath;
      loadedStat = { mtimeMs: sampleFallback.mtimeMs, size: sampleFallback.size };
    }
  }

  if (Object.keys(mcqDataset.papers).length > 0 && allQuestions.length > 0) {
    allQuestions = allQuestions.map((q) => hydrateQuestionWithMcqAnswers(q, mcqDataset.papers));
  }

  cachedQuestionsDataset = {
    filePath: loadedFilePath,
    mtimeMs: loadedStat ? loadedStat.mtimeMs : 0,
    size: loadedStat ? loadedStat.size : 0,
    mcqFilePath: mcqDataset.filePath,
    mcqMtimeMs: mcqDataset.mtimeMs,
    mcqSize: mcqDataset.size,
    cachedAt: Date.now(),
    sourceMode,
    allQuestions,
  };

  return { allQuestions, sourceMode };
}

export function getMcqPaperAnswers(paperKey: string, refresh = false): {
  found: boolean;
  paperKey: string;
  paperCode: string;
  source: 'mcq_answers_json' | 'questions_dataset' | 'none';
  answersMap: Record<string, string>;
  answers: string[];
} {
  const paperCode = normalizeMcqPaperKey(paperKey);
  const { papers } = loadMcqAnswersDataset(refresh);
  let answersMap: Record<string, string> = papers[paperCode] ? { ...papers[paperCode] } : {};
  let source: 'mcq_answers_json' | 'questions_dataset' | 'none' =
    Object.keys(answersMap).length > 0 ? 'mcq_answers_json' : 'none';

  if (source === 'none' && paperCode) {
    const { allQuestions } = loadAllQuestionsDataset(refresh);
    const derived: Record<string, string> = {};
    for (const q of allQuestions) {
      const qPaper = q.paper_code ? normalizeMcqPaperKey(String(q.paper_code)) : '';
      if (qPaper !== paperCode) continue;
      if (!isValidMcqOption(q.answer)) continue;
      const idMatch = /_(\d{1,2})$/.exec(String(q.id ?? '').trim());
      const qNo =
        (q as { question_no?: unknown }).question_no !== undefined
          ? Number((q as { question_no?: unknown }).question_no)
          : idMatch
            ? Number(idMatch[1])
            : NaN;
      if (Number.isFinite(qNo) && qNo >= 1 && qNo <= 45) {
        derived[String(qNo)] = String(q.answer).trim().toUpperCase();
      }
    }
    if (Object.keys(derived).length > 0) {
      answersMap = derived;
      source = 'questions_dataset';
    }
  }

  const nums = Object.keys(answersMap)
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n >= 1);
  if (nums.length === 0) {
    return {
      found: false,
      paperKey,
      paperCode,
      source: 'none',
      answersMap: {},
      answers: [],
    };
  }

  const maxQ = Math.max(...nums);
  const expectedMin = /^(9708|9706)_/.test(paperCode) ? 30 : maxQ > 30 ? 40 : maxQ;
  const totalLen = Math.max(maxQ, expectedMin);
  const answers = Array.from({ length: totalLen }, (_, idx) => answersMap[String(idx + 1)] || '');

  return {
    found: true,
    paperKey,
    paperCode,
    source,
    answersMap,
    answers,
  };
}

function shuffleArrayInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function queryQuestionsDataset(params: {
  subjectCode: string;
  component: string;
  components?: string[];
  topic: string;
  topics?: string[];
  refresh?: boolean;
  summaryOnly?: boolean;
  includeIdMap?: boolean;
  limit?: number;
  selectionMode?: 'unseen' | 'random';
  completedIds?: string[];
}) {
  const { allQuestions, sourceMode } = loadAllQuestionsDataset(Boolean(params.refresh));

  if (sourceMode === 'none') {
    return {
      questions: [] as RawQuestionRecord[],
      datasetAvailable: false,
      sourceMode,
      availableSubjects: [] as string[],
      availableTopics: [] as string[],
      topicCounts: {} as Record<string, number>,
      topicMsCounts: {} as Record<string, number>,
      totalForSubject: 0,
      totalMatched: 0,
      withMarkSchemeCount: 0,
      ...(params.includeIdMap ? { idTopics: {} as Record<string, string> } : {}),
      message: 'No questions.json or question PNGs found in resources/Alevel/questions.',
    };
  }

  const availableSubjects = Array.from(
    new Set(allQuestions.map((q) => String(q.subject_code ?? '')).filter(Boolean))
  ).sort();

  const subjectQuestions = filterQuestions(allQuestions, params.subjectCode, 'all', 'all');
  const componentQuestions = filterQuestions(
    allQuestions,
    params.subjectCode,
    params.component,
    'all',
    params.components
  );
  const topicCounts: Record<string, number> = {};
  const topicMsCounts: Record<string, number> = {};
  for (const q of componentQuestions) {
    const t = String(q.topic ?? '').trim();
    if (t) {
      topicCounts[t] = (topicCounts[t] || 0) + 1;
      if (q.ms_image_path || isValidMcqOption(q.answer)) {
        topicMsCounts[t] = (topicMsCounts[t] || 0) + 1;
      }
    }
  }

  const availableTopics = Object.keys(topicCounts).sort((a, b) => {
    if (a.toLowerCase() === 'unclassified') return 1;
    if (b.toLowerCase() === 'unclassified') return -1;
    return a.localeCompare(b);
  });

  const topicFilter =
    params.topics && params.topics.length > 0 ? params.topics : params.topic;
  const filtered = filterQuestions(
    allQuestions,
    params.subjectCode,
    params.component,
    topicFilter,
    params.components
  );
  const withMarkSchemeCount = filtered.filter((q) =>
    Boolean(q.ms_image_path || isValidMcqOption(q.answer))
  ).length;

  let idTopics: Record<string, string> | undefined;
  if (params.includeIdMap) {
    idTopics = {};
    for (const q of subjectQuestions) {
      const t = String(q.topic ?? '').trim();
      if (q.id && t) {
        idTopics[String(q.id)] = t;
      }
    }
  }

  let outputQuestions: RawQuestionRecord[] = [];
  if (!params.summaryOnly) {
    const limit =
      typeof params.limit === 'number' && Number.isFinite(params.limit) && params.limit > 0
        ? Math.min(200, Math.floor(params.limit))
        : 0;
    if (limit > 0 && filtered.length > limit) {
      if (params.selectionMode === 'unseen' && params.completedIds && params.completedIds.length > 0) {
        const doneSet = new Set(params.completedIds.map(String));
        const unseen = shuffleArrayInPlace(filtered.filter((q) => !doneSet.has(String(q.id))));
        if (unseen.length >= limit) {
          outputQuestions = unseen.slice(0, limit);
        } else {
          const seen = shuffleArrayInPlace(filtered.filter((q) => doneSet.has(String(q.id))));
          outputQuestions = unseen.concat(seen).slice(0, limit);
        }
      } else {
        outputQuestions = shuffleArrayInPlace([...filtered]).slice(0, limit);
      }
    } else {
      outputQuestions = filtered;
    }
  }

  return {
    questions: outputQuestions,
    datasetAvailable: true,
    sourceMode,
    availableSubjects,
    availableTopics,
    topicCounts,
    topicMsCounts,
    totalForSubject: subjectQuestions.length,
    totalMatched: filtered.length,
    withMarkSchemeCount,
    ...(idTopics ? { idTopics } : {}),
  };
}

function getCachedResourceRoots(): {
  cwd: string;
  roots: string[];
  allowedRoots: string[];
} {
  const now = Date.now();
  if (cachedResourceRoots && cachedResourceRoots.expiresAt > now) {
    return cachedResourceRoots;
  }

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

  const allowedRoots = [
    cwd,
    path.resolve(cwd, 'resources'),
    path.resolve(cwd, 'public'),
    path.resolve(cwd, '../resources'),
    ...unique,
  ]
    .filter((dir) => {
      try {
        return fs.existsSync(dir);
      } catch {
        return false;
      }
    })
    .map((dir) => fs.realpathSync(dir));

  cachedResourceRoots = {
    cwd,
    roots: unique,
    allowedRoots: Array.from(new Set(allowedRoots)),
    expiresAt: now + MEMORY_ROOTS_CACHE_TTL_MS,
  };
  return cachedResourceRoots;
}

export function getResourceAlevelRoots(): string[] {
  return getCachedResourceRoots().roots;
}

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
};

export function resolveSafeResourceFile(
  requestedPath: string,
  allowedExtensions: readonly string[]
): { filepath: string; mimeType: string } | { error: string; status: number } {
  const sanitized = requestedPath
    .replace(/\0/g, '')
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '');
  if (!sanitized || sanitized.includes('..')) {
    return { error: 'Invalid file path.', status: 400 };
  }

  const now = Date.now();
  const cached = resolvedResourceCache.get(sanitized);
  if (cached && cached.expiresAt > now) {
    if (!allowedExtensions.includes(cached.ext)) {
      return { error: 'Unsupported file type.', status: 403 };
    }
    return { filepath: cached.filepath, mimeType: cached.mimeType };
  }

  const { cwd, roots: alevelRoots, allowedRoots } = getCachedResourceRoots();
  const strippedAlevel = sanitized.replace(/^resources\/Alevel\//, '').replace(/^Alevel\//, '');
  const strippedResources = sanitized.replace(/^resources\//, '');

  const candidatePaths = [
    path.resolve(cwd, sanitized),
    path.resolve(cwd, 'public', sanitized),
    path.resolve(cwd, strippedResources),
    path.resolve(cwd, '../resources', strippedResources),
    ...alevelRoots.flatMap((root) => [
      path.resolve(root, strippedAlevel),
      path.resolve(root, sanitized),
      ...(!sanitized.includes('/')
        ? [
            path.resolve(root, 'questions', sanitized),
            path.resolve(root, 'mark_schemes', sanitized),
          ]
        : []),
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
  const mimeType = IMAGE_MIME_TYPES[ext];
  if (!allowedExtensions.includes(ext) || !mimeType) {
    return { error: 'Unsupported file type.', status: 403 };
  }

  if (resolvedResourceCache.size >= 4000) {
    resolvedResourceCache.clear();
  }
  resolvedResourceCache.set(sanitized, {
    filepath: resolvedFile,
    mimeType,
    ext,
    expiresAt: now + MEMORY_RESOURCE_FILE_TTL_MS,
  });

  return { filepath: resolvedFile, mimeType };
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
  isMcq: boolean;
}

const SESSION_MAP: Record<string, string> = {
  m: 'Spring',
  s: 'Summer',
  w: 'Winter',
  y: 'Specimen',
};

const DOC_TYPE_MAP: Record<string, { category: string; label: string }> = {
  qp: { category: 'Question Papers', label: 'Question Paper' },
  ms: { category: 'Mark Schemes', label: 'Mark Scheme' },
  er: { category: 'Examiner Reports', label: 'Examiner Report' },
  gt: { category: 'Grade Thresholds', label: 'Grade Thresholds' },
  in: { category: 'Inserts', label: 'Insert' },
  ci: { category: 'Confidential Instructions', label: 'Confidential Instructions' },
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
    /(9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)[_-]([smwy])(\d{2})[_-]([a-z]{2})(?:[_-](\d)(\d)?)?/i.exec(
      fileName
    );

  if (stdMatch) {
    subject = stdMatch[1];
    sessChar = stdMatch[2].toLowerCase();
    session = SESSION_MAP[sessChar] || '';
    yrShort = stdMatch[3];
    const yyNum = Number(yrShort);
    year = yyNum >= 90 ? `19${yrShort}` : `20${yrShort}`;
    const typeCode = stdMatch[4].toLowerCase();
    const mapped = DOC_TYPE_MAP[typeCode];
    if (mapped) {
      category = mapped.category;
      typeLabel = mapped.label;
    } else {
      category = 'Other Documents';
      typeLabel = typeCode.toUpperCase();
    }
    if (stdMatch[5]) {
      paper = stdMatch[5];
      variant = stdMatch[6] || '';
    }
  }

  if (!subject) {
    const subMatch =
      /(?:^|\D)(9701|9702|9709|9608|9618|9700|9708|9609|9706|9231)(?!\d)/.exec(
        relSlash
      );
    if (subMatch) {
      subject = subMatch[1];
    } else if (lowerPath.includes('further math')) {
      subject = '9231';
    } else if (lowerPath.includes('chem')) {
      subject = '9701';
    } else if (lowerPath.includes('phys')) {
      subject = '9702';
    } else if (lowerPath.includes('bio')) {
      subject = '9700';
    } else if (lowerPath.includes('math')) {
      subject = '9709';
    } else if (lowerPath.includes('econ')) {
      subject = '9708';
    } else if (lowerPath.includes('busi')) {
      subject = '9609';
    } else if (lowerPath.includes('account')) {
      subject = '9706';
    } else if (lowerPath.includes('9618')) {
      subject = '9618';
    } else if (lowerPath.includes('computer') || lowerPath.includes('9608')) {
      subject = '9608';
    } else {
      subject = 'other';
    }
  }

  if (!year) {
    const yrMatch = /\b(200\d|201\d|202\d)\b/.exec(relSlash);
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
    } else if (/\bspecimen\b/i.test(relSlash)) {
      session = 'Specimen';
      sessChar = 'y';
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
    } else if (lowerPath.includes('confidential') || /[_-]ci\b/i.test(fileName)) {
      category = 'Confidential Instructions';
      typeLabel = 'Confidential Instructions';
    } else if (lowerPath.includes('insert') || /[_-]in\b/i.test(fileName)) {
      category = 'Inserts';
      typeLabel = 'Insert';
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

  if (!paper) {
    const pvMatch = /(?:paper\s*|[_-])(\d)(\d)?(?:\D|$)/i.exec(fileName.replace(/\.pdf$/i, ''));
    if (pvMatch) {
      paper = pvMatch[1];
      variant = pvMatch[2] || '';
    }
  }

  let name = '';
  if (paper && year && session) {
    name = `Paper ${paper}${variant} - ${typeLabel} (${year} ${session})`;
  } else if (category === 'Grade Thresholds' && year && session) {
    name = `Grade Thresholds (${year} ${session})`;
  } else {
    const cleanBase = fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    name = year && session ? `${cleanBase} (${year} ${session})` : cleanBase;
  }

  const vCode =
    subject !== 'other' && sessChar && yrShort && paper
      ? `${subject}_${sessChar}${yrShort}_ms_${paper}${variant}`
      : fileName.replace(/\.pdf$/i, '');

  const isMcq = isMcqSubjectPaper(subject, paper);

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
    isMcq,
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
        if (depth === 0 && (lowerName === 'questions' || lowerName === 'mark_schemes' || lowerName === 'mark schemes' || lowerName === 'alevel notes')) {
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

  const sessionOrder: Record<string, number> = { Specimen: 4, Winter: 3, Summer: 2, Spring: 1, '': 0 };
  const catOrder: Record<string, number> = {
    'Question Papers': 1,
    'Mark Schemes': 2,
    Inserts: 3,
    'Confidential Instructions': 4,
    'Examiner Reports': 5,
    'Grade Thresholds': 6,
    'Other Documents': 7,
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

function buildGroupedPapers(
  allPapers: ScannedPaperItem[],
  params: {
    subject?: string;
    year?: string;
    session?: string;
    variant?: string;
    category?: string;
    studyLevel?: 'AS' | 'A2' | 'ALL';
    q?: string;
  }
): GroupedPaperItem[] {
  const qLower = (params.q || '').trim().toLowerCase();
  const level = params.studyLevel || 'ALL';

  // First narrow by structural filters (subject/year/session/variant/studyLevel/search),
  // keeping all categories so companion MS/ER/GT/IN/CI stay linked when filtering by category.
  const pool = allPapers.filter((p) => {
    if (params.subject && params.subject !== 'all' && p.subject !== params.subject) return false;
    if (params.year && params.year !== 'all' && p.year !== params.year) return false;
    if (params.session && params.session !== 'all' && p.session !== params.session) return false;
    if (params.variant && params.variant !== 'all' && p.variant !== params.variant) return false;
    if (level !== 'ALL' && p.paper && !isPaperMatchingStudyLevel(p.subject, p.paper, level)) {
      return false;
    }
    if (qLower && !`${p.name} ${p.code} ${p.fullPath}`.toLowerCase().includes(qLower)) {
      return false;
    }
    return true;
  });

  const gtBySession = new Map<string, PaperDocRef>();
  const erBySession = new Map<string, PaperDocRef>();
  const groups = new Map<string, GroupedPaperItem>();
  const standaloneFiles: ScannedPaperItem[] = [];

  for (const p of pool) {
    const sessKey = `${p.subject}|${p.year}|${p.session}`;
    const docRef: PaperDocRef = { code: p.code, name: p.name, fullPath: p.fullPath };

    if (p.category === 'Grade Thresholds') {
      if (p.subject && p.year && p.session && !gtBySession.has(sessKey)) {
        gtBySession.set(sessKey, docRef);
      } else {
        standaloneFiles.push(p);
      }
      continue;
    }

    if (p.category === 'Examiner Reports' && !p.paper) {
      if (p.subject && p.year && p.session && !erBySession.has(sessKey)) {
        erBySession.set(sessKey, docRef);
      } else {
        standaloneFiles.push(p);
      }
      continue;
    }

    const groupKey =
      p.paper && p.year && p.session
        ? `${p.subject}_${p.year}_${p.session}_${p.paper}${p.variant || ''}`
        : `file:${p.fullPath}`;

    let group = groups.get(groupKey);
    if (!group) {
      const displayName =
        p.paper && p.year && p.session
          ? `Paper ${p.paper}${p.variant} (${p.year} ${p.session})`
          : p.name;
      group = {
        groupKey,
        code: p.code,
        name: displayName,
        subject: p.subject,
        year: p.year,
        session: p.session,
        paper: p.paper,
        variant: p.variant,
        vCode: p.vCode,
        isP1: p.isP1,
        isChemOrPhys: p.isChemOrPhys,
        isMcq: p.isMcq,
        qp: null,
        ms: null,
        er: null,
        gt: null,
        ins: null,
        ci: null,
        other: [],
      };
      groups.set(groupKey, group);
    }

    if (p.category === 'Question Papers' && !group.qp) {
      group.qp = docRef;
      group.code = p.code;
    } else if (p.category === 'Mark Schemes' && !group.ms) {
      group.ms = docRef;
    } else if (p.category === 'Examiner Reports' && !group.er) {
      group.er = docRef;
    } else if (p.category === 'Inserts' && !group.ins) {
      group.ins = docRef;
    } else if (p.category === 'Confidential Instructions' && !group.ci) {
      group.ci = docRef;
    } else {
      group.other = [...(group.other || []), docRef];
    }
  }

  for (const group of groups.values()) {
    const sessKey = `${group.subject}|${group.year}|${group.session}`;
    if (!group.gt && gtBySession.has(sessKey)) {
      group.gt = gtBySession.get(sessKey) || null;
    }
    if (!group.er && erBySession.has(sessKey)) {
      group.er = erBySession.get(sessKey) || null;
    }
  }

  // Include standalone session-level GT/ER only if no paper groups exist for their session
  // OR if user specifically filters to Grade Thresholds / Examiner Reports
  const sessionsWithPaperGroups = new Set(
    Array.from(groups.values()).map((g) => `${g.subject}|${g.year}|${g.session}`)
  );

  for (const [sessKey, gtRef] of gtBySession.entries()) {
    if (!sessionsWithPaperGroups.has(sessKey) || params.category === 'Grade Thresholds') {
      const [subject, year, session] = sessKey.split('|');
      groups.set(`gt:${sessKey}`, {
        groupKey: `gt:${sessKey}`,
        code: gtRef.code,
        name: gtRef.name,
        subject,
        year,
        session,
        paper: '',
        variant: '',
        vCode: gtRef.code,
        isP1: false,
        isChemOrPhys: subject === '9701' || subject === '9702',
        isMcq: false,
        qp: null,
        ms: null,
        er: erBySession.get(sessKey) || null,
        gt: gtRef,
        ins: null,
        ci: null,
        other: [],
      });
    }
  }

  for (const p of standaloneFiles) {
    const docRef: PaperDocRef = { code: p.code, name: p.name, fullPath: p.fullPath };
    groups.set(`standalone:${p.fullPath}`, {
      groupKey: `standalone:${p.fullPath}`,
      code: p.code,
      name: p.name,
      subject: p.subject,
      year: p.year,
      session: p.session,
      paper: p.paper,
      variant: p.variant,
      vCode: p.vCode,
      isP1: p.isP1,
      isChemOrPhys: p.isChemOrPhys,
      isMcq: p.isMcq,
      qp: null,
      ms: null,
      er: p.category === 'Examiner Reports' ? docRef : null,
      gt: p.category === 'Grade Thresholds' ? docRef : null,
      ins: p.category === 'Inserts' ? docRef : null,
      ci: p.category === 'Confidential Instructions' ? docRef : null,
      other:
        p.category !== 'Examiner Reports' &&
        p.category !== 'Grade Thresholds' &&
        p.category !== 'Inserts' &&
        p.category !== 'Confidential Instructions'
          ? [docRef]
          : [],
    });
  }

  let list = Array.from(groups.values());
  if (params.category && params.category !== 'all') {
    list = list.filter((g) => {
      switch (params.category) {
        case 'Question Papers':
          return Boolean(g.qp);
        case 'Mark Schemes':
          return Boolean(g.ms);
        case 'Examiner Reports':
          return Boolean(g.er);
        case 'Grade Thresholds':
          return Boolean(g.gt);
        case 'Inserts':
          return Boolean(g.ins);
        case 'Confidential Instructions':
          return Boolean(g.ci);
        case 'Other Documents':
          return Boolean(g.other && g.other.length > 0);
        default:
          return true;
      }
    });
  }

  return list;
}

export function queryPastPapers(params: {
  subject?: string;
  year?: string;
  session?: string;
  variant?: string;
  category?: string;
  studyLevel?: 'AS' | 'A2' | 'ALL';
  q?: string;
  refresh?: boolean;
  random?: boolean;
  grouped?: boolean;
  limit?: number;
  offset?: number;
}) {
  const { papers: allPapers, sourceFound } = scanPastPapersIndex(Boolean(params.refresh));

  const subjects = Array.from(new Set(allPapers.map((p) => p.subject).filter(Boolean))).sort();
  const years = Array.from(new Set(allPapers.map((p) => p.year).filter(Boolean))).sort(
    (a, b) => Number(b) - Number(a)
  );
  const sessions = ['Spring', 'Summer', 'Winter', 'Specimen'].filter((s) =>
    allPapers.some((p) => p.session === s)
  );
  const variants = Array.from(new Set(allPapers.map((p) => p.variant).filter(Boolean))).sort();
  const categories = [
    'Question Papers',
    'Mark Schemes',
    'Examiner Reports',
    'Grade Thresholds',
    'Inserts',
    'Confidential Instructions',
    'Other Documents',
  ].filter((c) => allPapers.some((p) => p.category === c));

  const facets = {
    subjects,
    years,
    sessions,
    variants,
    categories,
  };

  if (params.grouped) {
    const groupedAll = buildGroupedPapers(allPapers, params);
    if (params.random) {
      const candidates = groupedAll.filter((g) => Boolean(g.qp));
      const pool = candidates.length > 0 ? candidates : groupedAll;
      const picked = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;
      return {
        sourceFound,
        totalIndexed: allPapers.length,
        totalMatched: pool.length,
        randomGroup: picked,
        groupedPapers: picked ? [picked] : [],
        papers: [],
        facets,
      };
    }

    const offset = Math.max(0, params.offset || 0);
    const limit = Math.min(200, Math.max(1, params.limit || 60));
    return {
      sourceFound,
      totalIndexed: allPapers.length,
      totalMatched: groupedAll.length,
      groupedPapers: groupedAll.slice(offset, offset + limit),
      papers: [],
      facets,
    };
  }

  const qLower = (params.q || '').trim().toLowerCase();
  const level = params.studyLevel || 'ALL';
  const matched = allPapers.filter((p) => {
    if (params.subject && params.subject !== 'all' && p.subject !== params.subject) return false;
    if (params.year && params.year !== 'all' && p.year !== params.year) return false;
    if (params.session && params.session !== 'all' && p.session !== params.session) return false;
    if (params.variant && params.variant !== 'all' && p.variant !== params.variant) return false;
    if (params.category && params.category !== 'all' && p.category !== params.category) return false;
    if (level !== 'ALL' && p.paper && !isPaperMatchingStudyLevel(p.subject, p.paper, level)) {
      return false;
    }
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
      facets,
    };
  }

  const offset = Math.max(0, params.offset || 0);
  const limit = Math.min(200, Math.max(1, params.limit || 60));

  return {
    sourceFound,
    totalIndexed: allPapers.length,
    totalMatched: matched.length,
    papers: matched.slice(offset, offset + limit),
    facets,
  };
}
