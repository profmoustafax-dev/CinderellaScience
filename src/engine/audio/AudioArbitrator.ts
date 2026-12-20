import type { CoachPhraseBank, RichSpan } from '../types';
import { sfxEngine } from './sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';

/**
 * LAW 19 — 3-Channel AudioArbitrator & CoachPolicy
 * Priority: Deep Explanation Audio > UI Guide > Proactive Egyptian Arabic Voice Coach
 * - Unlocked on first tap ("ابدئي المذاكرة")
 * - CoachPolicy: >= 30s cooldown, max 6 per 12-min sprint, Sessions 1-3 vs 4+ tapering,
 *   no first-3s chatter, silent in Exam Mode / typing / Deep Audio
 * - Instant < 50ms barge-in on tap
 * - 4-step zero-failure playback chain:
 *   1) Cached .m4a (offline) -> 2) Online .m4a (2s timeout)
 *   -> 3) Bilingual Web Speech Synthesis fallback (parses SSML <lang> tags cleanly when .m4a not yet compiled)
 *   -> 4) Synchronized Rich Transcript Card
 */

export type AudioChannel = 'deep' | 'guide' | 'coach';
export type AudioPlaybackMode = 'm4a' | 'speech' | 'transcript' | null;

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

interface SpeechSegment {
  text: string;
  lang: 'ar-EG' | 'en-US';
}

class AudioArbitrator {
  private audioEl: HTMLAudioElement | null = null;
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
  private missingUrls = new Set<string>();
  private pregeneratedAudioAvailable: boolean | null = null;
  private playToken = 0;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesBound = false;

  public async probeAudioPack(sampleUrl: string): Promise<void> {
    if (!sampleUrl) return;
    // Check offline Cache Storage first
    if ('caches' in window) {
      try {
        const hit = await caches.match(sampleUrl);
        if (hit && hit.ok && !(hit.headers.get('content-type') || '').includes('text/html')) {
          this.pregeneratedAudioAvailable = true;
          return;
        }
      } catch {}
    }
    if (!navigator.onLine) {
      this.pregeneratedAudioAvailable = false;
      return;
    }
    try {
      const res = await fetch(sampleUrl, { method: 'HEAD' });
      const ct = res.headers.get('content-type') || '';
      this.pregeneratedAudioAvailable =
        res.ok && (ct.includes('audio') || ct.includes('mp4') || ct.includes('octet-stream'));
    } catch {
      this.pregeneratedAudioAvailable = false;
    }
  }

  public unlock(): void {
    sfxEngine.unlock();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.refreshVoices();
      if (!this.voicesBound) {
        this.voicesBound = true;
        try {
          window.speechSynthesis.addEventListener('voiceschanged', () => this.refreshVoices());
        } catch {}
      }
    }
  }

  private refreshVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        this.cachedVoices = list;
      }
    } catch {}
  }

  private pickVoice(lang: 'ar-EG' | 'en-US'): SpeechSynthesisVoice | null {
    this.refreshVoices();
    const voices = this.cachedVoices;
    if (!voices.length) return null;

    if (lang === 'ar-EG') {
      const femaleHint = /salma|laila|hoda|mariam|amira|zariyah|fatima|female|woman/i;
      const arEgFemale = voices.find((v) => /ar[-_]eg/i.test(v.lang) && femaleHint.test(v.name));
      if (arEgFemale) return arEgFemale;
      const arEg = voices.find((v) => /ar[-_]eg/i.test(v.lang));
      if (arEg) return arEg;
      const arFemale = voices.find((v) => /^ar/i.test(v.lang) && femaleHint.test(v.name));
      if (arFemale) return arFemale;
      const arAny = voices.find((v) => /^ar/i.test(v.lang));
      return arAny ?? null;
    }

    const enFemale = voices.find((v) => /^en[-_](us|gb)/i.test(v.lang) && /jenny|aria|samantha|victoria|google us english|female/i.test(v.name));
    if (enFemale) return enFemale;
    const enUs = voices.find((v) => /^en[-_]us/i.test(v.lang));
    if (enUs) return enUs;
    return voices.find((v) => /^en/i.test(v.lang)) ?? null;
  }

  /**
   * Splits SSML-tagged speechAr (with <lang xml:lang="en-US">Term</lang>) into clean bilingual chunks
   * sized <= 140 chars to prevent Chrome's 14s speechSynthesis pause bug.
   */
  private parseSpeechSegments(rawText: string, defaultLang: 'ar-EG' | 'en-US'): SpeechSegment[] {
    const segments: SpeechSegment[] = [];
    const regex = /<lang[^>]*xml:lang=["']([^"']+)["'][^>]*>([\s\S]*?)<\/lang>/gi;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    const pushChunked = (txt: string, lang: 'ar-EG' | 'en-US') => {
      const cleaned = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (cleaned.length <= 135) {
        segments.push({ text: cleaned, lang });
        return;
      }
      // Split at natural sentence boundaries so speech never hits Chrome's 14s utterance bug
      const pieces = cleaned.split(/(?<=[.!؟،؛:])\s+/);
      let buf = '';
      for (const p of pieces) {
        if ((buf + ' ' + p).trim().length > 135 && buf) {
          segments.push({ text: buf.trim(), lang });
          buf = p;
        } else {
          buf = buf ? `${buf} ${p}` : p;
        }
      }
      if (buf.trim()) segments.push({ text: buf.trim(), lang });
    };

    while ((match = regex.exec(rawText)) !== null) {
      if (match.index > lastIndex) {
        pushChunked(rawText.slice(lastIndex, match.index), defaultLang);
      }
      const segLang: 'ar-EG' | 'en-US' = /^en/i.test(match[1]) ? 'en-US' : 'ar-EG';
      pushChunked(match[2], segLang);
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < rawText.length) {
      pushChunked(rawText.slice(lastIndex), defaultLang);
    }

    return segments;
  }

  private speakViaWebSpeech(
    token: number,
    channel: AudioChannel,
    segments: SpeechSegment[],
    opts: {
      captionAr: string;
      transcript?: RichSpan[];
      durationSec: number;
      onFallback?: () => void;
    }
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || segments.length === 0) {
      return false;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();

      this.state = {
        channel,
        captionAr: opts.captionAr,
        transcriptSpans: opts.transcript,
        isPlaying: true,
        isTranscriptFallback: false,
        playbackMode: 'speech',
        progress: 0.04,
      };
      this.emit();

      let idx = 0;
      let startedAny = false;

      const speakNext = () => {
        if (this.playToken !== token) return;
        if (idx >= segments.length) {
          this.stopAll();
          return;
        }

        const seg = segments[idx];
        const utt = new SpeechSynthesisUtterance(seg.text);
        utt.lang = seg.lang;
        utt.rate = seg.lang === 'ar-EG' ? 0.94 : 0.92;
        utt.pitch = 1.04;
        const voice = this.pickVoice(seg.lang);
        if (voice) utt.voice = voice;

        utt.onstart = () => {
          startedAny = true;
          if (this.stuckTimer) {
            window.clearTimeout(this.stuckTimer);
            this.stuckTimer = null;
          }
          if (this.playToken !== token) return;
          this.state = {
            ...this.state,
            isPlaying: true,
            playbackMode: 'speech',
            progress: Math.max(0.06, idx / segments.length),
          };
          this.emit();
        };

        utt.onend = () => {
          if (this.playToken !== token) return;
          idx += 1;
          this.state = {
            ...this.state,
            progress: Math.min(1, idx / segments.length),
          };
          this.emit();
          speakNext();
        };

        utt.onerror = (ev) => {
          if (this.playToken !== token) return;
          // Ignore intentional cancellations
          if (ev.error === 'canceled' || ev.error === 'interrupted') return;
          if (!startedAny && opts.onFallback) {
            opts.onFallback();
          } else {
            idx += 1;
            speakNext();
          }
        };

        synth.speak(utt);
        // Safari/Chrome quirk: resume if synthesis queue stalled paused
        if (synth.paused) {
          try {
            synth.resume();
          } catch {}
        }
      };

      speakNext();

      // Safety watchdog: if the browser has zero speech engine installed and onstart never fires within 2.2s,
      // seamlessly transition to the timed Rich Transcript Card so the UI never appears stuck.
      this.stuckTimer = window.setTimeout(() => {
        if (this.playToken === token && !startedAny && !synth.speaking) {
          if (opts.onFallback) {
            opts.onFallback();
          } else {
            this.scheduleCaptionClear(2600);
          }
        }
      }, 2200);

      return true;
    } catch {
      return false;
    }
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

  /**
   * Instant < 50ms barge-in stops Proactive Voice Coach on user tap
   */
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
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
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

  private async resolveAudioUrl(src: string): Promise<string | null> {
    if (!src || this.missingUrls.has(src)) return null;

    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    const saveData = Boolean(conn?.saveData);

    // Step 1: Check Cache Storage first (100% offline)
    if ('caches' in window) {
      try {
        const hit = await caches.match(src);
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

    if (saveData || !navigator.onLine) {
      return null;
    }

    // Step 2: Online fetch with strict 1.8s timeout
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch(src, { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('audio') || ct.includes('mp4') || ct.includes('octet-stream')) {
          const blob = await res.blob();
          if (blob.size > 256) {
            this.currentBlobUrl = URL.createObjectURL(blob);
            return this.currentBlobUrl;
          }
        }
      }
      // Remember missing .m4a so re-taps play synchronously via speech without network wait
      this.missingUrls.add(src);
    } catch {
      window.clearTimeout(timer);
    }

    return null;
  }

  private transcriptToPlainText(spans?: RichSpan[]): string {
    if (!spans) return '';
    return spans
      .map((s) => {
        if (s.t === 'ar') return s.v;
        if (s.t === 'en') return `<lang xml:lang="en-US">${s.v}</lang>`;
        if (s.t === 'num') return s.unit ? `${s.v} <lang xml:lang="en-US">${s.unit}</lang>` : s.v;
        if (s.t === 'math' || s.t === 'chem') return s.spokenAr;
        return '';
      })
      .join(' ');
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

    const triggerSpeechOrTranscript = () => {
      if (this.playToken !== token) return;
      const script = params.speechAr || this.transcriptToPlainText(params.transcript);
      const segs = this.parseSpeechSegments(script, 'ar-EG');
      const ok = this.speakViaWebSpeech(token, 'deep', segs, {
        captionAr: params.captionAr,
        transcript: params.transcript,
        durationSec: params.durationSec,
        onFallback: () =>
          this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec),
      });
      if (!ok) {
        this.activateTranscriptFallback(token, 'deep', params.captionAr, params.transcript, params.durationSec);
      }
    };

    // Fast synchronous path inside the user gesture when pre-generated .m4a pack isn't compiled yet
    if (this.pregeneratedAudioAvailable === false || this.missingUrls.has(params.src)) {
      triggerSpeechOrTranscript();
      return;
    }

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
          url: params.src,
        });
        triggerSpeechOrTranscript();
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
            triggerSpeechOrTranscript();
          }
        }, 1600);
        return;
      } catch {
        // Fall through cleanly to Web Speech / Rich Transcript
      }
    }

    triggerSpeechOrTranscript();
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
    if (this.state.channel === 'deep') return; // Deep audio outranks Guide
    this.unlock();
    this.stopAll();
    const token = this.playToken;
    sfxEngine.setVoiceDucking(true);

    const url =
      audioSrc && this.pregeneratedAudioAvailable !== false && !this.missingUrls.has(audioSrc)
        ? await this.resolveAudioUrl(audioSrc)
        : null;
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

    const segs = this.parseSpeechSegments(textAr, 'ar-EG');
    const spoke = this.speakViaWebSpeech(token, 'guide', segs, {
      captionAr: textAr,
      durationSec: 6,
      onFallback: () => {
        if (this.playToken !== token) return;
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
      },
    });

    if (!spoke) {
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
  }

  /**
   * Proactive Automated Egyptian Arabic Voice Coach governed strictly by CoachPolicy
   */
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

    const url =
      this.pregeneratedAudioAvailable !== false && !this.missingUrls.has(chosen.audioSrc)
        ? await this.resolveAudioUrl(chosen.audioSrc)
        : null;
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

    const segs = this.parseSpeechSegments(chosen.textAr, 'ar-EG');
    const spoke = this.speakViaWebSpeech(token, 'coach', segs, {
      captionAr: chosen.textAr,
      durationSec: 4,
      onFallback: () => {
        if (this.playToken !== token) return;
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
      },
    });

    if (!spoke) {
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
    }

    return true;
  }

  public async playTermPronunciation(termEn: string, audioSrc?: string): Promise<void> {
    if (this.examMode) return;
    this.unlock();
    this.stopAll();
    const token = this.playToken;

    const url =
      audioSrc && this.pregeneratedAudioAvailable !== false && !this.missingUrls.has(audioSrc)
        ? await this.resolveAudioUrl(audioSrc)
        : null;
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

    const spoke = this.speakViaWebSpeech(token, 'guide', [{ text: termEn, lang: 'en-US' }], {
      captionAr: `نطق المصطلح: ${termEn}`,
      durationSec: 2,
      onFallback: () => {
        if (this.playToken !== token) return;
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
      },
    });

    if (!spoke) {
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
  }

  private scheduleCaptionClear(ms: number): void {
    if (this.captionTimer) window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => {
      this.stopAll();
    }, ms);
  }
}

export const audioArbitrator = new AudioArbitrator();
