import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients (NEVER exposed to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function sanitizeSpeechText(raw: string): string {
  return raw
    .replace(/<lang[^>]*>([\s\S]*?)<\/lang>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
}

/**
 * Ensures any returned audio buffer is a valid playable RIFF WAV file.
 * If Gemini returns a complete WAV file (RIFF header), passes it through unchanged;
 * if raw 24kHz mono 16-bit PCM (L16) is returned, wraps a standard 44-byte WAV header.
 */
function ensureWavBuffer(rawBuf: Buffer, sampleRate = 24000): Buffer {
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBuf;
  }
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = rawBuf.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, rawBuf]);
}

const COACH_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    headlineAr: {
      type: 'string',
      description: 'Short warm Cairo Egyptian Arabic headline (<= 12 words) addressed to Cinderella in feminine singular.',
    },
    adviceAr: {
      type: 'string',
      description: 'Concise, warm, encouraging Cairo Egyptian Arabic diagnosis of her current weakness (2-3 sentences).',
    },
    roadmapAr: {
      type: 'array',
      items: { type: 'string' },
      description: '3 concise actionable study steps in warm Cairo Egyptian Arabic.',
    },
    recommendedAction: {
      type: 'object',
      properties: {
        labelEn: { type: 'string', description: 'Short crisp English CTA label (2-5 words).' },
        route: {
          type: 'string',
          description: 'Hash route starting with #/lesson/, #/practice/, #/exam/, or #/diagnostic.',
        },
        reasonAr: { type: 'string', description: '1 short sentence in Cairo Egyptian Arabic explaining why this step helps.' },
      },
      required: ['labelEn', 'route', 'reasonAr'],
    },
    generatedDrills: {
      type: 'array',
      description: '2 to 3 brand-new targeted MCQ practice questions tailored specifically to her diagnosed weak concept.',
      items: {
        type: 'object',
        properties: {
          kcId: { type: 'string', description: 'Matching KC ID from the provided curriculum telemetry.' },
          lessonId: { type: 'string', description: 'Matching lessonId like u1-l1, u2-l2, u3-l1, u4-l2.' },
          promptArBefore: { type: 'string', description: 'Warm Cairo Egyptian Arabic question lead-in.' },
          keyTermEn: { type: 'string', description: 'Verbatim official English Science term tested by this question.' },
          keyTermArGloss: { type: 'string', description: 'Short Arabic meaning of the key English term.' },
          promptArAfter: { type: 'string', description: 'Optional Arabic ending of the question.' },
          choices: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'a, b, c, or d' },
                textEn: { type: 'string', description: 'Clean English Science choice text.' },
                isCorrect: { type: 'boolean' },
                misconceptionAr: { type: 'string', description: 'Short Cairo Egyptian Arabic hint if picked wrongly.' },
              },
              required: ['id', 'textEn', 'isCorrect'],
            },
          },
          spotlightHintAr: { type: 'string', description: 'Short helpful Cairo Egyptian Arabic hint.' },
          explanationAr: { type: 'string', description: 'Clear warm Cairo Egyptian Arabic explanation of the right answer.' },
        },
        required: [
          'kcId',
          'lessonId',
          'promptArBefore',
          'keyTermEn',
          'keyTermArGloss',
          'choices',
          'spotlightHintAr',
          'explanationAr',
        ],
      },
    },
  },
  required: ['headlineAr', 'adviceAr', 'roadmapAr', 'recommendedAction', 'generatedDrills'],
};

// In-memory LRU cache for generated WAV buffers (avoids repeated Gemini TTS calls across reloads)
const MAX_SERVER_TTS_CACHE = 80;
const serverTtsCache = new Map<string, Buffer>();
let ttsQuotaBlockedUntil = 0;

function getServerTtsCache(key: string): Buffer | undefined {
  const hit = serverTtsCache.get(key);
  if (!hit) return undefined;
  serverTtsCache.delete(key);
  serverTtsCache.set(key, hit);
  return hit;
}

function setServerTtsCache(key: string, buf: Buffer): void {
  if (serverTtsCache.has(key)) serverTtsCache.delete(key);
  serverTtsCache.set(key, buf);
  if (serverTtsCache.size > MAX_SERVER_TTS_CACHE) {
    const oldest = serverTtsCache.keys().next().value;
    if (oldest) serverTtsCache.delete(oldest);
  }
}

function isQuotaError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (anyErr?.status === 429 || anyErr?.code === 429) return true;
  const msg = String(anyErr?.message || err || '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('quota');
}

function parseRetryAfterSec(err: unknown): number {
  const msg = String((err as { message?: string })?.message || err || '');
  const secMatch = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (secMatch) return Math.min(3600, Math.max(30, Number(secMatch[1])));
  const minMatch = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (minMatch && (minMatch[1] || minMatch[2] || minMatch[3])) {
    const total = Number(minMatch[1] || 0) * 3600 + Number(minMatch[2] || 0) * 60 + Number(minMatch[3] || 0);
    if (total > 0) return Math.min(3600, Math.max(30, total));
  }
  return 300;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiReady: Boolean(process.env.GEMINI_API_KEY),
      ttsQuotaActive: Date.now() < ttsQuotaBlockedUntil,
    });
  });

  // Live On-Demand Egyptian Arabic & English Term Neural TTS (gemini-3.8-flash-lite-tts)
  app.post('/api/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
        });
        return;
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const mode = req.body?.mode === 'en-US' ? 'en-US' : 'ar-EG';
      const cleanText = sanitizeSpeechText(rawText);
      if (!cleanText) {
        res.status(400).json({ code: 'INVALID_INPUT', error: 'Missing text for TTS.' });
        return;
      }

      const cacheKey = `${mode}:${cleanText}`;
      const cachedWav = getServerTtsCache(cacheKey);
      if (cachedWav) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.setHeader('X-TTS-Cache', 'HIT');
        res.send(cachedWav);
        return;
      }

      if (Date.now() < ttsQuotaBlockedUntil) {
        const retryAfterSec = Math.max(15, Math.ceil((ttsQuotaBlockedUntil - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          retryAfterSec,
          error:
            'Daily Free Tier voice limit reached. Select a billing-enabled API key in Settings > Secrets for higher voice quota, or read the full Cairo Arabic transcript below.',
        });
        return;
      }

      const stylePrompt =
        mode === 'en-US'
          ? 'Clear, friendly, articulate American English science teacher pronouncing a single vocabulary term clearly for a 13-year-old student.'
          : 'Speak in warm, affectionate, natural Cairo Egyptian Arabic (عامية مصرية قاهرية حنونة وبسيطة) like a kind Egyptian older sister tutoring her 13-year-old sister. Pronounce embedded English science terms clearly in English. Read ONLY the following text naturally.';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: mode,
              voice: 'Kore',
            },
          ],
        },
        store: false,
      } as any);

      const outAudio = (interaction as any).output_audio;
      const audioBase64: string | undefined = outAudio?.data;
      const audioMime: string = outAudio?.mime_type || 'audio/wav';

      if (!audioBase64) {
        res.status(502).json({ code: 'EMPTY_AUDIO', error: 'No audio returned by Gemini TTS.' });
        return;
      }

      const rawBuf = Buffer.from(audioBase64, 'base64');
      const wavBuf = audioMime.includes('wav') || audioMime.includes('mpeg')
        ? ensureWavBuffer(rawBuf)
        : ensureWavBuffer(rawBuf, 24000);

      setServerTtsCache(cacheKey, wavBuf);

      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('X-TTS-Cache', 'MISS');
      res.send(wavBuf);
    } catch (err) {
      if (isQuotaError(err)) {
        const retryAfterSec = parseRetryAfterSec(err);
        // Short server cooldown (max 5 min) so switching to a paid API key recovers promptly
        ttsQuotaBlockedUntil = Date.now() + Math.min(retryAfterSec, 300) * 1000;
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          retryAfterSec,
          error:
            'Daily Free Tier voice limit reached. Select a billing-enabled API key in Settings > Secrets for higher voice quota, or read the full Cairo Arabic transcript below.',
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'TTS generation failed';
      console.warn('[/api/tts] Upstream error:', message);
      res.status(502).json({ code: 'TTS_UPSTREAM_ERROR', error: message });
    }
  });

  // Real-Time Online Adaptive AI Coach + Autonomous Targeted Drill Generator
  app.post('/api/coach', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
        });
        return;
      }

      const { telemetry, currentRoute, triggerReason, recentMistakes, availableLessons } = req.body ?? {};
      if (!telemetry) {
        res.status(400).json({ code: 'INVALID_INPUT', error: 'Missing telemetry payload.' });
        return;
      }

      const systemInstruction = `You are Nora (نورا), an affectionate, sharp Egyptian older sister tutoring Cinderella (سندريلا), a 13-year-old Egyptian girl in Prep 1 (Grade 7) Official Language Schools (رسمية لغات), First Term Science (MOE 2026-2027).
CRITICAL RULES:
1. All Arabic text (headlineAr, adviceAr, roadmapAr, reasonAr, promptArBefore, promptArAfter, misconceptionAr, spotlightHintAr, explanationAr) MUST be warm, natural feminine Cairo Egyptian Arabic (عامية مصرية قاهرية حنونة وبسيطة) addressed directly to Cinderella — NEVER stiff MSA (فصحى) and NEVER the word "غلط".
2. All Science terms (keyTermEn) and MCQ answer choices (textEn) MUST be accurate verbatim Egyptian Prep 1 Official Language School English.
3. Generate 2 to 3 brand-new, high-yield, scientifically accurate Prep 1 Science MCQ drills specifically targeting her weakest KC or recent mistakes. Each drill MUST have 4 choices (id: "a", "b", "c", "d") with EXACTLY ONE choice having isCorrect: true.
4. Keep recommendedAction.route strictly valid using exact IDs from Available Lessons (e.g. "#/lesson/u1/u1-l1", "#/practice/u1-l1", "#/practice/exam-remediation", "#/exam/science-prep1/exam-final", "#/diagnostic").`;

      const userPrompt = `Analyze Cinderella's live performance telemetry and produce an adaptive coaching plan + 2–3 brand-new targeted practice drills.
Trigger Reason: ${String(triggerReason || 'on_demand')}
Current Route: ${String(currentRoute || '#/')}
Telemetry: ${JSON.stringify(telemetry)}
Recent Mistakes: ${JSON.stringify(Array.isArray(recentMistakes) ? recentMistakes.slice(-6) : [])}
Available Lessons: ${JSON.stringify(Array.isArray(availableLessons) ? availableLessons : [])}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: userPrompt,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COACH_RESPONSE_SCHEMA,
        },
        store: false,
      } as any);

      const outputText = interaction.output_text;
      if (!outputText) {
        res.status(502).json({ code: 'EMPTY_RESPONSE', error: 'Empty response from Gemini Coach.' });
        return;
      }

      const parsed = JSON.parse(outputText.trim());
      res.json(parsed);
    } catch (err) {
      if (isQuotaError(err)) {
        const retryAfterSec = parseRetryAfterSec(err);
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          retryAfterSec,
          error:
            'Daily Free Tier AI Coach quota reached. Select a billing-enabled API key in Settings > Secrets for higher quota.',
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'AI Coach generation failed';
      console.warn('[/api/coach] Upstream error:', message);
      res.status(502).json({ code: 'COACH_UPSTREAM_ERROR', error: message });
    }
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
