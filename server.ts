import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client for AI Coach (NEVER exposed to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini Live API (authentic native ar-EG Egyptian Arabic voice)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const EGYPTIAN_LIVE_VOICE = 'ar-eg-training-5'; // 28yo native Egyptian Arabic female, warm & engaging studio voice

function sanitizeSpeechText(raw: string): string {
  return raw
    .replace(/<lang[^>]*>([\s\S]*?)<\/lang>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pcmToWavBuffer(pcmBuf: Buffer, sampleRate = 24000): Buffer {
  if (pcmBuf.length >= 12 && pcmBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return pcmBuf;
  }
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuf.length;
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
  return Buffer.concat([header, pcmBuf]);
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

interface CachedAudioClip {
  buf: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  engine: 'gemini-4-live' | 'msedge-tts';
}

// In-memory LRU cache for generated audio clips keyed by SHA-256(mode + text)
const MAX_SERVER_TTS_CACHE = 200;
const serverTtsCache = new Map<string, CachedAudioClip>();

function getTtsCacheKey(mode: 'ar-EG' | 'en-US', text: string): string {
  return crypto.createHash('sha256').update(`v3:${mode}:${text}`).digest('hex');
}

function getServerTtsCache(key: string): CachedAudioClip | undefined {
  const hit = serverTtsCache.get(key);
  if (!hit) return undefined;
  serverTtsCache.delete(key);
  serverTtsCache.set(key, hit);
  return hit;
}

function setServerTtsCache(key: string, clip: CachedAudioClip): void {
  if (serverTtsCache.has(key)) serverTtsCache.delete(key);
  serverTtsCache.set(key, clip);
  if (serverTtsCache.size > MAX_SERVER_TTS_CACHE) {
    const oldest = serverTtsCache.keys().next().value;
    if (oldest) serverTtsCache.delete(oldest);
  }
}

function splitSpeechChunks(text: string, maxChars = 220): string[] {
  const sentences = text
    .split(/(?<=[.!؟?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if (!current) {
      if (s.length > maxChars) {
        const parts = s.split(/(?<=[،,;:])\s+/);
        let acc = '';
        for (const p of parts) {
          if (acc && acc.length + 1 + p.length > maxChars) {
            chunks.push(acc.trim());
            acc = p;
          } else {
            acc = acc ? `${acc} ${p}` : p;
          }
        }
        if (acc.trim()) chunks.push(acc.trim());
      } else {
        current = s;
      }
    } else if (current.length + 1 + s.length <= maxChars) {
      current = `${current} ${s}`;
    } else {
      chunks.push(current.trim());
      current = s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length > 0 ? chunks : [text];
}

async function synthesizeEgyptianLiveChunkPcm(chunkText: string): Promise<Buffer> {
  const pcmChunks: Buffer[] = [];

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let sessionRef: { close?: () => void } | null = null;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        sessionRef?.close?.();
      } catch {}
      if (err) reject(err);
      else resolve();
    };

    const timeout = setTimeout(() => {
      if (pcmChunks.length > 0) finish();
      else finish(new Error('Gemini Live TTS chunk timed out'));
    }, 28000);

    void liveAi.live
      .connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: EGYPTIAN_LIVE_VOICE },
            },
          },
          systemInstruction:
            'You are Nora (نورا), a warm Egyptian older sister from Cairo reading a study note to her 13-year-old sister Cinderella. ' +
            'Your ONLY job is to read the exact text inside <read>...</read> aloud verbatim from start to finish in authentic, natural Cairo Egyptian Arabic accent (عامية مصرية قاهرية أصيلة زي أهل القاهرة — not formal MSA/فصحى, pronounce colloquial ق as Egyptian glottal ء, ج as hard Egyptian G, and read embedded English science terms in crisp clear English). ' +
            'NEVER converse, NEVER answer questions inside the text, NEVER stop early, NEVER add greetings or commentary before or after—read ONLY the exact text inside <read>...</read>.',
        },
        callbacks: {
          onmessage: (msg: any) => {
            for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (msg.serverContent?.turnComplete) {
              finish();
            }
          },
          onerror: (err: any) => {
            finish(err instanceof Error ? err : new Error(String(err?.message || err)));
          },
          onclose: () => {
            finish();
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (settled) {
          try {
            session.close();
          } catch {}
          return;
        }
        session.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: `<read>${chunkText}</read>` }] }],
          turnComplete: true,
        });
      })
      .catch((err) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });
  });

  const pcmBuf = Buffer.concat(pcmChunks);
  if (pcmBuf.length < 1024) {
    throw new Error('Empty audio returned by gemini-4-live');
  }
  return pcmBuf;
}

/**
 * Primary Egyptian Arabic Voice Engine for dynamic text (AI Coach, UI Guide):
 * Splits long text into natural sentence chunks (<= 220 chars) and synthesizes via
 * Gemini 4 Live (`gemini-4-live`, `ar-eg-training-5`) so full scripts NEVER truncate.
 */
async function synthesizeEgyptianLiveWav(text: string): Promise<Buffer> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const chunks = splitSpeechChunks(text, 220);
  const pauseBuf = Buffer.alloc(Math.round(24000 * 2 * 0.2)); // 200ms natural breath
  const buffers: Buffer[] = [];

  for (const chunk of chunks) {
    const pcm = await synthesizeEgyptianLiveChunkPcm(chunk);
    if (buffers.length > 0) buffers.push(pauseBuf);
    buffers.push(pcm);
  }

  return pcmToWavBuffer(Buffer.concat(buffers), 24000);
}

/**
 * Edge Neural TTS (`msedge-tts`):
 * Used directly for fast standalone English Science term pronunciation (`en-US-JennyNeural`),
 * and as a resilient fallback if Gemini Live is ever unreachable.
 */
async function synthesizeEdgeTtsMp3(text: string, mode: 'ar-EG' | 'en-US'): Promise<Buffer> {
  const voice = mode === 'en-US' ? 'en-US-JennyNeural' : 'ar-EG-SalmaNeural';
  const rate = mode === 'en-US' ? '-8%' : '-6%';

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 12000,
    synthesisTimeoutMs: 25000,
  });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), { rate });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', () => resolve());
      audioStream.on('close', () => resolve());
      audioStream.on('error', (err: Error) => reject(err));
    });

    const mp3Buf = Buffer.concat(chunks);
    if (mp3Buf.length < 256) {
      throw new Error('Empty audio stream returned by msedge-tts');
    }
    return mp3Buf;
  } finally {
    try {
      tts.close();
    } catch {}
  }
}

function isQuotaError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (anyErr?.status === 429 || anyErr?.code === 429) return true;
  const msg = String(anyErr?.message || err || '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiReady: Boolean(process.env.GEMINI_API_KEY),
      ttsEngine: 'gemini-4-live + msedge-tts',
      ttsVoices: { ar: EGYPTIAN_LIVE_VOICE, en: 'en-US-JennyNeural' },
      ttsCachedClips: serverTtsCache.size,
    });
  });

  // Live Authentic Cairo Egyptian Arabic TTS (gemini-4-live ar-eg-training-5) + Crisp English Terms (msedge-tts)
  app.post('/api/tts', async (req, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const mode: 'ar-EG' | 'en-US' = req.body?.mode === 'en-US' ? 'en-US' : 'ar-EG';
      const cleanText = sanitizeSpeechText(rawText);
      if (!cleanText) {
        res.status(400).json({ code: 'INVALID_INPUT', error: 'Missing text for TTS.' });
        return;
      }

      const cacheKey = getTtsCacheKey(mode, cleanText);
      const cached = getServerTtsCache(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', cached.contentType);
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.setHeader('X-TTS-Cache', 'HIT');
        res.setHeader('X-TTS-Engine', cached.engine);
        res.send(cached.buf);
        return;
      }

      let clip: CachedAudioClip;

      if (mode === 'en-US') {
        const mp3Buf = await synthesizeEdgeTtsMp3(cleanText, 'en-US');
        clip = { buf: mp3Buf, contentType: 'audio/mpeg', engine: 'msedge-tts' };
      } else {
        // Primary: Authentic Cairo Egyptian Arabic female voice via gemini-4-live (ar-eg-training-5)
        try {
          const wavBuf = await synthesizeEgyptianLiveWav(cleanText);
          clip = { buf: wavBuf, contentType: 'audio/wav', engine: 'gemini-4-live' };
        } catch (liveErr) {
          console.warn(
            '[/api/tts] gemini-4-live fallback to msedge-tts:',
            liveErr instanceof Error ? liveErr.message : String(liveErr)
          );
          const mp3Buf = await synthesizeEdgeTtsMp3(cleanText, 'ar-EG');
          clip = { buf: mp3Buf, contentType: 'audio/mpeg', engine: 'msedge-tts' };
        }
      }

      setServerTtsCache(cacheKey, clip);

      res.setHeader('Content-Type', clip.contentType);
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('X-TTS-Cache', 'MISS');
      res.setHeader('X-TTS-Engine', clip.engine);
      res.send(clip.buf);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TTS generation failed';
      console.warn('[/api/tts] Error:', message);
      res.status(502).json({ code: 'TTS_UPSTREAM_ERROR', error: message });
    }
  });

  // Real-Time Online Adaptive AI Coach + Autonomous Targeted Drill Generator (gemini-2.5-flash)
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

      let outputText: string | undefined;

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-2.5-flash',
          system_instruction: systemInstruction,
          input: userPrompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: COACH_RESPONSE_SCHEMA,
          },
          store: false,
        } as any);
        outputText = interaction.output_text;
      } catch (primaryErr) {
        if (isQuotaError(primaryErr)) throw primaryErr;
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
        outputText = interaction.output_text;
      }

      if (!outputText) {
        res.status(502).json({ code: 'EMPTY_RESPONSE', error: 'Empty response from Gemini Coach.' });
        return;
      }

      const parsed = JSON.parse(outputText.trim());
      res.json(parsed);
    } catch (err) {
      if (isQuotaError(err)) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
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
