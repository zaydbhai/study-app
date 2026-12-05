import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extractBearerUser, sendJson } from '../lib/server/auth';
import { filterQuestions, findQuestionsFile, type RawQuestionRecord } from '../lib/server/files';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const sessionUser = await extractBearerUser(req);
  if (!sessionUser) {
    sendJson(res, 401, { error: 'Authentication required.' });
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const subjectCode = url.searchParams.get('subject_code') || '9701';
  const component = url.searchParams.get('component') || 'all';
  const topic = url.searchParams.get('topic') || 'all';

  const questionsFile = findQuestionsFile();
  if (!questionsFile) {
    sendJson(res, 200, {
      questions: [],
      datasetAvailable: false,
      message: 'No questions.json found in data/questions.json or repository root.',
    });
    return;
  }

  try {
    const raw = fs.readFileSync(questionsFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      sendJson(res, 500, { error: 'Invalid JSON array in questions.json', questions: [] });
      return;
    }

    const filtered = filterQuestions(parsed as RawQuestionRecord[], subjectCode, component, topic);
    sendJson(res, 200, { questions: filtered, datasetAvailable: true });
  } catch {
    sendJson(res, 500, { error: 'Failed to parse questions.json', questions: [] });
  }
}
