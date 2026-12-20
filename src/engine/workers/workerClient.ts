import {
  classifyError,
  composeSprintQueue,
  createDefaultSnapshot,
  createInitialKcState,
  detectFatigue,
  formatGuessProb,
  updateKcMastery,
} from '../adaptive/core';
import type {
  AdaptiveDirective,
  CrashBreadcrumb,
  DomainEvent,
  ErrorCode,
  KcNodeDef,
  KcState,
  LearnerSnapshot,
  PracticeItem,
} from '../types';

/**
 * Dual-Worker Bridge with Heartbeats, Auto-Respawn, and Seamless Inline Fallback (LAW 22, 23, 24)
 */

const FALLBACK_STORAGE_KEY = 'cinderella_fallback_snapshot_v1';

interface PendingReq {
  resolve: (val: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

class WorkerClient {
  private storeWorker: Worker | null = null;
  private brainWorker: Worker | null = null;
  private reqCounter = 0;
  private storePending = new Map<number, PendingReq>();
  private brainPending = new Map<number, PendingReq>();
  private heartbeatInterval: number | null = null;
  private memorySnapshot: LearnerSnapshot = createDefaultSnapshot();
  private memoryBreadcrumbs: CrashBreadcrumb[] = [];
  private idbFallbackActive = false;

  public start(): void {
    this.spawnStoreWorker();
    this.spawnBrainWorker();

    if (this.heartbeatInterval === null && typeof window !== 'undefined') {
      this.heartbeatInterval = window.setInterval(() => {
        const visible = document.visibilityState === 'visible';
        if (this.storeWorker) {
          this.sendStore('PING', { visible }, 4000).catch(() => {
            this.respawnStoreWorker();
          });
        }
        if (this.brainWorker) {
          this.sendBrain('PING', {}, 3000).catch(() => {
            this.respawnBrainWorker();
          });
        }
      }, 1500);
    }
  }

  private spawnStoreWorker(): void {
    try {
      this.storeWorker = new Worker(new URL('./store.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.storeWorker.onmessage = (e) => {
        const { id, ok, ...rest } = e.data || {};
        const p = this.storePending.get(id);
        if (!p) return;
        window.clearTimeout(p.timer);
        this.storePending.delete(id);
        if (ok) p.resolve(rest);
        else p.reject(new Error(rest.error || 'StoreWorker error'));
      };
      this.storeWorker.onerror = () => {
        this.idbFallbackActive = true;
        this.respawnStoreWorker();
      };
    } catch {
      this.idbFallbackActive = true;
      this.storeWorker = null;
    }
  }

  private respawnStoreWorker(): void {
    if (this.storeWorker) {
      try { this.storeWorker.terminate(); } catch {}
      this.storeWorker = null;
    }
    for (const [, p] of this.storePending) {
      window.clearTimeout(p.timer);
      p.reject(new Error('StoreWorker respawned'));
    }
    this.storePending.clear();
    if (!this.idbFallbackActive) {
      this.spawnStoreWorker();
    }
  }

  private spawnBrainWorker(): void {
    try {
      this.brainWorker = new Worker(new URL('./brain.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.brainWorker.onmessage = (e) => {
        const { id, ok, ...rest } = e.data || {};
        const p = this.brainPending.get(id);
        if (!p) return;
        window.clearTimeout(p.timer);
        this.brainPending.delete(id);
        if (ok) p.resolve(rest);
        else p.reject(new Error(rest.error || 'BrainWorker error'));
      };
      this.brainWorker.onerror = () => {
        this.respawnBrainWorker();
      };
    } catch {
      this.brainWorker = null;
    }
  }

  private respawnBrainWorker(): void {
    if (this.brainWorker) {
      try { this.brainWorker.terminate(); } catch {}
      this.brainWorker = null;
    }
    for (const [, p] of this.brainPending) {
      window.clearTimeout(p.timer);
      p.reject(new Error('BrainWorker respawned'));
    }
    this.brainPending.clear();
    this.spawnBrainWorker();
  }

  private sendStore<T>(type: string, payload: unknown, timeoutMs = 4000): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.storeWorker || this.idbFallbackActive) {
        reject(new Error('StoreWorker unavailable'));
        return;
      }
      const id = ++this.reqCounter;
      const timer = window.setTimeout(() => {
        this.storePending.delete(id);
        reject(new Error(`StoreWorker timeout on ${type}`));
      }, timeoutMs);
      this.storePending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      });
      this.storeWorker.postMessage({ id, type, payload });
    });
  }

  private sendBrain<T>(type: string, payload: unknown, timeoutMs = 2500): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.brainWorker) {
        reject(new Error('BrainWorker unavailable'));
        return;
      }
      const id = ++this.reqCounter;
      const timer = window.setTimeout(() => {
        this.brainPending.delete(id);
        reject(new Error(`BrainWorker timeout on ${type}`));
      }, timeoutMs);
      this.brainPending.set(id, {
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      });
      this.brainWorker.postMessage({ id, type, payload });
    });
  }

  public async loadSnapshot(): Promise<LearnerSnapshot> {
    try {
      const res = await this.sendStore<{ snapshot: LearnerSnapshot }>('INIT', {});
      this.memorySnapshot = res.snapshot;
      return res.snapshot;
    } catch {
      try {
        const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
        if (raw) {
          this.memorySnapshot = JSON.parse(raw) as LearnerSnapshot;
        }
      } catch {}
      return this.memorySnapshot;
    }
  }

  public async commitSnapshot(snapshot: LearnerSnapshot, domainEvent?: DomainEvent): Promise<void> {
    this.memorySnapshot = snapshot;
    try {
      await this.sendStore('COMMIT', { snapshot, domainEvent });
    } catch {
      try {
        localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {}
    }
  }

  public async logBreadcrumb(code: string, route: string, detail: string): Promise<void> {
    const crumb: CrashBreadcrumb = { ts: Date.now(), code, route, detail: detail.slice(0, 240) };
    this.memoryBreadcrumbs = [...this.memoryBreadcrumbs.slice(-29), crumb];
    try {
      await this.sendStore('LOG_BREADCRUMB', crumb, 2000);
    } catch {}
  }

  public async exportBackup(): Promise<string> {
    try {
      const res = await this.sendStore<{ backup: unknown }>('EXPORT_BACKUP', {});
      return JSON.stringify(res.backup, null, 2);
    } catch {
      return JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          schema: 'cinderella-backup-v1',
          snapshot: this.memorySnapshot,
          breadcrumbs: this.memoryBreadcrumbs,
        },
        null,
        2
      );
    }
  }

  public async importBackup(jsonText: string): Promise<LearnerSnapshot> {
    const parsed = JSON.parse(jsonText);
    const snapshot = (parsed.snapshot ?? parsed) as LearnerSnapshot;
    if (!snapshot || typeof snapshot.kcStates !== 'object') {
      throw new Error('ملف النسخة الاحتياطية غير صالح.');
    }
    try {
      const res = await this.sendStore<{ snapshot: LearnerSnapshot }>('IMPORT_BACKUP', { snapshot });
      this.memorySnapshot = res.snapshot;
      return res.snapshot;
    } catch {
      this.memorySnapshot = snapshot;
      try {
        localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {}
      return snapshot;
    }
  }

  public async getBreadcrumbs(): Promise<CrashBreadcrumb[]> {
    try {
      const res = await this.sendStore<{ breadcrumbs: CrashBreadcrumb[] }>('GET_BREADCRUMBS', {});
      return res.breadcrumbs;
    } catch {
      return this.memoryBreadcrumbs;
    }
  }

  public async evaluateAttempt(payload: {
    item: PracticeItem;
    correct: boolean;
    assisted: boolean;
    idk: boolean;
    highConfidence: boolean;
    latencyMs: number;
    explicitErrorCode?: ErrorCode;
    kcStates: Record<string, KcState>;
    kcGraph: Record<string, KcNodeDef>;
    consecutiveMisses: number;
    inputEpoch: number;
    todayIso: string;
  }): Promise<{
    updatedKc: KcState;
    updatedTermKc?: KcState;
    diagnosis: { errorCode: ErrorCode; confidence: number; triggerPrereqId?: string; hypercorrection: boolean } | null;
    directives: AdaptiveDirective[];
  }> {
    try {
      return await this.sendBrain('EVALUATE_ATTEMPT', payload, 2000);
    } catch {
      // Seamless inline fallback using identical adaptive/core.ts module (LAW 22)
      const nowMs = Date.now();
      const currentKc = payload.kcStates[payload.item.kcId] ?? createInitialKcState(payload.item.kcId, nowMs);
      const diagnosis = payload.correct
        ? null
        : classifyError({
            item: payload.item,
            explicitErrorCode: payload.explicitErrorCode,
            idk: payload.idk,
            latencyMs: payload.latencyMs,
            medianMs: currentKc.medianMs,
            highConfidence: payload.highConfidence,
            kcStates: payload.kcStates,
            kcGraph: payload.kcGraph,
          });
      const updatedKc = updateKcMastery(currentKc, {
        correct: payload.correct,
        assisted: payload.assisted,
        idk: payload.idk,
        itemDifficulty: payload.item.difficulty,
        guessProb: formatGuessProb(payload.item.format),
        latencyMs: payload.latencyMs,
        todayIso: payload.todayIso,
        nowMs,
        isTransfer: payload.item.isTransfer,
        errorCode: diagnosis?.errorCode,
      });
      const updatedTermKc =
        payload.item.termKcId && (payload.correct || diagnosis?.errorCode === 'TERM')
          ? updateKcMastery(
              payload.kcStates[payload.item.termKcId] ?? createInitialKcState(payload.item.termKcId, nowMs),
              {
                correct: payload.correct,
                assisted: payload.assisted,
                idk: payload.idk,
                itemDifficulty: payload.item.difficulty,
                guessProb: formatGuessProb(payload.item.format),
                latencyMs: payload.latencyMs,
                todayIso: payload.todayIso,
                nowMs,
                errorCode: diagnosis?.errorCode,
              }
            )
          : undefined;
      const fatigue = detectFatigue(
        payload.correct ? 0 : payload.consecutiveMisses + 1,
        payload.latencyMs,
        currentKc.medianMs
      );
      const directives: AdaptiveDirective[] = [];
      if (fatigue.fatigued) {
        directives.push({
          id: `inline-fatigue-${nowMs}`,
          idem: `fatigue-${payload.todayIso}-${Math.floor(nowMs / 60000)}`,
          tier: 'T1',
          lane: 'ADAPT',
          boundary: 'card-boundary',
          slot: 'session-flow',
          action: 'FATIGUE_BREAK',
          payload: { reasonAr: fatigue.reasonAr },
          reasonAr: 'استراحة قصيرة لحماية تركيزك',
          inputEpoch: payload.inputEpoch,
          createdAt: nowMs,
          ttlMs: 15_000,
        });
      }
      return { updatedKc, updatedTermKc, diagnosis, directives };
    }
  }

  public async composeSprint(payload: {
    allItems: PracticeItem[];
    kcStates: Record<string, KcState>;
    examRemediationQueue: string[];
    targetLessonId?: string;
  }): Promise<PracticeItem[]> {
    try {
      const res = await this.sendBrain<{ queue: PracticeItem[] }>('COMPOSE_SPRINT', payload, 2000);
      return res.queue;
    } catch {
      return composeSprintQueue(payload);
    }
  }
}

export const workerClient = new WorkerClient();
