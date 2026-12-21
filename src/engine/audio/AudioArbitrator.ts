import type { CoachPhraseBank, RichSpan } from '../types';
import { sfxEngine } from './sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * LAW 19 — 3-Channel AudioArbitrator & CoachPolicy (100% Pure Egyptian Arabic M4A)
 * Priority: Deep Explanation Audio > UI Guide > Proactive Egyptian Arabic Voice Coach
 * - Plays pre-generated Cairo Egyptian Arabic neural audio (`ar-EG-SalmaNeural`, .m4a)
 *   and crisp English science term audio (`en-US-JennyNeural`, .m4a)
 * - Browser Arabic Web Speech API is STRICTLY DISABLED (prevents garbled non-Egyptian TTS)
 * - 3-step zero-blocking chain:
 *   1) Cached .m4a (offline Cache Storage) -> 2) Static .m4a fetch & cache -> 3) Synchronized Rich Transcript Card
 * - Instant < 50ms barge-in on tap
 */

export type AudioChannel = 'deep' | 'guide' | 'coach';
export type AudioPlaybackMode = 'm4a' | 'transcript' | null;

export interface ActiveAudioState {
  channel: AudioChannel | null;
  captionAr: string | null;
  transcriptSpans?: RichSpan[];
  isPlaying: boolean;
  isTranscriptFallback: boolean;
  playbackMode: AudioPlaybackMode;
  progress: number; // 0..1
}

type AudioListener = (state: ActiveAudioState) => void;

class AudioArbitrator {
  private audioEl: HTMLAudioElement | null = null;
  private packBasePath = './subjects/science-prep1';
  private state: ActiveAudioState = {
    channel: null,
    captionAr: null,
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
  private stuckTimer: number | null = null;
  private fallbackTimer: number | null = null;
  private currentBlobUrl: string | null = null;
  private playToken = 0;

  public setPackBasePath(basePath: string): void {
    this.packBasePath = basePath.replace(/\/+$/, '');
  }

  private resolveSrc(src: string): string {
    if (!src) return '';
    if (src.startsWith('http') || src.startsWith('./') || src.startsWith('/') || src.startsWith('blob:')) {
      return src;
    }
    return `${this.packBasePath}/${src.replace(/^\/+/, '')}`;
  }

  public unlock(): void {
    sfxEngine.unlock();
    this.getAudioElement();
  }

  public async probeAudioPack(_sampleUrl: string): Promise<void> {
    // Pre-generated static Cairo Egyptian Arabic .m4a clips are bundled in public/subjects/<id>/audio/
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
    if (this.captionTimer) window.clearTimeout(this.captionTimer);
    if (this.stuckTimer) window.clearTimeout(this.stuckTimer);
    if (this.fallbackTimer) window.clearTimeout(this.fallbackTimer);
    this.captionTimer = null;
    this.stuckTimer = null;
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
   * Resolves a playable .m4a URL:
   * 1) Cache Storage (100% offline) -> 2) Direct static fetch (and stores in audio cache for next offline replay)
   */
  private async resolveAudioUrl(rawSrc: string): Promise<string | null> {
    const src = this.resolveSrc(rawSrc);
    if (!src) return null;

    // Step 1: Check versioned Audio Cache first (100% offline, ignores stale v1 audio)
    if ('caches' in window) {
      try {
        const audioCache = await caches.open('cinderella-audio-v2');
        const hit = await audioCache.match(src);
        if (hit && hit.ok) {
          const ct = hit.headers.get('content-type') || '';
          if (!ct.includes('text/html')) {
            const blob = await hit.blob();
            if (blob.size > 256) {
              this.currentBlobUrl = URL.createObjectURL(blob);
              return this.currentBlobUrl;
            }
          }
        }
      } catch {}
    }

    if (!navigator.onLine) {
      return null;
    }

    // Step 2: Fetch static .m4a (4s timeout) and cache for offline reuse
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(src, { signal: controller.signal, cache: 'no-cache' });
      window.clearTimeout(timer);
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('text/html')) {
          if ('caches' in window) {
            try {
              const cache = await caches.open('cinderella-audio-v2');
              void cache.put(src, res.clone());
            } catch {}
          }
          const blob = await res.blob();
          if (blob.size > 256) {
            this.currentBlobUrl = URL.createObjectURL(blob);
            return this.currentBlobUrl;
          }
        }
      }
    } catch {
      window.clearTimeout(timer);
    }

    return null;
  }

  public async playDeepExplanation(params: {
    src: string;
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

    const url = await this.resolveAudioUrl(params.src);
    if (this.playToken !== token) return;

    if (url) {
      const el = this.getAudioElement();
      el.src = url;
      this.state = {
        channel: 'deep',
        captionAr: params.captionAr,
        transcriptSpans: params.transcript,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'm4a',
        progress: 0,
      };
      this.emit();

      let lastTime = 0;
      el.ontimeupdate = () => {
        if (this.playToken !== token) return;
        if (el.duration > 0) {
          this.state = { ...this.state, progress: Math.min(1, el.currentTime / el.duration) };
          this.emit();
        }
        lastTime = el.currentTime;
      };
      el.onended = () => {
        if (this.playToken === token) this.stopAll();
      };
      el.onerror = () => {
        navigator.serviceWorker?.controller?.postMessage({
          type: 'PURGE_CORRUPT_URL',
          url: this.resolveSrc(params.src),
        });
        this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec);
      };

      try {
        await el.play();
        this.stuckTimer = window.setTimeout(() => {
          if (
            this.playToken === token &&
            this.state.isPlaying &&
            this.state.playbackMode === 'm4a' &&
            el.currentTime === lastTime &&
            el.currentTime === 0
          ) {
            this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec);
          }
        }, 2000);
        return;
      } catch {
        // Fall through cleanly to Step 3: Synchronized Rich Transcript Card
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

  public async playGuideLine(textAr: string, audioSrc?: string): Promise<void> {
    if (this.state.channel === 'deep') return;
    this.unlock();
    this.stopAll();
    const token = this.playToken;
    sfxEngine.setVoiceDucking(true);

    const url = audioSrc ? await this.resolveAudioUrl(audioSrc) : null;
    if (this.playToken !== token) return;

    if (url) {
      this.state = {
        channel: 'guide',
        captionAr: textAr,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'm4a',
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
      isPlaying: true,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
      progress: 0,
    };
    this.emit();
    this.scheduleCaptionClear(3600);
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

    const url = await this.resolveAudioUrl(chosen.audioSrc);
    if (this.playToken !== token) return false;

    if (url) {
      this.state = {
        channel: 'coach',
        captionAr: chosen.textAr,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'm4a',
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
      isPlaying: true,
      isTranscriptFallback: true,
      playbackMode: 'transcript',
      progress: 0,
    };
    this.emit();
    this.scheduleCaptionClear(3200);
    return true;
  }

  public async playTermPronunciation(termEn: string, audioSrc?: string): Promise<void> {
    if (this.examMode) return;
    this.unlock();
    this.stopAll();
    const token = this.playToken;

    const url = audioSrc ? await this.resolveAudioUrl(audioSrc) : null;
    if (this.playToken !== token) return;

    if (url) {
      const el = this.getAudioElement();
      el.src = url;
      this.state = {
        channel: 'guide',
        captionAr: `نطق المصطلح: ${termEn}`,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'm4a',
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
