import type { AdaptiveDirective, CommitBoundary } from '../types';

/**
 * LAW 22 — Autonomous Non-Blocking Adaptation: 3-Lane Command Bus & SafeCommitGate
 * - User input ALWAYS wins via monotonic `inputEpoch`
 * - Holds structural directives during active interaction locks
 * - Strict T0-T3 whitelist (T3 hard-blocked, Exam Mode observe-only)
 * - ADAPT_THRASH circuit breaker (> 5 structural in 60s or 3x flip-flop in 30s)
 */

export type InteractionLock =
  | 'POINTER_DOWN'
  | 'INPUT_FOCUSED'
  | 'ANIMATING'
  | 'DEEP_AUDIO_ACTIVE';

const PERMITTED_ACTIONS = new Set<AdaptiveDirective['action']>([
  'COACH_SAY',
  'PREFETCH',
  'SET_PACE',
  'INSERT_REMEDIAL',
  'PUSH_PREREQ_DETOUR',
  'SET_SCAFFOLD',
  'REORDER_QUEUE',
  'FATIGUE_BREAK',
  'SET_TOMORROW_PLAN',
  'UPDATE_MASTERY_GATE',
]);

type DirectiveHandler = (directive: AdaptiveDirective) => void;

export class SafeCommitGate {
  private inputEpoch = 0;
  private locks = new Set<InteractionLock>();
  private examModeActive = false;
  private pending = new Map<string, AdaptiveDirective>();
  private seenIdem = new Set<string>();
  private structuralTimestamps: number[] = [];
  private slotHistory = new Map<string, number[]>();
  private pausedUntil = 0;
  private handlers: DirectiveHandler[] = [];

  public onCommit(handler: DirectiveHandler): () => void {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  public bumpInputEpoch(): number {
    this.inputEpoch += 1;
    return this.inputEpoch;
  }

  public getInputEpoch(): number {
    return this.inputEpoch;
  }

  public acquireLock(lock: InteractionLock): void {
    this.locks.add(lock);
  }

  public releaseLock(lock: InteractionLock): void {
    this.locks.delete(lock);
    if (this.locks.size === 0) {
      requestAnimationFrame(() => this.flush('now-safe'));
    }
  }

  public setExamMode(active: boolean): void {
    this.examModeActive = active;
    if (active) {
      this.pending.clear();
    }
  }

  public isCircuitBroken(now = Date.now()): boolean {
    return now < this.pausedUntil;
  }

  public enqueue(directive: AdaptiveDirective): boolean {
    const now = Date.now();

    // T3 Hard Block & Exam Mode Observe-Only Enforcement (LAW 12 & 22)
    if (directive.tier === 'T3' || !PERMITTED_ACTIONS.has(directive.action)) {
      return false;
    }
    if (this.examModeActive) {
      return false;
    }

    // Deduplication by idempotency key
    if (this.seenIdem.has(directive.idem)) {
      return false;
    }

    // Expiry check
    if (now - directive.createdAt > directive.ttlMs) {
      return false;
    }

    // User input always wins: drop stale input-epoch directives touching active slots
    if (directive.inputEpoch < this.inputEpoch && directive.tier === 'T1') {
      return false;
    }

    // Circuit Breaker (ADAPT_THRASH)
    if (directive.tier === 'T1' || directive.tier === 'T2') {
      if (this.isCircuitBroken(now)) {
        return false;
      }
      this.structuralTimestamps = this.structuralTimestamps.filter((t) => now - t < 60_000);
      this.structuralTimestamps.push(now);

      const slotHits = (this.slotHistory.get(directive.slot) ?? []).filter((t) => now - t < 30_000);
      slotHits.push(now);
      this.slotHistory.set(directive.slot, slotHits);

      if (this.structuralTimestamps.length > 5 || slotHits.length >= 3) {
        this.pausedUntil = now + 60_000;
        this.pending.clear();
        return false;
      }
    }

    // Latest-wins per slot
    this.pending.set(directive.slot, directive);

    if (directive.boundary === 'now-safe' && this.locks.size === 0) {
      this.flush('now-safe');
    }
    return true;
  }

  public flush(boundary: CommitBoundary): void {
    if (this.examModeActive || this.locks.size > 0) return;
    const now = Date.now();

    const toCommit: AdaptiveDirective[] = [];
    for (const [slot, dir] of this.pending.entries()) {
      if (now - dir.createdAt > dir.ttlMs) {
        this.pending.delete(slot);
        continue;
      }
      const eligible =
        boundary === 'session-boundary' ||
        (boundary === 'card-boundary' && dir.boundary !== 'session-boundary') ||
        (boundary === 'now-safe' && dir.boundary === 'now-safe');

      if (eligible) {
        toCommit.push(dir);
        this.pending.delete(slot);
      }
    }

    for (const dir of toCommit) {
      this.seenIdem.add(dir.idem);
      if (this.seenIdem.size > 400) {
        const first = this.seenIdem.values().next().value;
        if (first) this.seenIdem.delete(first);
      }
      for (const h of this.handlers) {
        try {
          h(dir);
        } catch {
          // Isolate handler faults
        }
      }
    }
  }
}

export const safeCommitGate = new SafeCommitGate();
