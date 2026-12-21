import type { CoachPhraseBank, RichSpan } from '../types';
import { sfxEngine } from './sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * Unlimited Live Egyptian Arabic Neural TTS AudioArbitrator
 * Priority: Deep Explanation Audio > UI Guide > Proactive Egyptian Arabic Voice Coach
 * - Synthesizes natural Cairo Egyptian female speech (ar-EG-SalmaNeural) and English terms
 *   (en-US-JennyNeural) on demand via /api/tts (msedge-tts, audio/mpeg)
 * - Accepts & caches audio/mpeg and audio/wav Blobs in browser Cache Storage (`cinderella-tts-v2`)
 *   so any replayed card, guide, coach line, or term plays instantly (0ms) and works offline
 * - Exposes `isLoading` for a clean spinner on `Listen` buttons while fetching
 * - Falls back cleanly to Synchronized Egyptian Arabic Rich Transcript Card if offline
 */

export type AudioChannel = 'deep' | 'guide' | 'coach';
export type AudioPlaybackMode = 'static-m4a' | 'live-tts' | 'transcript' | null;

export interface ActiveAudioState {
  channel: AudioChannel | null;
  captionAr: string | null;
  transcriptSpans?: RichSpan[];
  isLoading: boolean;
  isPlaying: boolean;
  isTranscriptFallback: boolean;
  playbackMode: AudioPlaybackMode;
  progress: number; // 0..1
}

type AudioListener = (state: ActiveAudioState) => void;

const STATIC_AUDIO_CACHE_NAME = 'cinderella-audio-v4';
const TTS_CACHE_NAME = 'cinderella-tts-v3';

function hashTextKey(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}-${input.length}`;
}

function getCacheUrl(text: string, mode: 'ar-EG' | 'en-US'): string {
  const key = hashTextKey(`${mode}:${text.trim()}`);
  try {
    return new URL(`./__tts_cache_v3__/${key}.audio`, window.location.href).href;
  } catch {
    return `/__tts_cache_v3__/${key}.audio`;
  }
}

class AudioArbitrator {
  private audioEl: HTMLAudioElement | null = null;
  private state: ActiveAudioState = {
    channel: null,
    captionAr: null,
    isLoading: false,
    isPlaying: false,
    isTranscriptFallback: false,
    playbackMode: null,
    progress: 0,
  };
  private listeners = new Set<AudioListener>();
  private phraseBank: CoachPhraseBank | null = null;
  private recentPhraseIds: string[] = [];
  private lastCoachSpokeAt = 0;
  private sprintUtterances = 0;
  private cardOpenedAt = Date.now();
  private lastErrorClass: string | null = null;
  private sessionCount = 1;
  private muted = false;
  private examMode = false;
  private typingActive = false;
  private captionTimer: number | null = null;
  private fallbackTimer: number | null = null;
  private currentBlobUrl: string | null = null;
  private activeFetchAbort: AbortController | null = null;
  private playToken = 0;

  public setPackBasePath(_basePath: string): void {
    // Live on-demand TTS uses /api/tts + browser Cache Storage (cinderella-tts-v2)
  }

  public unlock(): void {
    sfxEngine.unlock();
    this.getAudioElement();
  }

  public subscribe(fn: AudioListener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const l of this.listeners) {
      l({ ...this.state });
    }
  }

  public setPhraseBank(bank: CoachPhraseBank): void {
    this.phraseBank = bank;
  }

  public setSessionCount(count: number): void {
    this.sessionCount = Math.max(1, count);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.state.channel === 'coach') {
      this.stopAll();
    }
  }

  public setExamMode(active: boolean): void {
    this.examMode = active;
    if (active) {
      this.stopAll();
    }
  }

  public setTypingActive(active: boolean): void {
    this.typingActive = active;
    if (active && this.state.channel === 'coach') {
      this.bargeIn();
    }
  }

  public notifyCardEntered(): void {
    this.cardOpenedAt = Date.now();
  }

  public resetSprintCounter(): void {
    this.sprintUtterances = 0;
    this.lastErrorClass = null;
  }

  public bargeIn(): void {
    if (this.state.channel === 'coach') {
      this.stopAll();
    }
  }

  public stopAll(): void {
    this.playToken += 1;
    if (this.activeFetchAbort) {
      try {
        this.activeFetchAbort.abort();
      } catch {}
      this.activeFetchAbort = null;
    }
    if (this.captionTimer) window.clearTimeout(this.captionTimer);
    if (this.fallbackTimer) window.clearTimeout(this.fallbackTimer);
    this.captionTimer = null;
    this.fallbackTimer = null;

    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
      } catch {}
    }
    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
      this.currentBlobUrl = null;
    }

    sfxEngine.setVoiceDucking(false);
    safeCommitGate.releaseLock('DEEP_AUDIO_ACTIVE');

    this.state = {
      channel: null,
      captionAr: null,
      transcriptSpans: undefined,
      isLoading: false,
      isPlaying: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();
  }

  private getAudioElement(): HTMLAudioElement {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
    }
    return this.audioEl;
  }

  /**
   * Hybrid Step 1 — Pre-recorded static Egyptian Arabic lesson audio (.m4a):
   * Instant 0ms playback from Cache Storage (`cinderella-audio-v4`) or static asset fetch.
   */
  private async resolveStaticAudioUrl(src: string, token: number): Promise<string | null> {
    if (!src) return null;
    const absUrl = (() => {
      try {
        return new URL(src, window.location.href).href;
      } catch {
        return src;
      }
    })();

    // 1) Check Cache Storage first (works 100% offline)
    if ('caches' in window) {
      try {
        const cache = await caches.open(STATIC_AUDIO_CACHE_NAME);
        const hit = (await cache.match(absUrl)) || (await cache.match(src));
        if (hit && hit.ok) {
          const ct = (hit.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('text/html')) {
            const blob = await hit.blob();
            if (blob.size > 4096) {
              if (this.playToken !== token) return null;
              this.currentBlobUrl = URL.createObjectURL(blob);
              return this.currentBlobUrl;
            }
          }
        }
      } catch {}
    }

    // 2) Fetch bundled static .m4a file and cache it permanently for offline replay
    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(absUrl, { signal: controller.signal });
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      if (this.playToken !== token) return null;
      if (!res.ok) return null;

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) return null;

      const blob = await res.blob();
      if (blob.size <= 4096) return null;

      if ('caches' in window) {
        try {
          const cache = await caches.open(STATIC_AUDIO_CACHE_NAME);
          await cache.put(
            absUrl,
            new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mp4' } })
          );
        } catch {}
      }

      if (this.playToken !== token) return null;
      this.currentBlobUrl = URL.createObjectURL(blob);
      return this.currentBlobUrl;
    } catch {
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      return null;
    }
  }

  /**
   * 2-step Live TTS Resolver with instant 0ms Cache Storage replay (`cinderella-tts-v3`):
   * 1) Browser Cache Storage (`cinderella-tts-v3`) -> instant 0ms Blob URL (works offline!)
   * 2) Online `POST /api/tts` (gemini-4-live / msedge-tts) -> caches Blob & returns Blob URL
   */
  private async resolveLiveTtsUrl(
    text: string,
    mode: 'ar-EG' | 'en-US',
    token: number,
    opts?: { cacheOnly?: boolean }
  ): Promise<string | null> {
    const clean = text.trim();
    if (!clean) return null;

    const cacheUrl = getCacheUrl(clean, mode);

    // Step 1: Instant 0ms replay from browser Cache Storage (works offline)
    if ('caches' in window) {
      try {
        const cache = await caches.open(TTS_CACHE_NAME);
        const hit = await cache.match(cacheUrl);
        if (hit && hit.ok) {
          const blob = await hit.blob();
          if (blob.size > 256) {
            if (this.playToken !== token) return null;
            this.currentBlobUrl = URL.createObjectURL(blob);
            return this.currentBlobUrl;
          }
        }
      } catch {}
    }

    if (opts?.cacheOnly || !navigator.onLine) {
      return null;
    }

    // Step 2: Live Neural TTS via server endpoint (/api/tts -> gemini-4-live ar-eg-training-5 / msedge-tts)
    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const timer = window.setTimeout(() => controller.abort(), 35000);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean, mode }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      if (this.playToken !== token) return null;

      if (!res.ok) return null;
      const rawCt = (res.headers.get('content-type') || '').toLowerCase();
      const isSupportedAudio =
        rawCt.includes('audio/mpeg') ||
        rawCt.includes('audio/wav') ||
        rawCt.includes('audio/') ||
        rawCt.includes('octet-stream');
      if (!isSupportedAudio) return null;

      const mimeType = rawCt.includes('audio/wav') ? 'audio/wav' : 'audio/mpeg';
      const rawBlob = await res.blob();
      if (rawBlob.size <= 256) return null;

      const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mimeType });

      // Persist in browser Cache Storage (`cinderella-tts-v2`) for instant 0ms & offline replay
      if ('caches' in window) {
        try {
          const cache = await caches.open(TTS_CACHE_NAME);
          const cacheResp = new Response(typedBlob, {
            headers: { 'Content-Type': typedBlob.type || mimeType },
          });
          await cache.put(cacheUrl, cacheResp);
        } catch {}
      }

      if (this.playToken !== token) return null;
      this.currentBlobUrl = URL.createObjectURL(typedBlob);
      return this.currentBlobUrl;
    } catch {
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      return null;
    }
  }

  public async playDeepExplanation(params: {
    src?: string;
    durationSec: number;
    captionAr: string;
    speechAr?: string;
    transcript: RichSpan[];
  }): Promise<void> {
    this.unlock();
    this.stopAll();
    const token = this.playToken;
    safeCommitGate.acquireLock('DEEP_AUDIO_ACTIVE');
    sfxEngine.setVoiceDucking(true);

    const speechText = (params.speechAr || params.captionAr || '').trim();

    this.state = {
      channel: 'deep',
      captionAr: params.captionAr,
      transcriptSpans: params.transcript,
      isLoading: true,
      isPlaying: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    let url: string | null = null;
    let modeUsed: AudioPlaybackMode = null;

    // Hybrid Step 1: Instant pre-recorded Cairo Egyptian Arabic lesson file (.m4a)
    if (params.src) {
      url = await this.resolveStaticAudioUrl(params.src, token);
      if (this.playToken !== token) return;
      if (url) modeUsed = 'static-m4a';
    }

    // Hybrid Step 2: Live online Cairo Egyptian TTS fallback (sentence-chunked, never truncates)
    if (!url) {
      url = await this.resolveLiveTtsUrl(speechText, 'ar-EG', token);
      if (this.playToken !== token) return;
      if (url) modeUsed = 'live-tts';
    }

    if (url && modeUsed) {
      const el = this.getAudioElement();
      el.src = url;
      this.state = {
        channel: 'deep',
        captionAr: params.captionAr,
        transcriptSpans: params.transcript,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: modeUsed,
        progress: 0,
      };
      this.emit();

      el.ontimeupdate = () => {
        if (this.playToken !== token) return;
        if (el.duration > 0) {
          this.state = { ...this.state, progress: Math.min(1, el.currentTime / el.duration) };
          this.emit();
        }
      };
      el.onended = () => {
        if (this.playToken === token) this.stopAll();
      };
      el.onerror = () => {
        this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec);
      };

      try {
        await el.play();
        return;
      } catch {
        // Fall through cleanly to transcript card
      }
    }

    this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec);
  }

  private activateTranscriptFallback(
    token: number,
    channel: AudioChannel,
    captionAr: string,
    transcript: RichSpan[] | undefined,
    durationSec: number
  ): void {
    if (this.playToken !== token) return;
    this.state = {
      channel,
      captionAr,
      transcriptSpans: transcript,
      isLoading: false,
      isPlaying: true,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
      progress: 0,
    };
    this.emit();

    const start = performance.now();
    const totalMs = Math.max(4000, Math.min(25000, durationSec * 500));
    const step = () => {
      if (this.playToken !== token || !this.state.isPlaying || !this.state.isTranscriptFallback) return;
      const pct = Math.min(1, (performance.now() - start) / totalMs);
      this.state = { ...this.state, progress: pct };
      this.emit();
      if (pct < 1) {
        this.fallbackTimer = window.setTimeout(step, 180);
      } else {
        this.stopAll();
      }
    };
    this.fallbackTimer = window.setTimeout(step, 180);
  }

  public async playGuideLine(textAr: string, _audioSrc?: string): Promise<void> {
    if (this.state.channel === 'deep') return;
    this.unlock();
    this.stopAll();
    const token = this.playToken;
    sfxEngine.setVoiceDucking(true);

    this.state = {
      channel: 'guide',
      captionAr: textAr,
      isLoading: true,
      isPlaying: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    const url = await this.resolveLiveTtsUrl(textAr, 'ar-EG', token);
    if (this.playToken !== token) return;

    if (url) {
      this.state = {
        channel: 'guide',
        captionAr: textAr,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'live-tts',
        progress: 0,
      };
      this.emit();
      const el = this.getAudioElement();
      el.src = url;
      el.onended = () => {
        if (this.playToken === token) this.stopAll();
      };
      el.onerror = () => this.scheduleCaptionClear(3200);
      try {
        await el.play();
        return;
      } catch {}
    }

    this.state = {
      channel: 'guide',
      captionAr: textAr,
      isLoading: false,
      isPlaying: true,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
      progress: 0,
    };
    this.emit();
    this.scheduleCaptionClear(3800);
  }

  public async speakTextAr(textAr: string): Promise<void> {
    if (this.examMode) return;
    await this.playGuideLine(textAr);
  }

  public async coachSay(
    phraseKey: string,
    opts?: { force?: boolean; eventKind?: 'stage' | 'error' | 'detour' | 'return' | 'sprint'; errorClass?: string }
  ): Promise<boolean> {
    if (this.examMode || this.muted || this.typingActive) return false;
    if (this.state.channel === 'deep' || this.state.channel === 'guide') return false;

    const now = Date.now();
    const force = Boolean(opts?.force);

    if (!force) {
      if (now - this.cardOpenedAt < 3000) return false;
      if (now - this.lastCoachSpokeAt < 30_000) return false;
      if (this.sprintUtterances >= 6) return false;
      if (this.sessionCount >= 4) {
        const k = opts?.eventKind ?? 'stage';
        if (k === 'stage') return false;
        if (k === 'error' && opts?.errorClass && opts.errorClass === this.lastErrorClass) {
          return false;
        }
      }
    }

    const variants = this.phraseBank?.phrases[phraseKey];
    if (!variants || variants.length === 0) return false;

    const fresh = variants.filter((v) => !this.recentPhraseIds.includes(v.id));
    const chosen = (fresh.length > 0 ? fresh : variants)[Math.floor(Math.random() * (fresh.length || variants.length))];
    this.recentPhraseIds = [...this.recentPhraseIds.slice(-2), chosen.id];
    this.lastCoachSpokeAt = now;
    this.sprintUtterances += 1;
    if (opts?.errorClass) this.lastErrorClass = opts.errorClass;

    this.unlock();
    this.stopAll();
    const token = this.playToken;
    sfxEngine.setVoiceDucking(true);

    const url = await this.resolveLiveTtsUrl(chosen.textAr, 'ar-EG', token, { cacheOnly: true });
    if (this.playToken !== token) return false;

    if (url) {
      this.state = {
        channel: 'coach',
        captionAr: chosen.textAr,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'live-tts',
        progress: 0,
      };
      this.emit();
      const el = this.getAudioElement();
      el.src = url;
      el.onended = () => {
        if (this.playToken === token) this.stopAll();
      };
      el.onerror = () => this.scheduleCaptionClear(2800);
      try {
        await el.play();
        return true;
      } catch {}
    }

    this.state = {
      channel: 'coach',
      captionAr: chosen.textAr,
      isLoading: false,
      isPlaying: true,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
      progress: 0,
    };
    this.emit();
    this.scheduleCaptionClear(3200);
    return true;
  }

  public async playTermPronunciation(termEn: string, _audioSrc?: string): Promise<void> {
    if (this.examMode) return;
    this.unlock();
    this.stopAll();
    const token = this.playToken;

    this.state = {
      channel: 'guide',
      captionAr: `نطق المصطلح: ${termEn}`,
      isLoading: true,
      isPlaying: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    const url = await this.resolveLiveTtsUrl(termEn, 'en-US', token);
    if (this.playToken !== token) return;

    if (url) {
      const el = this.getAudioElement();
      el.src = url;
      this.state = {
        channel: 'guide',
        captionAr: `نطق المصطلح: ${termEn}`,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'live-tts',
        progress: 0,
      };
      this.emit();
      el.onended = () => {
        if (this.playToken === token) this.stopAll();
      };
      try {
        await el.play();
        return;
      } catch {}
    }

    this.state = {
      ...this.state,
      channel: 'guide',
      captionAr: `نطق المصطلح: ${termEn}`,
      isLoading: false,
      isPlaying: false,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
    };
    this.emit();
    this.scheduleCaptionClear(2200);
  }

  private scheduleCaptionClear(ms: number): void {
    if (this.captionTimer) window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => {
      this.stopAll();
    }, ms);
  }
}

export const audioArbitrator = new AudioArbitrator();
