import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentResponse,
} from '@google/genai';
import {
  isSampleOnlyQuestionsDataset,
  parseQuestionAssetMeta,
  walkImageFiles,
  type RawQuestionRecord,
} from '../lib/server/files';
import { GENERATOR_TOPICS } from '../src/data/studyData';

interface CliOptions {
  questionsDir?: string;
  msDir?: string;
  outPath: string;
  subject?: string;
  model: string;
  batchSize: number;
  limit?: number;
  concurrency: number;
  saveEvery: number;
  withMs: boolean;
  reclassify: boolean;
  dryRun: boolean;
  help: boolean;
}

interface ScannedQuestionTask {
  record: RawQuestionRecord;
  qAbsPath: string;
  msAbsPath?: string;
  sortYear: number;
  sortQ: number;
}

interface BatchClassificationItem {
  index?: unknown;
  topic?: unknown;
  confidence?: unknown;
}

interface ParsedApiError {
  summary: string;
  isFatalConfigOrAuth: boolean;
  isDailyQuota: boolean;
  isRateLimitOrTransient: boolean;
  retryDelaySec?: number;
}

const SUBJECT_NAMES: Record<string, string> = {
  '9701': 'Cambridge International AS & A Level Chemistry (9701)',
  '9702': 'Cambridge International AS & A Level Physics (9702)',
  '9709': 'Cambridge International AS & A Level Mathematics (9709)',
  '9608': 'Cambridge International AS & A Level Computer Science (9608)',
  '9618': 'Cambridge International AS & A Level Computer Science (9618)',
  '9700': 'Cambridge International AS & A Level Biology (9700)',
  '9708': 'Cambridge International AS & A Level Economics (9708)',
  '9609': 'Cambridge International AS & A Level Business (9609)',
  '9706': 'Cambridge International AS & A Level Accounting (9706)',
  '9231': 'Cambridge International AS & A Level Further Mathematics (9231)',
  '9990': 'Cambridge International AS & A Level Psychology (9990)',
  '9093': 'Cambridge International AS & A Level English Language (9093)',
};

function printHelp(): void {
  console.log(`
Usage: npm run categorize:questions -- [options]

Scans resources/Alevel/questions/ (and pairs mark schemes from resources/Alevel/mark_schemes/),
classifies each question PNG against its syllabus topics using Gemini Vision, and writes
a resumable data/questions.json index without modifying any PNG files.

Options:
  --questions-dir <path>  Path to questions PNG folder (auto-detects resources/Alevel/questions)
  --ms-dir <path>         Path to mark_schemes PNG folder (auto-detects sibling mark_schemes)
  --out <path>            Output JSON path (default: data/questions.json)
  --subject <code>        Filter to one subject code (e.g. 9701 | 9702 | 9709 | 9700 | 9708 | 9609 | 9706 | 9618 | 9231)
  --model <name>          Gemini model ID (default: gemini-4-hydrogen; e.g. gemini-3.1-flash-lite)
  --batch-size <n>        Questions sent per Gemini request, 1-20 (default: 15)
  --limit <n>             Classify at most <n> pending questions in this run
  --concurrency <n>       Parallel Gemini batch requests, 1-8 (default: 2)
  --save-every <n>        Save checkpoint every <n> classified questions (default: 30)
  --with-ms               Also send paired mark scheme PNG to Gemini for extra context
  --reclassify            Re-classify items that already have a topic in --out
  --dry-run               Scan and pair PNGs and show counts without calling Gemini API
  -h, --help              Show this help message

Environment:
  GEMINI_API_KEY          Required unless --dry-run is set (recommended: put in .env)

Examples:
  npm run categorize:questions -- --dry-run
  npm run categorize:questions -- --model gemini-3.1-flash-lite --batch-size 15
  npm run categorize:questions -- --questions-dir /path/to/questions --ms-dir /path/to/mark_schemes --limit 45
`);
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    outPath: 'data/questions.json',
    model: 'gemini-4-hydrogen',
    batchSize: 15,
    concurrency: 2,
    saveEvery: 30,
    withMs: false,
    reclassify: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    if (arg === '--with-ms') {
      opts.withMs = true;
      continue;
    }
    if (arg === '--reclassify') {
      opts.reclassify = true;
      continue;
    }

    const eqIdx = arg.indexOf('=');
    const flag = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx >= 0 ? arg.slice(eqIdx + 1) : undefined;
    const nextVal = (): string | undefined => {
      if (inlineVal !== undefined) return inlineVal;
      if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        i += 1;
        return argv[i];
      }
      return undefined;
    };

    switch (flag) {
      case '--questions-dir':
        opts.questionsDir = nextVal();
        break;
      case '--ms-dir':
        opts.msDir = nextVal();
        break;
      case '--out': {
        const val = nextVal();
        if (val) opts.outPath = val;
        break;
      }
      case '--subject':
        opts.subject = nextVal();
        break;
      case '--model': {
        const val = nextVal();
        if (val) opts.model = val.trim();
        break;
      }
      case '--batch-size': {
        const raw = Number(nextVal());
        if (Number.isFinite(raw) && raw >= 1) {
          opts.batchSize = Math.min(20, Math.max(1, Math.floor(raw)));
        }
        break;
      }
      case '--limit': {
        const raw = Number(nextVal());
        if (Number.isFinite(raw) && raw > 0) opts.limit = Math.floor(raw);
        break;
      }
      case '--concurrency': {
        const raw = Number(nextVal());
        if (Number.isFinite(raw) && raw >= 1) {
          opts.concurrency = Math.min(8, Math.max(1, Math.floor(raw)));
        }
        break;
      }
      case '--save-every': {
        const raw = Number(nextVal());
        if (Number.isFinite(raw) && raw >= 1) {
          opts.saveEvery = Math.max(1, Math.floor(raw));
        }
        break;
      }
      default:
        break;
    }
  }

  return opts;
}

function resolveQuestionsDir(explicitDir?: string): string | null {
  const cwd = process.cwd();
  const candidates = explicitDir
    ? [path.resolve(cwd, explicitDir)]
    : [
        path.resolve(cwd, 'resources/Alevel/questions'),
        path.resolve(cwd, 'public_html/resources/Alevel/questions'),
        path.resolve(cwd, '../resources/Alevel/questions'),
      ];

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // Skip inaccessible candidate
    }
  }
  return null;
}

function resolveMsDir(questionsDir: string, explicitMsDir?: string): string | null {
  const cwd = process.cwd();
  const parent = path.dirname(questionsDir);
  const candidates = explicitMsDir
    ? [path.resolve(cwd, explicitMsDir)]
    : [
        path.join(parent, 'mark_schemes'),
        path.join(parent, 'mark schemes'),
        path.resolve(cwd, 'resources/Alevel/mark_schemes'),
        path.resolve(cwd, 'resources/Alevel/mark schemes'),
        path.resolve(cwd, 'public_html/resources/Alevel/mark_schemes'),
        path.resolve(cwd, '../resources/Alevel/mark_schemes'),
      ];

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        return dir;
      }
    } catch {
      // Skip inaccessible candidate
    }
  }
  return null;
}

function inferImageMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function buildMsLookup(msDir: string | null) {
  const msByKey = new Map<string, { resourcePath: string; absPath: string }>();
  const msByBaseName = new Map<string, { resourcePath: string; absPath: string }>();

  if (!msDir) {
    return { msByKey, msByBaseName, count: 0 };
  }

  const rawBase = path.basename(msDir);
  const subdirName =
    rawBase.toLowerCase() === 'mark_schemes' || rawBase.toLowerCase() === 'mark schemes'
      ? rawBase
      : 'mark_schemes';
  const files = walkImageFiles(msDir);
  for (const file of files) {
    const relPosix = file.rel.replace(/\\/g, '/');
    const entry = {
      resourcePath: `resources/Alevel/${subdirName}/${relPosix}`,
      absPath: file.abs,
    };
    const meta = parseQuestionAssetMeta(file.name, relPosix);
    if (meta.canonicalKey && !msByKey.has(meta.canonicalKey)) {
      msByKey.set(meta.canonicalKey, entry);
    }
    if (meta.normalizedStem && !msByKey.has(meta.normalizedStem)) {
      msByKey.set(meta.normalizedStem, entry);
    }
    msByBaseName.set(file.name.toLowerCase(), entry);
  }

  return { msByKey, msByBaseName, count: files.length };
}

function scanTasks(questionsDir: string, msDir: string | null): ScannedQuestionTask[] {
  const msLookup = buildMsLookup(msDir);
  const qFiles = walkImageFiles(questionsDir);
  const seenIds = new Set<string>();
  const tasks: ScannedQuestionTask[] = [];

  for (const file of qFiles) {
    const relPosix = file.rel.replace(/\\/g, '/');
    const meta = parseQuestionAssetMeta(file.name, relPosix);
    if (!meta.subject) continue;

    const id = meta.canonicalKey || meta.normalizedStem || file.name;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const lowerName = file.name.toLowerCase();
    const swappedMsName = lowerName.replace(/^q_/, 'ms_');
    const swappedMName = lowerName.replace(/^q_/, 'm_');

    const msMatch =
      (meta.canonicalKey && msLookup.msByKey.get(meta.canonicalKey)) ||
      (meta.normalizedStem && msLookup.msByKey.get(meta.normalizedStem)) ||
      (meta.baseQuestionKey && msLookup.msByKey.get(meta.baseQuestionKey)) ||
      msLookup.msByBaseName.get(swappedMsName) ||
      msLookup.msByBaseName.get(swappedMName) ||
      msLookup.msByBaseName.get(lowerName);

    const qNumericMatch = /^\d+/.exec(meta.qnum);
    const sortYear = meta.yrShort ? Number(`20${meta.yrShort}`) : 0;
    const sortQ = qNumericMatch ? Number(qNumericMatch[0]) : 999;

    const record: RawQuestionRecord = {
      id,
      subject_code: meta.subject,
      ...(meta.paper ? { paper: meta.paper, paper_no: meta.paper } : {}),
      paper_code: meta.paperCode,
      topic: 'Unclassified',
      q_image_path: `resources/Alevel/questions/${relPosix}`,
      ...(msMatch ? { ms_image_path: msMatch.resourcePath } : {}),
    };

    tasks.push({
      record,
      qAbsPath: file.abs,
      msAbsPath: msMatch?.absPath,
      sortYear,
      sortQ,
    });
  }

  tasks.sort((a, b) => {
    if (b.sortYear !== a.sortYear) return b.sortYear - a.sortYear;
    const pDiff = String(a.record.paper_code || '').localeCompare(
      String(b.record.paper_code || '')
    );
    if (pDiff !== 0) return pDiff;
    return a.sortQ - b.sortQ;
  });

  return tasks;
}

function loadExistingDataset(outAbsPath: string): Map<string, RawQuestionRecord> {
  const existingMap = new Map<string, RawQuestionRecord>();
  if (!fs.existsSync(outAbsPath)) return existingMap;

  try {
    const parsed = JSON.parse(fs.readFileSync(outAbsPath, 'utf8'));
    if (!Array.isArray(parsed) || isSampleOnlyQuestionsDataset(parsed)) {
      return existingMap;
    }
    for (const item of parsed) {
      if (item && typeof item === 'object' && typeof item.id === 'string' && item.id) {
        existingMap.set(item.id, item as RawQuestionRecord);
      }
    }
  } catch {
    // Start fresh if existing file cannot be parsed
  }
  return existingMap;
}

function normalizeMatchedTopic(
  rawTopic: unknown,
  confidence: unknown,
  allowedTopics: string[]
): string {
  const conf = typeof confidence === 'number' && Number.isFinite(confidence) ? confidence : 1;
  if (conf < 0.35 || typeof rawTopic !== 'string') {
    return 'Unclassified';
  }
  const needle = rawTopic.trim().toLowerCase();
  if (!needle) return 'Unclassified';

  const exact = allowedTopics.find((t) => t.toLowerCase() === needle);
  if (exact) return exact;

  const fuzzy = allowedTopics.find(
    (t) =>
      t.toLowerCase() !== 'unclassified' &&
      (needle.includes(t.toLowerCase()) || t.toLowerCase().includes(needle))
  );
  return fuzzy || 'Unclassified';
}

function writeDatasetAtomic(
  outAbsPath: string,
  recordsById: Map<string, RawQuestionRecord>
): void {
  const dir = path.dirname(outAbsPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const ordered = Array.from(recordsById.values()).sort((a, b) =>
    String(a.id).localeCompare(String(b.id))
  );
  const tmpPath = `${outAbsPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(ordered, null, 2), 'utf8');
  fs.renameSync(tmpPath, outAbsPath);
}

export function parseGeminiApiError(err: unknown): ParsedApiError {
  const raw = err instanceof Error ? err.message : String(err);
  let extractedMessage = raw;
  let code = 0;
  let status = '';
  let retryDelaySec: number | undefined;
  let quotaId = '';

  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: {
          code?: number;
          message?: string;
          status?: string;
          details?: Array<{
            retryDelay?: string;
            violations?: Array<{ quotaId?: string; quotaMetric?: string }>;
          }>;
        };
      };
      if (parsed.error) {
        code = Number(parsed.error.code || 0);
        status = String(parsed.error.status || '');
        if (parsed.error.message) {
          extractedMessage = parsed.error.message.split('\n')[0];
        }
        for (const d of parsed.error.details || []) {
          if (typeof d.retryDelay === 'string') {
            const m = /^(\d+)/.exec(d.retryDelay);
            if (m) retryDelaySec = Number(m[1]);
          }
          for (const v of d.violations || []) {
            if (v.quotaId) quotaId = v.quotaId;
          }
        }
      }
    } catch {
      // Keep raw message if JSON snippet cannot be parsed
    }
  }

  const isFatalConfigOrAuth =
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API key not valid') ||
    raw.includes('NOT_FOUND') ||
    raw.includes('is not found for API version');

  const isDailyQuota =
    (code === 429 || status === 'RESOURCE_EXHAUSTED' || raw.includes('429')) &&
    (/per\s*day|PerDay/i.test(raw) ||
      /per\s*day|PerDay/i.test(quotaId) ||
      (typeof retryDelaySec === 'number' && retryDelaySec > 180));

  const isRateLimitOrTransient =
    !isDailyQuota &&
    (code === 429 ||
      code >= 500 ||
      status === 'RESOURCE_EXHAUSTED' ||
      status === 'UNAVAILABLE' ||
      raw.includes('429') ||
      raw.includes('500') ||
      raw.includes('502') ||
      raw.includes('503') ||
      raw.includes('504') ||
      raw.includes('ECONNRESET') ||
      raw.includes('ETIMEDOUT') ||
      raw.includes('fetch failed'));

  const concise =
    extractedMessage.length > 180
      ? `${extractedMessage.slice(0, 177)}...`
      : extractedMessage;

  return {
    summary: code ? `HTTP ${code}: ${concise}` : concise,
    isFatalConfigOrAuth,
    isDailyQuota,
    isRateLimitOrTransient,
    retryDelaySec,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec < 0) return '--';
  const secs = Math.round(totalSec);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remSec = secs % 60;
  if (mins < 60) return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${String(remMin).padStart(2, '0')}m`;
}

function createSubjectBatches(
  tasks: ScannedQuestionTask[],
  batchSize: number
): ScannedQuestionTask[][] {
  const bySubject = new Map<string, ScannedQuestionTask[]>();
  for (const task of tasks) {
    const sub = String(task.record.subject_code);
    const list = bySubject.get(sub) || [];
    list.push(task);
    bySubject.set(sub, list);
  }

  const batches: ScannedQuestionTask[][] = [];
  for (const sub of Array.from(bySubject.keys()).sort()) {
    const subTasks = bySubject.get(sub) || [];
    for (let i = 0; i < subTasks.length; i += batchSize) {
      batches.push(subTasks.slice(i, i + batchSize));
    }
  }
  return batches;
}

async function classifyQuestionBatch(
  ai: GoogleGenAI,
  batch: ScannedQuestionTask[],
  model: string,
  withMs: boolean
): Promise<Map<string, string>> {
  const subjectCode = String(batch[0].record.subject_code);
  const allowedTopics = GENERATOR_TOPICS[subjectCode] || ['Unclassified'];
  const subjectTitle = SUBJECT_NAMES[subjectCode] || `Subject ${subjectCode}`;

  const parts: Array<
    { inlineData: { mimeType: string; data: string } } | { text: string }
  > = [
    {
      text:
        `Classify these ${batch.length} ${subjectTitle} exam questions (labeled Item 0 to Item ${batch.length - 1}).\n` +
        `For EACH item, choose the single primary syllabus topic tested strictly from this allowed list:\n` +
        allowedTopics.map((t) => `- ${t}`).join('\n') +
        `\nReturn one JSON object per item with { "index": <0..${batch.length - 1}>, "topic": "<exact string from list>", "confidence": <0.0..1.0> }.\n` +
        `Only use "Unclassified" if an image is unreadable or completely off-syllabus.`,
    },
  ];

  for (let i = 0; i < batch.length; i++) {
    const task = batch[i];
    const paperHint = task.record.paper ? `Paper ${task.record.paper}` : 'A-Level';
    parts.push({
      text: `\n--- Item ${i} (${task.record.id}, ${paperHint}) ---`,
    });
    parts.push({
      inlineData: {
        mimeType: inferImageMimeType(task.qAbsPath),
        data: fs.readFileSync(task.qAbsPath).toString('base64'),
      },
    });
    if (withMs && task.msAbsPath && fs.existsSync(task.msAbsPath)) {
      parts.push({ text: `Mark scheme for Item ${i}:` });
      parts.push({
        inlineData: {
          mimeType: inferImageMimeType(task.msAbsPath),
          data: fs.readFileSync(task.msAbsPath).toString('base64'),
        },
      });
    }
  }

  const supportsThinkingLevel = model.startsWith('gemini-3') || model.startsWith('gemini-4');

  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response: GenerateContentResponse = await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction:
            'You are a Cambridge AS & A-Level examiner. Classify each numbered exam question screenshot strictly into the official syllabus topic list and return compact JSON.',
          ...(supportsThinkingLevel
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: {
                  type: Type.INTEGER,
                  description: `Item index from 0 to ${batch.length - 1}.`,
                },
                topic: {
                  type: Type.STRING,
                  enum: allowedTopics,
                  description: 'Exact syllabus topic name from the allowed list.',
                },
                confidence: {
                  type: Type.NUMBER,
                  description: 'Confidence between 0.0 and 1.0.',
                },
              },
              required: ['index', 'topic', 'confidence'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      if (!Array.isArray(parsed)) {
        throw new Error('Model returned non-array JSON response for batch.');
      }

      const resultById = new Map<string, string>();
      for (const entry of parsed as BatchClassificationItem[]) {
        const idx = typeof entry.index === 'number' ? Math.floor(entry.index) : -1;
        if (idx < 0 || idx >= batch.length) continue;
        const conf =
          typeof entry.confidence === 'number' && Number.isFinite(entry.confidence)
            ? entry.confidence
            : 0.9;
        resultById.set(
          batch[idx].record.id,
          normalizeMatchedTopic(entry.topic, conf, allowedTopics)
        );
      }

      return resultById;
    } catch (err) {
      const info = parseGeminiApiError(err);
      if (info.isFatalConfigOrAuth || info.isDailyQuota) {
        throw err;
      }
      if (attempt < maxAttempts && info.isRateLimitOrTransient) {
        const serverWaitMs =
          typeof info.retryDelaySec === 'number' && info.retryDelaySec > 0
            ? Math.min(90000, info.retryDelaySec * 1000)
            : 0;
        const backoffMs = 2000 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 800);
        await sleep(Math.max(serverWaitMs, backoffMs));
        continue;
      }
      if (attempt === maxAttempts) {
        throw err;
      }
      await sleep(1500);
    }
  }

  return new Map<string, string>();
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const questionsDir = resolveQuestionsDir(opts.questionsDir);
  if (!questionsDir) {
    console.error(
      'Could not find a questions PNG directory. Pass --questions-dir <path> or place PNGs in resources/Alevel/questions/.'
    );
    process.exit(1);
  }

  const msDir = resolveMsDir(questionsDir, opts.msDir);
  const outAbsPath = path.resolve(process.cwd(), opts.outPath);

  console.log(`Scanning questions: ${questionsDir}`);
  console.log(`Mark schemes dir:   ${msDir ?? 'none found (questions only)'}`);
  console.log(`Output JSON path:   ${outAbsPath}`);

  const allScanned = scanTasks(questionsDir, msDir);
  const filteredTasks = opts.subject
    ? allScanned.filter((t) => String(t.record.subject_code) === String(opts.subject))
    : allScanned;

  const existingById = loadExistingDataset(outAbsPath);
  const workingById = new Map<string, RawQuestionRecord>(existingById);

  const pendingTasks: ScannedQuestionTask[] = [];
  let preservedCount = 0;

  for (const task of filteredTasks) {
    const id = task.record.id;
    const prev = existingById.get(id);
    const allowed = GENERATOR_TOPICS[String(task.record.subject_code)] || [];
    const prevTopic = String(prev?.topic ?? '').trim();
    const hasClassifiedTopic =
      prevTopic !== '' &&
      prevTopic.toLowerCase() !== 'unclassified' &&
      allowed.some((t) => t.toLowerCase() === prevTopic.toLowerCase());

    if (prev && hasClassifiedTopic && !opts.reclassify) {
      workingById.set(id, {
        ...prev,
        ...task.record,
        topic: prev.topic,
        ...(prev.answer ? { answer: prev.answer } : {}),
        ...(prev.answer_status ? { answer_status: prev.answer_status } : {}),
      });
      preservedCount += 1;
    } else {
      if (!workingById.has(id)) {
        workingById.set(id, task.record);
      }
      pendingTasks.push(task);
    }
  }

  const subjectCounts: Record<string, { total: number; withMs: number; pending: number }> = {};
  const pendingSet = new Set(pendingTasks.map((t) => t.record.id));
  for (const task of filteredTasks) {
    const sub = String(task.record.subject_code);
    if (!subjectCounts[sub]) {
      subjectCounts[sub] = { total: 0, withMs: 0, pending: 0 };
    }
    subjectCounts[sub].total += 1;
    if (task.record.ms_image_path) subjectCounts[sub].withMs += 1;
    if (pendingSet.has(task.record.id)) subjectCounts[sub].pending += 1;
  }

  const toProcess =
    typeof opts.limit === 'number' ? pendingTasks.slice(0, opts.limit) : pendingTasks;
  const batches = createSubjectBatches(toProcess, opts.batchSize);

  console.log('\nScan Summary:');
  for (const [sub, stats] of Object.entries(subjectCounts).sort()) {
    console.log(
      `  ${sub}: ${stats.total} questions (${stats.withMs} paired with MS, ${stats.pending} to classify)`
    );
  }
  console.log(
    `Total matched: ${filteredTasks.length} | Already classified: ${preservedCount} | Pending: ${pendingTasks.length} | Batches needed (size ${opts.batchSize}): ${batches.length}`
  );

  if (opts.dryRun) {
    console.log(
      `\nDry run complete (${toProcess.length} question(s) in ${batches.length} API batch(es) would be sent to ${opts.model}). No API calls made and no files written.`
    );
    return;
  }

  if (toProcess.length === 0) {
    writeDatasetAtomic(outAbsPath, workingById);
    console.log('\nEverything is already classified. Updated output JSON and exited.');
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error(
      '\nMissing GEMINI_API_KEY environment variable. Set GEMINI_API_KEY (all caps) in .env or your shell before running.'
    );
    process.exit(1);
  }
  if (apiKey.endsWith('.apps.googleusercontent.com') || apiKey.startsWith('{')) {
    console.error(
      '\nThat looks like a Google OAuth Client ID (for Sign in with Google), not a Gemini API key.'
    );
    console.error(
      'Create or copy a Gemini API key from https://aistudio.google.com/apikey (starts with "AIza...") and set GEMINI_API_KEY=... in .env.'
    );
    process.exit(1);
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const startedAtMs = Date.now();
  const isTTY = Boolean(process.stdout.isTTY);
  let stopRequested = false;
  const fatalState: { info: ParsedApiError | null } = { info: null };
  let processed = 0;
  let classifiedOk = 0;
  let failedCount = 0;
  let nextSaveAt = opts.saveEvery;
  let batchCursor = 0;
  let lastLabel = 'starting...';

  const buildProgressLine = (): string => {
    const total = toProcess.length;
    const remaining = Math.max(0, total - processed);
    const ratio = total > 0 ? Math.min(1, processed / total) : 1;
    const barWidth = 24;
    const filled = Math.round(ratio * barWidth);
    const bar = `${'#'.repeat(filled)}${'-'.repeat(barWidth - filled)}`;
    const pct = String(Math.round(ratio * 100)).padStart(3, ' ');
    const elapsedSec = Math.max(0.1, (Date.now() - startedAtMs) / 1000);
    const rate = processed > 0 ? processed / elapsedSec : 0;
    const etaText =
      rate > 0 && remaining > 0 ? formatDuration(remaining / rate) : remaining === 0 ? '0s' : '--';
    const failPart = failedCount > 0 ? `, ${failedCount} err` : '';
    const line = `[${bar}] ${pct}% | ${processed}/${total} done, ${remaining} left${failPart} | ${rate.toFixed(1)} q/s | ETA ${etaText} | ${lastLabel}`;
    const maxCols = process.stdout.columns ? Math.max(60, process.stdout.columns - 1) : 140;
    return line.length > maxCols ? `${line.slice(0, maxCols - 3)}...` : line;
  };

  const drawProgressBar = (forcePrintNonTty = false): void => {
    const line = buildProgressLine();
    if (isTTY) {
      process.stdout.write(`\r\x1b[K${line}`);
    } else if (forcePrintNonTty || processed === toProcess.length || processed > 0) {
      console.log(line);
    }
  };

  const logAboveBar = (message: string, warn = false): void => {
    if (isTTY) {
      process.stdout.write('\r\x1b[K');
    }
    if (warn) {
      console.warn(message);
    } else {
      console.log(message);
    }
    if (isTTY && processed < toProcess.length && !stopRequested) {
      drawProgressBar();
    }
  };

  const handleSignal = () => {
    if (!stopRequested) {
      stopRequested = true;
      logAboveBar('\nStopping gracefully and saving checkpoint...');
    }
  };
  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);

  console.log(
    `\nClassifying ${toProcess.length} question(s) in ${batches.length} batch(es) of up to ${opts.batchSize} using ${opts.model} (concurrency=${opts.concurrency}, saveEvery=${opts.saveEvery})...`
  );
  drawProgressBar(true);

  const worker = async () => {
    while (!stopRequested && !fatalState.info) {
      const bIdx = batchCursor;
      batchCursor += 1;
      if (bIdx >= batches.length) return;

      const batch = batches[bIdx];
      try {
        const resultMap = await classifyQuestionBatch(ai, batch, opts.model, opts.withMs);
        let batchOk = 0;
        let batchMiss = 0;

        for (const task of batch) {
          const assigned = resultMap.get(task.record.id);
          if (assigned) {
            workingById.set(task.record.id, {
              ...task.record,
              topic: assigned,
            });
            classifiedOk += 1;
            batchOk += 1;
            lastLabel = `${task.record.id} -> ${assigned}`;
          } else {
            failedCount += 1;
            batchMiss += 1;
          }
        }

        if (batchMiss > 0 && batchOk === 0) {
          lastLabel = `batch ${bIdx + 1} returned empty`;
        }
      } catch (err) {
        const info = parseGeminiApiError(err);
        if (info.isFatalConfigOrAuth || info.isDailyQuota) {
          if (!fatalState.info) {
            fatalState.info = info;
            stopRequested = true;
          }
          return;
        }
        failedCount += batch.length;
        lastLabel = `batch ${bIdx + 1} failed`;
        logAboveBar(`[WARN] Batch ${bIdx + 1}: ${info.summary}`, true);
      }

      processed += batch.length;
      drawProgressBar(true);

      if (processed >= nextSaveAt) {
        while (nextSaveAt <= processed) {
          nextSaveAt += opts.saveEvery;
        }
        writeDatasetAtomic(outAbsPath, workingById);
        logAboveBar(
          `  Checkpoint saved (${classifiedOk} classified, ${Math.max(0, pendingTasks.length - classifiedOk)} left overall)`
        );
      }
    }
  };

  await Promise.all(Array.from({ length: opts.concurrency }, () => worker()));

  process.off('SIGINT', handleSignal);
  process.off('SIGTERM', handleSignal);

  if (isTTY) {
    process.stdout.write('\n');
  }

  writeDatasetAtomic(outAbsPath, workingById);

  if (fatalState.info) {
    const info = fatalState.info;
    const remainingOverallOnFail = Math.max(0, pendingTasks.length - classifiedOk);
    const estRemainingBatches = Math.max(1, Math.ceil(remainingOverallOnFail / opts.batchSize));
    if (info.isDailyQuota) {
      const resetNote = info.retryDelaySec
        ? ` (resets in ~${formatDuration(info.retryDelaySec)})`
        : '';
      console.error(`\nStopped: Daily Gemini API request quota exceeded for ${opts.model}${resetNote}.`);
      console.error(
        `Saved ${classifiedOk} newly classified question(s) to ${opts.outPath}; ${remainingOverallOnFail} remain (~${estRemainingBatches} batched requests left).`
      );
      console.error('Next steps:');
      console.error(
        `  1. Try Lite model with higher quota: npm run categorize:questions -- --model gemini-3.1-flash-lite --questions-dir "${opts.questionsDir || 'resources/Alevel/questions'}"`
      );
      console.error(
        `  2. Or enable Pay-as-you-go billing on your Google AI Studio project (~${estRemainingBatches} batched requests left at batch-size ${opts.batchSize}) and rerun to resume.`
      );
    } else {
      console.error(`\nStopped due to Gemini API configuration error: ${info.summary}`);
      console.error(
        'Check your GEMINI_API_KEY in .env or try --model gemini-3.1-flash-lite, then rerun to resume.'
      );
    }
    process.exit(1);
  }

  const remainingOverall = Math.max(0, pendingTasks.length - classifiedOk);
  console.log(
    `\nDone! Classified ${classifiedOk}/${toProcess.length} question(s) in this run (${failedCount} failed). Remaining unclassified: ${remainingOverall}. Saved ${workingById.size} total entries to ${opts.outPath}.`
  );
}

main().catch((err) => {
  console.error('Categorization script failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
