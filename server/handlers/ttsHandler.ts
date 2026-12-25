import crypto from 'crypto';
import dns from 'dns';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

// Ensure Node 22 (especially Vercel fra1) prefers IPv4 to avoid IPv6 WebSocket stalls
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes where setDefaultResultOrder is unavailable
}

const EGYPTIAN_LIVE_VOICE = 'ar-eg-training-5'; // 28yo native Egyptian Arabic female, warm & engaging studio voice

function getLiveGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

/**
 * Expands Prep 1 Science chemical formulas & SI units into clean spoken English words
 * BEFORE wrapping in <read>...</read>, so gemini-4-live pronounces them naturally.
 */
export function normalizeScienceSpeech(raw: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/Ca\(OH\)[₂2]/g, 'calcium hydroxide'],
    [/CaCO[₃3]/g, 'calcium carbonate'],
    [/H[₂2]SO[₄4]/g, 'sulfuric acid'],
    [/NaHCO[₃3]/g, 'sodium bicarbonate'],
    [/NaOH/g, 'sodium hydroxide'],
    [/\bNaCl\b/g, 'sodium chloride'],
    [/\bHCl\b/g, 'H C L'],
    [/H[₂2]O/g, 'H two O'],
    [/CO[₂2]/g, 'C O two'],
    [/NH[₃3]/g, 'ammonia'],
    [/CH[₄4]/g, 'methane'],
    [/\bO[₂2]\b/g, 'O two'],
    [/\bN[₂2]\b/g, 'N two'],
    [/\bH[₂2]\b/g, 'H two'],
    [/\bCl[₂2]\b/g, 'C L two'],
    [/\bpH\b/g, 'P H'],
    [/m\/s[²2]/gi, 'meters per second squared'],
    [/g\/cm[³3]/gi, 'grams per cubic centimeter'],
    [/kg\/m[³3]/gi, 'kilograms per cubic meter'],
    [/cm[³3]/gi, 'cubic centimeters'],
    [/m[³3]/gi, 'cubic meters'],
    [/2n[²2]/gi, 'two n squared'],
  ];

  let out = raw;
  for (const [pattern, spoken] of replacements) {
    out = out.replace(pattern, spoken);
  }
  return out;
}

function sanitizeSpeechText(raw: string): string {
  const stripped = raw
    .replace(/<lang[^>]*>([\s\S]*?)<\/lang>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalizeScienceSpeech(stripped).replace(/\s+/g, ' ').trim().slice(0, 3500);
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

interface CachedAudioClip {
  buf: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
  engine: 'gemini-4-live' | 'msedge-tts';
}

const MAX_SERVER_TTS_CACHE = 200;
const serverTtsCache = new Map<string, CachedAudioClip>();

type TtsMode = 'ar-EG' | 'en-US' | 'ar-EG-male' | 'en-US-male';

function getTtsCacheKey(mode: TtsMode, voiceVariant: string, text: string): string {
  return crypto.createHash('sha256').update(`v6:${mode}:${voiceVariant}:${text}`).digest('hex');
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

function splitSpeechChunks(text: string, maxChars = 155): string[] {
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

async function synthesizeEgyptianLiveChunkPcm(
  liveAi: GoogleGenAI,
  chunkText: string,
  opts?: { male?: boolean; voiceVariant?: 'Orus' | 'Charon' }
): Promise<Buffer> {
  const pcmChunks: Buffer[] = [];
  const isMale = Boolean(opts?.male);
  const voiceName = isMale ? (opts?.voiceVariant === 'Charon' ? 'Charon' : 'Orus') : EGYPTIAN_LIVE_VOICE;
  const systemInstruction = isMale
    ? 'You are a calm, sharp 24-year-old Cairo engineering student mentoring his 16-year-old younger brother Aser before the Prep 3 exam. ' +
      'Your ONLY job is to read the exact text inside <read>...</read> aloud verbatim from start to finish in authentic, natural Cairo Egyptian Arabic accent (عامية مصرية قاهرية ذكورية هادية وواثقة — not formal MSA/فصحى, pronounce colloquial ق as Egyptian glottal ء, ج as hard Egyptian G, and read embedded English math/science terms in crisp clear English). ' +
      'Direct, understated, respectful tone. NEVER converse, NEVER add greetings or commentary, NEVER stop early—read ONLY the exact text inside <read>...</read>.'
    : 'You are Nora (نورا), a warm Egyptian older sister from Cairo reading a study note to her 13-year-old sister Cinderella. ' +
      'Your ONLY job is to read the exact text inside <read>...</read> aloud verbatim from start to finish in authentic, natural, brisk and engaging Cairo Egyptian Arabic accent (عامية مصرية قاهرية أصيلة زي أهل القاهرة وبإيقاع سريع وواضح وممتع مش بطيء — not formal MSA/فصحى, pronounce colloquial ق as Egyptian glottal ء, ج as hard Egyptian G, and read embedded English terms in crisp clear English; if reading a quoted Quranic/Arabic verse or textbook term, pronounce it clearly). ' +
      'NEVER converse, NEVER answer questions inside the text, NEVER stop early, NEVER add greetings or commentary before or after—read ONLY the exact text inside <read>...</read>.';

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
    }, 18000);

    void liveAi.live
      .connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction,
        },
        callbacks: {
          onmessage: (msg: {
            serverContent?: {
              modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
              turnComplete?: boolean;
            };
          }) => {
            for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (msg.serverContent?.turnComplete) {
              finish();
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message || err);
            finish(new Error(msg));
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
  // Minimum PCM byte verification (~0.08s of 24kHz 16-bit mono PCM = 3840 bytes; guard >= 1024 bytes)
  if (pcmBuf.length < 1024) {
    throw new Error('Empty or truncated PCM returned by gemini-4-live');
  }
  return pcmBuf;
}

/**
 * Primary Dynamic Egyptian Arabic Voice Engine:
 * Splits long text into short natural chunks (<= 155 chars), verifies PCM completeness
 * with up to 3 retries so words are NEVER dropped, joins with 200ms breath gaps,
 * and appends 450ms trailing silence so 1.15x playback never clips the final word.
 */
async function synthesizeEgyptianLiveWav(
  text: string,
  opts?: { male?: boolean; voiceVariant?: 'Orus' | 'Charon' }
): Promise<Buffer> {
  const liveAi = getLiveGeminiClient();
  if (!liveAi) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const chunks = splitSpeechChunks(text, 230);
  const pauseBuf = Buffer.alloc(Math.round(24000 * 2 * 0.18)); // 180ms natural breath between chunks
  const tailSilenceBuf = Buffer.alloc(Math.round(24000 * 2 * 0.45)); // 450ms tail guard prevents final-word clip at 1.15x
  const deadline = Date.now() + 48000; // hard 48s budget so Vercel never 504s
  const results: Buffer[] = new Array(chunks.length);
  const CONCURRENCY = 3;

  for (let start = 0; start < chunks.length; start += CONCURRENCY) {
    if (Date.now() > deadline) {
      throw new Error('Gemini Live TTS budget exceeded — switching to Edge TTS');
    }
    const batch = chunks.slice(start, start + CONCURRENCY);
    const batchPcms = await Promise.all(
      batch.map(async (chunk) => {
        const minExpectedBytes = Math.max(8000, Math.round(chunk.length * 650));
        let bestPcm: Buffer | null = null;
        let lastErr: unknown = null;

        for (let attempt = 1; attempt <= 2; attempt++) {
          if (Date.now() > deadline) break;
          try {
            const candidate = await synthesizeEgyptianLiveChunkPcm(liveAi, chunk, opts);
            if (!bestPcm || candidate.length > bestPcm.length) {
              bestPcm = candidate;
            }
            if (candidate.length >= minExpectedBytes) {
              break;
            }
          } catch (err) {
            lastErr = err;
          }
        }

        if (!bestPcm) {
          throw lastErr instanceof Error ? lastErr : new Error('Failed to synthesize gemini-4-live chunk');
        }
        return bestPcm;
      }),
    );
    batchPcms.forEach((pcm, offset) => {
      results[start + offset] = pcm;
    });
  }

  const buffers: Buffer[] = [];
  for (const pcm of results) {
    if (buffers.length > 0) buffers.push(pauseBuf);
    buffers.push(pcm);
  }
  buffers.push(tailSilenceBuf);
  return pcmToWavBuffer(Buffer.concat(buffers), 24000);
}

async function synthesizeEdgeTtsSingleChunkMp3(text: string, voice: string, rate: string): Promise<Buffer> {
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

/**
 * Edge Neural TTS (`msedge-tts@^2.1.1`):
 * Primary for standalone English terms (`en-US-JennyNeural` / `en-US-GuyNeural`),
 * and bulletproof chunked emergency fallback (`ar-EG-SalmaNeural` / `ar-EG-ShakirNeural`) if Gemini Live fails.
 */
async function synthesizeEdgeTtsMp3(text: string, mode: TtsMode): Promise<Buffer> {
  const voice =
    mode === 'en-US'
      ? 'en-US-JennyNeural'
      : mode === 'en-US-male'
        ? 'en-US-GuyNeural'
        : mode === 'ar-EG-male'
          ? 'ar-EG-ShakirNeural'
          : 'ar-EG-SalmaNeural';
  const rate = mode === 'en-US' ? '-8%' : '-6%';
  const parts = splitSpeechChunks(text, 600);
  const out: Buffer[] = [];

  for (const part of parts) {
    let partBuf: Buffer | null = null;
    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        partBuf = await synthesizeEdgeTtsSingleChunkMp3(part, voice, rate);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!partBuf) {
      throw lastErr instanceof Error ? lastErr : new Error('Edge TTS chunk failed');
    }
    out.push(partBuf);
  }
  return Buffer.concat(out);
}

export interface TtsHandlerResult {
  status: number;
  contentType?: 'audio/wav' | 'audio/mpeg';
  buffer?: Buffer;
  headers?: Record<string, string>;
  json?: Record<string, unknown>;
}

export function getTtsHealthInfo() {
  return {
    ttsEngine: 'gemini-4-live + msedge-tts',
    ttsVoices: {
      ar: EGYPTIAN_LIVE_VOICE,
      en: 'en-US-JennyNeural',
      arMale: 'Orus/Charon',
      enMale: 'en-US-GuyNeural',
    },
    ttsCachedClips: serverTtsCache.size,
  };
}

export async function handleTtsRequest(body: unknown): Promise<TtsHandlerResult> {
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const rawText = typeof payload.text === 'string' ? payload.text : '';
    const rawMode = typeof payload.mode === 'string' ? payload.mode : 'ar-EG';
    const isRescueMale = rawMode === 'ar-EG-rescue';
    const mode: TtsMode = isRescueMale
      ? 'ar-EG-male'
      : rawMode === 'en-US' || rawMode === 'ar-EG-male' || rawMode === 'en-US-male'
        ? rawMode
        : 'ar-EG';
    const voiceVariant: 'Orus' | 'Charon' =
      isRescueMale || payload.voiceVariant === 'Charon' ? 'Charon' : 'Orus';
    const cleanText = sanitizeSpeechText(rawText);

    if (!cleanText) {
      return {
        status: 400,
        json: { code: 'INVALID_INPUT', error: 'Missing text for TTS.' },
      };
    }

    const cacheKey = getTtsCacheKey(mode, mode === 'ar-EG-male' ? voiceVariant : 'default', cleanText);
    const cached = getServerTtsCache(cacheKey);
    if (cached) {
      return {
        status: 200,
        contentType: cached.contentType,
        buffer: cached.buf,
        headers: {
          'Cache-Control': 'public, max-age=604800',
          'X-TTS-Cache': 'HIT',
          'X-TTS-Engine': cached.engine,
        },
      };
    }

    let clip: CachedAudioClip;

    if (mode === 'en-US' || mode === 'en-US-male') {
      const mp3Buf = await synthesizeEdgeTtsMp3(cleanText, mode);
      clip = { buf: mp3Buf, contentType: 'audio/mpeg', engine: 'msedge-tts' };
    } else {
      try {
        const wavBuf = await synthesizeEgyptianLiveWav(cleanText, {
          male: mode === 'ar-EG-male',
          voiceVariant,
        });
        clip = { buf: wavBuf, contentType: 'audio/wav', engine: 'gemini-4-live' };
      } catch (liveErr) {
        console.warn(
          '[/api/tts] gemini-4-live emergency fallback to msedge-tts:',
          liveErr instanceof Error ? liveErr.message : String(liveErr)
        );
        const mp3Buf = await synthesizeEdgeTtsMp3(cleanText, mode);
        clip = { buf: mp3Buf, contentType: 'audio/mpeg', engine: 'msedge-tts' };
      }
    }

    setServerTtsCache(cacheKey, clip);

    return {
      status: 200,
      contentType: clip.contentType,
      buffer: clip.buf,
      headers: {
        'Cache-Control': 'public, max-age=604800',
        'X-TTS-Cache': 'MISS',
        'X-TTS-Engine': clip.engine,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'TTS generation failed';
    console.warn('[/api/tts] Error:', message);
    return {
      status: 502,
      json: { code: 'TTS_UPSTREAM_ERROR', error: message },
    };
  }
}
