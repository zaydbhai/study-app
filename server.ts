import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import accountHandler from './api/account';
import arenaHandler from './api/arena';
import authHandler from './api/auth';
import dataHandler from './api/data';
import imageHandler from './api/image';
import mcqAnswersHandler from './api/mcq-answers';
import openStudyHandler from './api/open-study';
import papersHandler from './api/papers';
import pdfHandler from './api/pdf';
import questionsHandler from './api/questions';
import { applySecurityHeaders } from './lib/server/auth';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = 3000;
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    applySecurityHeaders(req, res);
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const runHandler = (
    fn: (req: express.Request, res: express.Response) => Promise<void>,
    req: express.Request,
    res: express.Response
  ) => {
    void fn(req, res).catch(() => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error.' });
      }
    });
  };

  app.all('/api/auth', (req, res) => runHandler(authHandler, req, res));
  app.all('/api/account', (req, res) => runHandler(accountHandler, req, res));
  app.all('/api/data', (req, res) => runHandler(dataHandler, req, res));
  app.all('/api/arena', (req, res) => runHandler(arenaHandler, req, res));
  app.get('/api/open-study', (req, res) => runHandler(openStudyHandler, req, res));
  app.get('/api/questions', (req, res) => runHandler(questionsHandler, req, res));
  app.get('/api/papers', (req, res) => runHandler(papersHandler, req, res));
  app.get('/api/image', (req, res) => runHandler(imageHandler, req, res));
  app.get('/api/pdf', (req, res) => runHandler(pdfHandler, req, res));
  app.get('/api/mcq-answers', (req, res) => runHandler(mcqAnswersHandler, req, res));

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (transformed?.code) {
            const patched = transformed.code.replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket skipped when DISABLE_HMR=true */'
            );
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(patched);
            return;
          }
        } catch {
          // Fall through to Vite's default middleware
        }
        next();
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
