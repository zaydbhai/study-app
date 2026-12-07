import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WIKIBOOKS_PREFIX_MAP } from '../../src/data/openStudyTopics';
import { getStoreBaseDir } from './store';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const USER_AGENT = 'ALevelStudyDesk/1.0 (https://almeharconstruction.com; open-education-client)';

const ALLOWED_HOSTS: Record<'wikibooks' | 'wikipedia', string> = {
  wikibooks: 'en.wikibooks.org',
  wikipedia: 'en.wikipedia.org',
};

export interface OpenNoteChapter {
  title: string;
  shortTitle: string;
  url: string;
  source: string;
  provider?: 'wikibooks' | 'wikipedia';
}

export interface OpenNoteSection {
  heading: string;
  body: string;
}

export interface OpenNoteContent {
  title: string;
  url: string;
  sourceLabel: string;
  license: string;
  sections: OpenNoteSection[];
}

export interface OpenFlashcardItem {
  id: string;
  term: string;
  summary: string;
  description: string;
  url: string;
  thumbnailUrl?: string;
  source: string;
}

function getCacheFilePath(cacheKey: string): string | null {
  try {
    const dir = path.join(getStoreBaseDir(), 'open-study-cache');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
    return path.join(dir, `${hash}.json`);
  } catch {
    return null;
  }
}

function readCachedJson<T>(cacheKey: string): T | null {
  const filePath = getCacheFilePath(cacheKey);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      savedAt?: number;
      data?: T;
    };
    if (
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < CACHE_TTL_MS &&
      parsed.data !== undefined
    ) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

function writeCachedJson<T>(cacheKey: string, data: T): void {
  const filePath = getCacheFilePath(cacheKey);
  if (!filePath) return;
  try {
    fs.writeFileSync(
      filePath,
      JSON.stringify({ savedAt: Date.now(), data }),
      'utf8'
    );
  } catch {
    // Ignore read-only environments
  }
}

async function fetchAllowlistedJson<T>(
  source: 'wikibooks' | 'wikipedia',
  urlPathAndQuery: string
): Promise<T> {
  const host = ALLOWED_HOSTS[source];
  const targetUrl = `https://${host}${urlPathAndQuery}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function cleanWikiTitleForDisplay(title: string, prefix: string): string {
  const withSpaces = title.replace(/_/g, ' ');
  const prefixSpaces = prefix.replace(/_/g, ' ');
  if (withSpaces.toLowerCase().startsWith(prefixSpaces.toLowerCase() + '/')) {
    return withSpaces.slice(prefixSpaces.length + 1).replace(/\//g, ' › ');
  }
  return withSpaces;
}

export async function getOpenNotesIndex(subjectCode: string): Promise<{
  subjectCode: string;
  sourceLabel: string;
  chapters: OpenNoteChapter[];
}> {
  const meta = WIKIBOOKS_PREFIX_MAP[subjectCode] || WIKIBOOKS_PREFIX_MAP['9701'];
  const cacheKey = `notes_index:v2:${subjectCode}:${meta.prefix}`;
  const cached = readCachedJson<{
    subjectCode: string;
    sourceLabel: string;
    chapters: OpenNoteChapter[];
  }>(cacheKey);
  if (cached) {
    return { ...cached, subjectCode };
  }

  let chapters: OpenNoteChapter[] = [];

  if (meta.source !== 'wikipedia') {
    try {
      const query = `/w/api.php?action=query&list=allpages&apprefix=${encodeURIComponent(
        meta.prefix + '/'
      )}&aplimit=90&format=json`;
      const payload = await fetchAllowlistedJson<{
        query?: { allpages?: Array<{ title?: string }> };
      }>('wikibooks', query);

      const rawPages = payload.query?.allpages || [];
      const skipPattern = /\/(Print version|Contents|Contributors|Index|About|Glossary|Appendix)/i;

      chapters = rawPages
        .map((p) => String(p.title || '').trim())
        .filter((t) => t && !skipPattern.test(t))
        .map((title) => ({
          title,
          shortTitle: cleanWikiTitleForDisplay(title, meta.prefix),
          url: `https://en.wikibooks.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
          source: meta.label,
          provider: 'wikibooks' as const,
        }));
    } catch {
      chapters = [];
    }
  }

  if (chapters.length === 0 && meta.fallbackTitles && meta.fallbackTitles.length > 0) {
    chapters = meta.fallbackTitles.map((title) => ({
      title,
      shortTitle: title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      source: 'Wikipedia · CC BY-SA 4.0',
      provider: 'wikipedia' as const,
    }));
  }

  const out = {
    subjectCode,
    sourceLabel: meta.label,
    chapters,
  };
  if (chapters.length > 0) {
    writeCachedJson(cacheKey, out);
  }
  return out;
}

function parsePlainExtractSections(extractText: string, rootTitle: string): OpenNoteSection[] {
  const lines = extractText.replace(/\r\n/g, '\n').split('\n');
  const sections: OpenNoteSection[] = [];
  let currentHeading = rootTitle;
  let currentLines: string[] = [];

  const flush = () => {
    const body = currentLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (body) {
      sections.push({ heading: currentHeading, body });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const headingMatch = /^={2,5}\s*(.+?)\s*={2,5}\s*$/.exec(line.trim());
    if (headingMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
    } else {
      currentLines.push(line);
    }
  }
  flush();

  if (sections.length === 0 && extractText.trim()) {
    sections.push({ heading: rootTitle, body: extractText.trim() });
  }
  return sections;
}

export async function getOpenNoteContent(
  rawTitle: string,
  source: 'wikibooks' | 'wikipedia' = 'wikibooks'
): Promise<OpenNoteContent> {
  const title = rawTitle.trim().slice(0, 200);
  if (!title) {
    throw new Error('Missing page title.');
  }

  const cacheKey = `note_content:${source}:${title}`;
  const cached = readCachedJson<OpenNoteContent>(cacheKey);
  if (cached) return cached;

  const query = `/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(
    title
  )}&format=json`;
  const data = await fetchAllowlistedJson<{
    query?: {
      pages?: Record<
        string,
        { title?: string; extract?: string; fullurl?: string; missing?: string }
      >;
    };
  }>(source, query);

  const pages = Object.values(data.query?.pages || {});
  const page = pages[0];
  if (!page || page.missing !== undefined || !page.extract?.trim()) {
    throw new Error('Open-source article extract not available for this title.');
  }

  const resolvedTitle = page.title || title;
  const sections = parsePlainExtractSections(page.extract, resolvedTitle);
  const content: OpenNoteContent = {
    title: resolvedTitle,
    url:
      page.fullurl ||
      `https://${ALLOWED_HOSTS[source]}/wiki/${encodeURIComponent(resolvedTitle.replace(/ /g, '_'))}`,
    sourceLabel: source === 'wikipedia' ? 'Wikipedia' : 'Wikibooks',
    license: 'CC BY-SA 4.0',
    sections,
  };

  writeCachedJson(cacheKey, content);
  return content;
}

export async function searchOpenNotes(
  queryStr: string,
  source: 'wikibooks' | 'wikipedia' = 'wikibooks'
): Promise<Array<{ title: string; url: string; source: string }>> {
  const q = queryStr.trim().slice(0, 120);
  if (q.length < 2) return [];

  const cacheKey = `search_notes:${source}:${q.toLowerCase()}`;
  const cached = readCachedJson<Array<{ title: string; url: string; source: string }>>(cacheKey);
  if (cached) return cached;

  const query = `/w/api.php?action=opensearch&search=${encodeURIComponent(
    q
  )}&limit=12&namespace=0&format=json`;
  const payload = await fetchAllowlistedJson<[string, string[], string[], string[]]>(
    source,
    query
  );

  const titles = Array.isArray(payload[1]) ? payload[1] : [];
  const urls = Array.isArray(payload[3]) ? payload[3] : [];
  const label = source === 'wikipedia' ? 'Wikipedia' : 'Wikibooks';

  const results = titles.map((t, idx) => ({
    title: String(t),
    url:
      typeof urls[idx] === 'string' && urls[idx]
        ? urls[idx]
        : `https://${ALLOWED_HOSTS[source]}/wiki/${encodeURIComponent(String(t).replace(/ /g, '_'))}`,
    source: `${label} (CC BY-SA 4.0)`,
  }));

  if (results.length > 0) {
    writeCachedJson(cacheKey, results);
  }
  return results;
}

export async function fetchWikipediaCardSummary(rawTitle: string): Promise<OpenFlashcardItem | null> {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawTitle.trim());
    } catch {
      return rawTitle.trim();
    }
  })().slice(0, 180);
  if (!decoded) return null;

  const cacheKey = `wiki_card:${decoded.toLowerCase()}`;
  const cached = readCachedJson<OpenFlashcardItem>(cacheKey);
  if (cached) return cached;

  const slug = encodeURIComponent(decoded.replace(/ /g, '_'));
  const data = await fetchAllowlistedJson<{
    type?: string;
    title?: string;
    description?: string;
    extract?: string;
    thumbnail?: { source?: string };
    content_urls?: { desktop?: { page?: string } };
  }>('wikipedia', `/api/rest_v1/page/summary/${slug}`);

  if (!data.title || !data.extract || data.type === 'disambiguation') {
    return null;
  }

  const card: OpenFlashcardItem = {
    id: data.title.toLowerCase().replace(/\s+/g, '_'),
    term: data.title,
    summary: data.extract.trim(),
    description: data.description?.trim() || 'Wikipedia topic summary',
    url:
      data.content_urls?.desktop?.page ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent(data.title.replace(/ /g, '_'))}`,
    ...(data.thumbnail?.source ? { thumbnailUrl: data.thumbnail.source } : {}),
    source: 'Wikipedia · CC BY-SA 4.0',
  };

  writeCachedJson(cacheKey, card);
  return card;
}

export async function getOpenFlashcardsBatch(titles: string[]): Promise<OpenFlashcardItem[]> {
  const cleanTitles = Array.from(
    new Set(titles.map((t) => t.trim()).filter(Boolean))
  ).slice(0, 15);
  if (cleanTitles.length === 0) return [];

  const settled = await Promise.allSettled(
    cleanTitles.map((t) => fetchWikipediaCardSummary(t))
  );
  const cards: OpenFlashcardItem[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value) {
      cards.push(res.value);
    }
  }
  return cards;
}

export async function searchOpenFlashcards(queryStr: string): Promise<OpenFlashcardItem[]> {
  const q = queryStr.trim().slice(0, 120);
  if (q.length < 2) return [];

  const matches = await searchOpenNotes(q, 'wikipedia');
  const topTitles = matches.slice(0, 4).map((m) => m.title);
  if (topTitles.length === 0) return [];
  return getOpenFlashcardsBatch(topTitles);
}
