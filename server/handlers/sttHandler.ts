/**
 * Shared Framework-Agnostic Speech-to-Text Handler (`sttHandler.ts`)
 * - Powers the `🎤 Speak` voice-dictation option alongside manual typing on essay/open-ended questions
 * - Uses Groq's free `whisper-large-v3-turbo` (`GROQ_API_KEY` already live on Vercel fra1)
 * - Accepts compact base64 audio from MediaRecorder (WebM/MP4/OGG/WAV) with strict size & timeout guards
 * - Applies curriculum terminology prompt hints so Prep 1 English/Arabic terms transcribe accurately
 */

export interface SttHandlerResult {
  status: number;
  json: Record<string, unknown>;
}

const MAX_AUDIO_BYTES = 3 * 1024 * 1024; // 3 MB safety ceiling (~20s mobile recording is ~80 KB)

function pickExtensionAndMime(rawMime: string): { ext: string; mime: string } {
  const lower = (rawMime || '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) {
    return { ext: 'm4a', mime: 'audio/mp4' };
  }
  if (lower.includes('ogg') || lower.includes('opus')) {
    return { ext: 'ogg', mime: 'audio/ogg' };
  }
  if (lower.includes('wav')) {
    return { ext: 'wav', mime: 'audio/wav' };
  }
  if (lower.includes('mpeg') || lower.includes('mp3')) {
    return { ext: 'mp3', mime: 'audio/mpeg' };
  }
  return { ext: 'webm', mime: 'audio/webm' };
}

export function getSttHealthInfo(): Record<string, unknown> {
  return {
    sttReady: Boolean(process.env.GROQ_API_KEY?.trim()),
    sttModel: process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo',
  };
}

export async function handleSttRequest(body: unknown): Promise<SttHandlerResult> {
  try {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      return {
        status: 503,
        json: { code: 'STT_NOT_CONFIGURED', error: 'GROQ_API_KEY is not configured.' },
      };
    }

    const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const rawBase64 = typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : '';
    if (!rawBase64) {
      return {
        status: 400,
        json: { code: 'INVALID_INPUT', error: 'Missing audioBase64 payload.' },
      };
    }

    // Strip optional data URL prefix (e.g. "data:audio/webm;base64,...")
    const cleanBase64 = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
    const audioBuf = Buffer.from(cleanBase64, 'base64');

    if (audioBuf.length < 400) {
      return {
        status: 400,
        json: { code: 'AUDIO_TOO_SHORT', error: 'Recording was too short.' },
      };
    }
    if (audioBuf.length > MAX_AUDIO_BYTES) {
      return {
        status: 413,
        json: { code: 'AUDIO_TOO_LARGE', error: 'Recording exceeds 3 MB limit.' },
      };
    }

    const { ext, mime } = pickExtensionAndMime(typeof payload.mimeType === 'string' ? payload.mimeType : '');
    const language = payload.language === 'ar' ? 'ar' : 'en';
    const promptHint =
      typeof payload.promptHint === 'string' && payload.promptHint.trim()
        ? payload.promptHint.trim().slice(0, 220)
        : language === 'en'
          ? 'Prep 1 Science terms: atom, nucleus, proton, neutron, electron, isotopes, periodic table, valency, calcium carbonate, ebonite, gravitational, magnetic, prokaryotic, eukaryotic, chloroplast, solar system, lunar eclipse.'
          : 'مصطلحات منهج الصف الأول الإعدادي المصري.';

    const model = process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo';

    const form = new FormData();
    form.append('file', new Blob([audioBuf], { type: mime }), `answer.${ext}`);
    form.append('model', model);
    form.append('language', language);
    form.append('prompt', promptHint);
    form.append('temperature', '0');
    form.append('response_format', 'verbose_json');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);

    try {
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: form,
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[/api/stt] Groq HTTP ${res.status}:`, errText.slice(0, 200));
        return {
          status: res.status === 429 ? 429 : 502,
          json: { code: 'STT_UPSTREAM_ERROR', error: `Transcription service returned ${res.status}` },
        };
      }

      const data = (await res.json()) as {
        text?: string;
        segments?: Array<{ text?: string; no_speech_prob?: number }>;
      };
      const WHISPER_HALLUCINATION_RE =
        /^(thank you( for watching)?|thanks for watching|subscribe|please subscribe|subtitles by|amara\.org|you)\.?$/i;

      let text = '';
      if (Array.isArray(data.segments) && data.segments.length > 0) {
        text = data.segments
          .filter((seg) => (seg.no_speech_prob ?? 0) < 0.6)
          .map((seg) => (seg.text || '').trim())
          .filter((s) => s.length > 0 && !WHISPER_HALLUCINATION_RE.test(s))
          .join(' ')
          .trim();
      } else {
        const raw = (data.text || '').trim();
        text = WHISPER_HALLUCINATION_RE.test(raw) ? '' : raw;
      }

      return {
        status: 200,
        json: { ok: true, text, model },
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Speech transcription failed';
    console.warn('[/api/stt] Error:', message);
    return {
      status: 502,
      json: { code: 'STT_ERROR', error: message },
    };
  }
}
