import type { CoachPhraseBank, RichSpan } from '../types';
import { sfxEngine } from './sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * Live On-Demand Egyptian Arabic Neural TTS AudioArbitrator
 * Priority: Deep Explanation Audio > UI Guide > Proactive Egyptian Arabic Voice Coach
 * - Synthesizes natural Cairo Egyptian female speech on demand via /api/tts (@google/genai)
 * - Caches every generated audio/wav Blob in browser Cache Storage (`cinderella-tts-v1`)
 *   so replaying any card, guide, or term is instant (0ms) without hitting the API twice
 * - Exposes `isLoading` for a clean spinner on `Listen` buttons while generating (~1-2s)
 * - Falls back cleanly to Synchronized Egyptian Arabic Rich Transcript Card if offline
 */

export type AudioChannel = 'deep' | 'guide' | 'coach';
export type AudioPlaybackMode = 'gemini-tts' | 'transcript' | null;

export interface ActiveAudioState {
  channel: AudioChannel | null;
  captionAr: string | null;
  transcriptSpans?: RichSpan[];
  isLoading: boolean;
  isPlaying: boolean;
  isTranscriptFallback: boolean;
  quotaExceeded?: boolean;
  playbackMode: AudioPlaybackMode;
  progress: number; // 0..1
}

type AudioListener = (state: ActiveAudioState) => void;

const TTS_CACHE_NAME = 'cinderella-tts-v1';

function hashTextKey(input: string): string {
  // Fast deterministic FNV-1a 64-bit-like hex hash (works synchronously everywhere)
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
    return new URL(`./__tts_cache__/${key}.wav`, window.location.href).href;
  } catch {
    return `/__tts_cache__/${key}.wav`;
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
  private quotaBlockedUntil = 0;

  public setPackBasePath(_basePath: string): void {
    // Live on-demand TTS uses /api/tts + browser Cache Storage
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
      quotaExceeded: false,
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
   * 2-step Live TTS Resolver with instant 0ms Cache Storage replay + 429 quota protection:
   * 1) Browser Cache Storage (`cinderella-tts-v1`) -> instant 0ms Blob URL
   * 2) Online `POST /api/tts` (@google/genai) -> caches audio/wav Blob in Cache Storage & returns Blob URL
   */
  private async resolveLiveTtsUrl(
    text: string,
    mode: 'ar-EG' | 'en-US',
    token: number,
    opts?: { cacheOnly?: boolean }
  ): Promise<{ url: string | null; quotaExceeded: boolean }> {
    const clean = text.trim();
    if (!clean) return { url: null, quotaExceeded: false };

    const cacheUrl = getCacheUrl(clean, mode);

    // Step 1: Instant 0ms replay from browser Cache Storage (always works even offline or on 429)
    if ('caches' in window) {
      try {
        const cache = await caches.open(TTS_CACHE_NAME);
        const hit = await cache.match(cacheUrl);
        if (hit && hit.ok) {
          const blob = await hit.blob();
          if (blob.size > 512) {
            if (this.playToken !== token) return { url: null, quotaExceeded: false };
            this.currentBlobUrl = URL.createObjectURL(blob);
            return { url: this.currentBlobUrl, quotaExceeded: false };
          }
        }
      } catch {}
    }

    if (opts?.cacheOnly || !navigator.onLine) {
      return { url: null, quotaExceeded: false };
    }

    if (Date.now() < this.quotaBlockedUntil) {
      return { url: null, quotaExceeded: true };
    }

    // Step 2: Live Gemini TTS via server endpoint (/api/tts)
    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const timer = window.setTimeout(() => controller.abort(), 16000);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean, mode }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      if (this.playToken !== token) return { url: null, quotaExceeded: false };

      if (res.status === 429) {
        const retryHdr = Number(res.headers.get('retry-after') || '120');
        const cooldownMs = Math.min(180, Math.max(30, Number.isFinite(retryHdr) ? retryHdr : 120)) * 1000;
        this.quotaBlockedUntil = Date.now() + cooldownMs;
        return { url: null, quotaExceeded: true };
      }

      if (!res.ok) return { url: null, quotaExceeded: false };
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('audio') && !ct.includes('octet-stream')) {
        return { url: null, quotaExceeded: false };
      }

      const blob = await res.blob();
      if (blob.size <= 512) return { url: null, quotaExceeded: false };

      // Save to browser Cache Storage so replaying is instant (0ms) & works offline
      if ('caches' in window) {
        try {
          const cache = await caches.open(TTS_CACHE_NAME);
          const cacheResp = new Response(blob, {
            headers: { 'Content-Type': blob.type || 'audio/wav' },
          });
          await cache.put(cacheUrl, cacheResp);
        } catch {}
      }

      if (this.playToken !== token) return { url: null, quotaExceeded: false };
      this.currentBlobUrl = URL.createObjectURL(blob);
      return { url: this.currentBlobUrl, quotaExceeded: false };
    } catch {
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      return { url: null, quotaExceeded: false };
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

    const { url, quotaExceeded } = await this.resolveLiveTtsUrl(speechText, 'ar-EG', token);
    if (this.playToken !== token) return;

    if (url) {
      const el = this.getAudioElement();
      el.src = url;
      this.state = {
        channel: 'deep',
        captionAr: params.captionAr,
        transcriptSpans: params.transcript,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        quotaExceeded: false,
        playbackMode: 'gemini-tts',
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
        this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec, false);
      };

      try {
        await el.play();
        return;
      } catch {
        // Fall through cleanly to transcript card
      }
    }

    this.activateTranscriptFallback(
      token,
      'deep',
      params.captionAr,
      params.transcript,
      params.durationSec,
      quotaExceeded
    );
  }

  private activateTranscriptFallback(
    token: number,
    channel: AudioChannel,
    captionAr: string,
    transcript: RichSpan[] | undefined,
    durationSec: number,
    quotaExceeded = false
  ): void {
    if (this.playToken !== token) return;
    this.state = {
      channel,
      captionAr,
      transcriptSpans: transcript,
      isLoading: false,
      isPlaying: true,
      isTranscriptFallback: true,
      quotaExceeded,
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

    const { url, quotaExceeded } = await this.resolveLiveTtsUrl(textAr, 'ar-EG', token);
    if (this.playToken !== token) return;

    if (url) {
      this.state = {
        channel: 'guide',
        captionAr: textAr,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        quotaExceeded: false,
        playbackMode: 'gemini-tts',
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
      quotaExceeded,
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

    // Reserve live Gemini TTS quota strictly for explicit Listen taps;
    // automatic background coachSay uses cached audio if present or instant Cairo Arabic captions.
    const { url } = await this.resolveLiveTtsUrl(chosen.textAr, 'ar-EG', token, { cacheOnly: true });
    if (this.playToken !== token) return false;

    if (url) {
      this.state = {
        channel: 'coach',
        captionAr: chosen.textAr,
        isLoading: false,
        isPlaying: true,
        isTranscriptFallback: false,
        quotaExceeded: false,
        playbackMode: 'gemini-tts',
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
      quotaExceeded: false,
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
      quotaExceeded: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    const { url, quotaExceeded } = await this.resolveLiveTtsUrl(termEn, 'en-US', token);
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
        quotaExceeded: false,
        playbackMode: 'gemini-tts',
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
      captionAr: quotaExceeded
        ? `تم الوصول للحد اليومي المجاني للصوت — المصطلح: ${termEn}`
        : `نطق المصطلح: ${termEn}`,
      isLoading: false,
      isPlaying: false,
      isTranscriptFallback: true,
      quotaExceeded,
      playbackMode: 'transcript',
    };
    this.emit();
    this.scheduleCaptionClear(2600);
  }

  private scheduleCaptionClear(ms: number): void {
    if (this.captionTimer) window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => {
      this.stopAll();
    }, ms);
  }
}

export const audioArbitrator = new AudioArbitrator();
