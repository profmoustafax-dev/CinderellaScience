import type { CoachPhraseBank, RichSpan } from '../types';
import { sfxEngine } from './sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';
import { apiHeaders, apiUrl, assetUrl } from '../../lib/apiConfig';
import { getOfflineClip, putOfflineClip } from './offlineAudioDb';

/**
 * Zero-Hang Hybrid Egyptian Arabic AudioArbitrator (V2 Constitution)
 * Priority: Deep Explanation Audio > UI Guide > Proactive Egyptian Arabic Voice Coach
 * - Step 1: Instant 0ms pre-recorded Cairo Egyptian Arabic .m4a (resolved via assetUrl for GitHub Pages subpath safety)
 * - Step 2: Live online Cairo Egyptian Arabic TTS via apiUrl('/api/tts') (gemini-4-live ar-eg-training-5 / msedge-tts en-US)
 * - Unmuted first-gesture silent-WAV unlocker (`audio.muted = false`) on pointerdown/keydown (iOS WebKit compliant)
 * - Bounded timeouts: 8s static .m4a, 20s live /api/tts, 6s playback readiness watchdog
 * - Catches autoplay NotAllowedError -> exposes `readyToTapPlay: true` ("▶ Tap to Play") instead of stuck "Loading..."
 * - Step 3: Synchronized Egyptian Arabic Rich Transcript Card fallback (100% offline guaranteed)
 */

export type AudioChannel = 'deep' | 'guide' | 'coach';
export type AudioPlaybackMode = 'static-m4a' | 'live-tts' | 'transcript' | null;

export interface ActiveAudioState {
  channel: AudioChannel | null;
  captionAr: string | null;
  transcriptSpans?: RichSpan[];
  isLoading: boolean;
  isPlaying: boolean;
  readyToTapPlay: boolean;
  isTranscriptFallback: boolean;
  playbackMode: AudioPlaybackMode;
  progress: number; // 0..1
}

type AudioListener = (state: ActiveAudioState) => void;

const STATIC_AUDIO_CACHE_NAME = 'cinderella-audio-v4';
const TTS_CACHE_NAME = 'cinderella-tts-v3';
const STATIC_FETCH_TIMEOUT_MS = 8000;
const LIVE_TTS_TIMEOUT_MS = 20000;
const PLAYBACK_WATCHDOG_MS = 6000;

// Tiny valid 24kHz 16-bit mono silent WAV (~20ms) for unmuted iOS WebKit gesture unlock
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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

function isAutoplayBlockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: string }).name || '');
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    name === 'NotAllowedError' ||
    msg.includes('notallowederror') ||
    msg.includes('user gesture') ||
    msg.includes('play() failed because the user')
  );
}

class AudioArbitrator {
  private audioEl: HTMLAudioElement | null = null;
  private state: ActiveAudioState = {
    channel: null,
    captionAr: null,
    isLoading: false,
    isPlaying: false,
    readyToTapPlay: false,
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
  private gestureUnlocked = false;
  private gestureListenersBound = false;
  private captionTimer: number | null = null;
  private fallbackTimer: number | null = null;
  private readinessWatchdog: number | null = null;
  private currentBlobUrl: string | null = null;
  private activeFetchAbort: AbortController | null = null;
  private playToken = 0;
  private pendingFallbackInfo: {
    token: number;
    channel: AudioChannel;
    captionAr: string;
    transcript?: RichSpan[];
    durationSec: number;
  } | null = null;

  constructor() {
    this.bindFirstGestureUnlocker();
  }

  private bindFirstGestureUnlocker(): void {
    if (typeof window === 'undefined' || this.gestureListenersBound) return;
    this.gestureListenersBound = true;
    const onGesture = () => {
      this.unlock();
      if (this.gestureUnlocked) {
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  public setPackBasePath(_basePath: string): void {
    // Subpath resolution handled cleanly via assetUrl()
  }

  /**
   * Unmuted first-gesture silent-WAV unlocker (iOS WebKit & Android Chrome compliant)
   */
  public unlock(): void {
    sfxEngine.unlock();
    const el = this.getAudioElement();
    el.muted = false;
    el.volume = 1;

    if (this.gestureUnlocked) return;
    // Only prime the element if it is currently idle so we never interrupt active playback
    if (this.state.isPlaying || this.state.isLoading || this.state.readyToTapPlay) {
      this.gestureUnlocked = true;
      return;
    }

    try {
      el.muted = false;
      el.src = SILENT_WAV_DATA_URI;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.gestureUnlocked = true;
          try {
            el.pause();
            el.currentTime = 0;
          } catch {}
        }).catch(() => {
          // Will retry automatically on next user gesture
        });
      } else {
        this.gestureUnlocked = true;
      }
    } catch {
      // Safe no-op
    }
  }

  public subscribe(fn: AudioListener): () => void {
    this.listeners.add(fn);
    fn({ ...this.state });
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const l of this.listeners) {
      l({ ...this.state });
    }
  }

  private clearReadinessWatchdog(): void {
    if (this.readinessWatchdog !== null) {
      window.clearTimeout(this.readinessWatchdog);
      this.readinessWatchdog = null;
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
    this.pendingFallbackInfo = null;
    this.clearReadinessWatchdog();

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
        this.audioEl.onplaying = null;
        this.audioEl.ontimeupdate = null;
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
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
      readyToTapPlay: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();
  }

  /**
   * Resumes buffered audio immediately on direct tap after an autoplay NotAllowedError.
   */
  public async resumePendingPlayback(): Promise<void> {
    if (!this.state.readyToTapPlay || !this.audioEl) return;
    const el = this.audioEl;
    const token = this.playToken;
    el.muted = false;
    el.volume = 1;
    try {
      await el.play();
      if (this.playToken !== token) return;
      this.gestureUnlocked = true;
      this.state = {
        ...this.state,
        isLoading: false,
        isPlaying: true,
        readyToTapPlay: false,
      };
      this.emit();
    } catch {
      const info = this.pendingFallbackInfo;
      if (info && info.token === token) {
        this.activateTranscriptFallback(info.token, info.channel, info.captionAr, info.transcript, info.durationSec);
      } else {
        this.stopAll();
      }
    }
  }

  private getAudioElement(): HTMLAudioElement {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
      this.audioEl.muted = false;
      this.audioEl.volume = 1;
      this.audioEl.setAttribute('playsinline', 'true');
    }
    return this.audioEl;
  }

  /**
   * Attempts playback with a 6s readiness watchdog + NotAllowedError recovery.
   * Returns true if playback started OR paused cleanly in `readyToTapPlay` state.
   */
  private async playElementWithWatchdog(params: {
    url: string;
    token: number;
    channel: AudioChannel;
    captionAr: string;
    transcript?: RichSpan[];
    durationSec: number;
    playbackMode: 'static-m4a' | 'live-tts';
    onErrorFallback: () => void;
  }): Promise<boolean> {
    const { url, token, channel, captionAr, transcript, durationSec, playbackMode, onErrorFallback } = params;
    const el = this.getAudioElement();
    el.muted = false;
    el.volume = 1;
    el.src = url;
    el.load();

    this.pendingFallbackInfo = { token, channel, captionAr, transcript, durationSec };

    let confirmedPlaying = false;
    this.clearReadinessWatchdog();

    const markPlaying = () => {
      if (this.playToken !== token) return;
      confirmedPlaying = true;
      this.clearReadinessWatchdog();
      this.state = {
        ...this.state,
        isLoading: false,
        isPlaying: true,
        readyToTapPlay: false,
        playbackMode,
      };
      this.emit();
    };

    el.onplaying = markPlaying;
    el.ontimeupdate = () => {
      if (this.playToken !== token) return;
      if (!confirmedPlaying && el.currentTime > 0) markPlaying();
      if (el.duration > 0) {
        this.state = { ...this.state, progress: Math.min(1, el.currentTime / el.duration) };
        this.emit();
      }
    };
    el.onended = () => {
      this.clearReadinessWatchdog();
      if (this.playToken === token) this.stopAll();
    };
    el.onerror = () => {
      this.clearReadinessWatchdog();
      if (this.playToken === token) onErrorFallback();
    };

    this.readinessWatchdog = window.setTimeout(() => {
      if (this.playToken !== token || confirmedPlaying || this.state.readyToTapPlay) return;
      try {
        el.pause();
      } catch {}
      onErrorFallback();
    }, PLAYBACK_WATCHDOG_MS);

    try {
      await el.play();
      if (this.playToken !== token) return false;
      this.gestureUnlocked = true;
      markPlaying();
      return true;
    } catch (err) {
      this.clearReadinessWatchdog();
      if (this.playToken !== token) return false;
      if (isAutoplayBlockedError(err)) {
        // Expose clean "▶ Tap to Play" state instead of stuck "Loading..." or silent drop
        this.state = {
          channel,
          captionAr,
          transcriptSpans: transcript,
          isLoading: false,
          isPlaying: false,
          readyToTapPlay: true,
          isTranscriptFallback: false,
          playbackMode,
          progress: 0,
        };
        this.emit();
        return true;
      }
      return false;
    }
  }

  /**
   * Hybrid Step 1 — Pre-recorded static Egyptian Arabic lesson audio (.m4a):
   * Uses assetUrl() so GitHub Pages subpaths (/CinderellaScience/) resolve accurately.
   */
  private async resolveStaticAudioUrl(src: string, token: number): Promise<string | null> {
    if (!src) return null;
    const absUrl = assetUrl(src);
    if (!absUrl) return null;

    // 0) Check permanent IndexedDB offline store FIRST (0ms, iOS Safari Airplane-Mode safe!)
    const idbBlob = (await getOfflineClip(absUrl)) || (await getOfflineClip(src));
    if (idbBlob && idbBlob.size > 512) {
      if (this.playToken !== token) return null;
      this.currentBlobUrl = URL.createObjectURL(idbBlob);
      return this.currentBlobUrl;
    }

    // 1) Check Cache Storage first (0ms offline playback)
    if ('caches' in window) {
      try {
        const cache = await caches.open(STATIC_AUDIO_CACHE_NAME);
        const hit = (await cache.match(absUrl)) || (await cache.match(src));
        if (hit && hit.ok) {
          const ct = (hit.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('text/html') && !ct.includes('application/json')) {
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

    // 2) Fetch bundled static .m4a (bounded to 8s) and verify MIME is audio (never index.html)
    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const timer = window.setTimeout(() => controller.abort(), STATIC_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(absUrl, { signal: controller.signal });
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      if (this.playToken !== token) return null;
      if (!res.ok) return null;

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html') || ct.includes('application/json')) return null;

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

      void putOfflineClip(absUrl, blob);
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
   * Hybrid Step 2 — Live Neural TTS via apiUrl('/api/tts') + apiHeaders() (bounded to 20s)
   * Caches generated WAV/MP3 Blobs in Cache Storage (`cinderella-tts-v3`) for 0ms repeat replay.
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

    // Step 0: Instant 0ms replay from permanent IndexedDB (iOS Safari safe!)
    const idbTts = await getOfflineClip(cacheUrl);
    if (idbTts && idbTts.size > 256) {
      if (this.playToken !== token) return null;
      this.currentBlobUrl = URL.createObjectURL(idbTts);
      return this.currentBlobUrl;
    }

    // Step 1: Instant 0ms replay from browser Cache Storage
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

    // Step 2: Live Neural TTS via dual-deployment apiUrl('/api/tts') (20s timeout)
    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const timer = window.setTimeout(() => controller.abort(), LIVE_TTS_TIMEOUT_MS);

    try {
      const res = await fetch(apiUrl('/api/tts'), {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ text: clean, mode }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (this.activeFetchAbort === controller) this.activeFetchAbort = null;
      if (this.playToken !== token) return null;

      if (!res.ok) return null;
      const rawCt = (res.headers.get('content-type') || '').toLowerCase();
      const isSupportedAudio =
        rawCt.includes('audio/wav') ||
        rawCt.includes('audio/mpeg') ||
        rawCt.includes('audio/mp4') ||
        rawCt.includes('audio/');
      if (!isSupportedAudio || rawCt.includes('text/html') || rawCt.includes('application/json')) {
        return null;
      }

      const mimeType = rawCt.includes('audio/wav') ? 'audio/wav' : 'audio/mpeg';
      const rawBlob = await res.blob();
      if (rawBlob.size <= 256) return null;

      const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mimeType });
      void putOfflineClip(cacheUrl, typedBlob);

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
      readyToTapPlay: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    let url: string | null = null;
    let modeUsed: 'static-m4a' | 'live-tts' | null = null;

    if (params.src) {
      url = await this.resolveStaticAudioUrl(params.src, token);
      if (this.playToken !== token) return;
      if (url) modeUsed = 'static-m4a';
    }

    if (!url) {
      url = await this.resolveLiveTtsUrl(speechText, 'ar-EG', token);
      if (this.playToken !== token) return;
      if (url) modeUsed = 'live-tts';
    }

    if (url && modeUsed) {
      const ok = await this.playElementWithWatchdog({
        url,
        token,
        channel: 'deep',
        captionAr: params.captionAr,
        transcript: params.transcript,
        durationSec: params.durationSec,
        playbackMode: modeUsed,
        onErrorFallback: () =>
          this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec),
      });
      if (ok) return;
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
    this.clearReadinessWatchdog();
    this.state = {
      channel,
      captionAr,
      transcriptSpans: transcript,
      isLoading: false,
      isPlaying: true,
      readyToTapPlay: false,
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
      readyToTapPlay: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    const url = await this.resolveLiveTtsUrl(textAr, 'ar-EG', token);
    if (this.playToken !== token) return;

    if (url) {
      const ok = await this.playElementWithWatchdog({
        url,
        token,
        channel: 'guide',
        captionAr: textAr,
        durationSec: 12,
        playbackMode: 'live-tts',
        onErrorFallback: () => this.scheduleCaptionClear(3200),
      });
      if (ok) return;
    }

    this.state = {
      channel: 'guide',
      captionAr: textAr,
      isLoading: false,
      isPlaying: true,
      readyToTapPlay: false,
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
      const ok = await this.playElementWithWatchdog({
        url,
        token,
        channel: 'coach',
        captionAr: chosen.textAr,
        durationSec: 6,
        playbackMode: 'live-tts',
        onErrorFallback: () => this.scheduleCaptionClear(2800),
      });
      if (ok) return true;
    }

    this.state = {
      channel: 'coach',
      captionAr: chosen.textAr,
      isLoading: false,
      isPlaying: true,
      readyToTapPlay: false,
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
      readyToTapPlay: false,
      isTranscriptFallback: false,
      playbackMode: null,
      progress: 0,
    };
    this.emit();

    const url = await this.resolveLiveTtsUrl(termEn, 'en-US', token);
    if (this.playToken !== token) return;

    if (url) {
      const ok = await this.playElementWithWatchdog({
        url,
        token,
        channel: 'guide',
        captionAr: `نطق المصطلح: ${termEn}`,
        durationSec: 4,
        playbackMode: 'live-tts',
        onErrorFallback: () => this.scheduleCaptionClear(2200),
      });
      if (ok) return;
    }

    this.state = {
      ...this.state,
      channel: 'guide',
      captionAr: `نطق المصطلح: ${termEn}`,
      isLoading: false,
      isPlaying: false,
      readyToTapPlay: false,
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
