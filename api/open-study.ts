import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractAuthenticatedUser, sendJson } from '../lib/server/auth';
import {
  getOpenFlashcardsBatch,
  getOpenNoteContent,
  getOpenNotesIndex,
  searchOpenFlashcards,
  searchOpenNotes,
} from '../lib/server/openStudy';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' }, req);
    return;
  }

  const sessionUser = await extractAuthenticatedUser(req);
  if (!sessionUser) {
    sendJson(res, 401, { error: 'Authentication required.' }, req);
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const action = url.searchParams.get('action') || '';

  try {
    if (action === 'notes_index') {
      const subject = url.searchParams.get('subject') || '9701';
      const data = await getOpenNotesIndex(subject);
      sendJson(res, 200, data, req);
      return;
    }

    if (action === 'note_content') {
      const title = url.searchParams.get('title') || '';
      const source = url.searchParams.get('source') === 'wikipedia' ? 'wikipedia' : 'wikibooks';
      if (!title.trim()) {
        sendJson(res, 400, { error: 'Missing article title.' }, req);
        return;
      }
      const content = await getOpenNoteContent(title, source);
      sendJson(res, 200, content, req);
      return;
    }

    if (action === 'search_notes') {
      const q = url.searchParams.get('q') || '';
      const source = url.searchParams.get('source') === 'wikipedia' ? 'wikipedia' : 'wikibooks';
      const results = await searchOpenNotes(q, source);
      sendJson(res, 200, { results }, req);
      return;
    }

    if (action === 'flashcards') {
      const rawTitles = url.searchParams.get('titles') || '';
      const titles = rawTitles
        .split('|')
        .map((t) => t.trim())
        .filter(Boolean);
      const cards = await getOpenFlashcardsBatch(titles);
      sendJson(res, 200, { cards }, req);
      return;
    }

    if (action === 'search_flashcard') {
      const q = url.searchParams.get('q') || '';
      const cards = await searchOpenFlashcards(q);
      sendJson(res, 200, { cards }, req);
      return;
    }

    sendJson(res, 400, { error: 'Unknown open-study action.' }, req);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load open-source study material.';
    sendJson(res, 502, { error: message }, req);
  }
}
