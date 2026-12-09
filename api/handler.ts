import type { IncomingMessage, ServerResponse } from 'node:http';
import accountHandler from './account';
import arenaHandler from './arena';
import authHandler from './auth';
import dataHandler from './data';
import imageHandler from './image';
import mcqAnswersHandler from './mcq-answers';
import openStudyHandler from './open-study';
import papersHandler from './papers';
import pdfHandler from './pdf';
import questionsHandler from './questions';
import { sendJson } from '../lib/server/auth';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  const url = new URL(req.url || '/', 'http://localhost');
  const routeParam = url.searchParams.get('route') || '';
  const pathRoute = url.pathname.replace(/^\/api\/?/, '').split('/')[0] || '';
  const route = routeParam || pathRoute;

  switch (route) {
    case 'auth':
      await authHandler(req, res);
      return;
    case 'account':
      await accountHandler(req, res);
      return;
    case 'data':
      await dataHandler(req, res);
      return;
    case 'arena':
      await arenaHandler(req, res);
      return;
    case 'open-study':
      await openStudyHandler(req, res);
      return;
    case 'questions':
      await questionsHandler(req, res);
      return;
    case 'papers':
      await papersHandler(req, res);
      return;
    case 'image':
      await imageHandler(req, res);
      return;
    case 'pdf':
      await pdfHandler(req, res);
      return;
    case 'mcq-answers':
      await mcqAnswersHandler(req, res);
      return;
    default:
      sendJson(res, 404, { error: 'Unknown API route.' });
  }
}
