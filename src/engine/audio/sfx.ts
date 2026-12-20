/**
 * Procedural Web Audio SFX Engine (0 KB assets, LAW 17 & 19)
 * - Reuses a single AudioContext unlocked on first user gesture ("ابدئي المذاكرة")
 * - Smooth 8ms attack/decay envelopes prevent mobile speaker pops/clicks
 * - Warm amber marimba retry tone (392 -> 330 Hz) — NEVER harsh buzzers
 * - Auto-ducks -10 dB when voice plays
 * - Right/wrong tones strictly disabled in Exam Mode
 */

class ProceduralSfxEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private examMode = false;
  private voiceDucking = false;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public setExamMode(active: boolean): void {
    this.examMode = active;
  }

  public setVoiceDucking(active: boolean): void {
    this.voiceDucking = active;
  }

  private gainScale(): number {
    return this.voiceDucking ? 0.316 : 1.0; // -10 dB attenuation when voice active
  }

  private scheduleTone(
    ctx: AudioContext,
    freq: number,
    durationSec: number,
    startOffset: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    const safePeak = Math.max(0.001, peakGain * this.gainScale());
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(safePeak, now + 0.008); // smooth 8ms attack
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.015);
  }

  private playTone(
    freq: number,
    durationSec: number,
    startOffset: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (this.muted) return;
    if (typeof window !== 'undefined' && (window as unknown as { __CINDERELLA_SAFE_MODE__?: boolean }).__CINDERELLA_SAFE_MODE__) {
      return;
    }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.scheduleTone(ctx, freq, durationSec, startOffset, type, peakGain);
          }
        })
        .catch(() => {});
      return;
    }

    if (ctx.state === 'running') {
      this.scheduleTone(ctx, freq, durationSec, startOffset, type, peakGain);
    }
  }

  public playTap(): void {
    this.playTone(620, 0.028, 0, 'sine', 0.06);
  }

  public playCorrect(): void {
    if (this.examMode) return;
    // Ascending C5 -> E5 -> G5 soft triad
    this.playTone(523.25, 0.14, 0, 'sine', 0.11);
    this.playTone(659.25, 0.16, 0.075, 'sine', 0.11);
    this.playTone(783.99, 0.24, 0.15, 'sine', 0.12);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(8); } catch {}
    }
  }

  public playRetry(): void {
    if (this.examMode) return;
    // Warm muted descending marimba (392 Hz -> 330 Hz), never punitive buzzer
    this.playTone(392.0, 0.14, 0, 'triangle', 0.09);
    this.playTone(329.63, 0.2, 0.095, 'triangle', 0.08);
  }

  public playMastery(): void {
    if (this.examMode) return;
    this.playTone(523.25, 0.16, 0, 'sine', 0.11);
    this.playTone(659.25, 0.16, 0.08, 'sine', 0.11);
    this.playTone(783.99, 0.18, 0.16, 'sine', 0.12);
    this.playTone(1046.5, 0.35, 0.25, 'sine', 0.13);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate([10, 40, 10]); } catch {}
    }
  }
}

export const sfxEngine = new ProceduralSfxEngine();
export const playTapSfx = () => sfxEngine.playTap();
