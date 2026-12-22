import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getTtsHealthInfo, handleTtsRequest } from './server/handlers/ttsHandler.ts';
import { getAiRouterHealth } from './server/handlers/aiRouter.ts';
import { handleCoachRequest } from './server/handlers/coachHandler.ts';
import { getSttHealthInfo, handleSttRequest } from './server/handlers/sttHandler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: 'express-local',
      ...getAiRouterHealth(),
      ...getTtsHealthInfo(),
      ...getSttHealthInfo(),
    });
  });

  app.post('/api/tts', async (req, res) => {
    const result = await handleTtsRequest(req.body);
    if (result.buffer && result.contentType) {
      res.status(result.status);
      res.setHeader('Content-Type', result.contentType);
      for (const [k, v] of Object.entries(result.headers ?? {})) {
        res.setHeader(k, v);
      }
      res.send(result.buffer);
      return;
    }
    res.status(result.status).json(result.json ?? { code: 'TTS_UPSTREAM_ERROR', error: 'TTS failed' });
  });

  app.post('/api/coach', async (req, res) => {
    const result = await handleCoachRequest(req.body);
    res.status(result.status).json(result.json);
  });

  app.post('/api/stt', async (req, res) => {
    const result = await handleSttRequest(req.body);
    res.status(result.status).json(result.json);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Project Cinderella server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
