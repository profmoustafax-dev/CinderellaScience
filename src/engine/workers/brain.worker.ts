import {
  classifyError,
  composeSprintQueue,
  detectFatigue,
  formatGuessProb,
  updateKcMastery,
  createInitialKcState,
} from '../adaptive/core';
import type {
  AdaptiveDirective,
  ErrorCode,
  KcNodeDef,
  KcState,
  PracticeItem,
} from '../types';

/**
 * BRAIN WORKER — Disposable Off-Thread Adaptive Compute (LAW 22)
 * Never touches DOM. Emits typed Directives for SafeCommitGate.
 */

self.onmessage = (event: MessageEvent) => {
  const { id, type, payload } = event.data || {};
  const t0 = performance.now();

  try {
    if (type === 'PING') {
      self.postMessage({ id, ok: true, type: 'PONG', ts: Date.now() });
      return;
    }

    if (type === 'EVALUATE_ATTEMPT') {
      const {
        item,
        correct,
        assisted,
        idk,
        highConfidence,
        latencyMs,
        explicitErrorCode,
        kcStates,
        kcGraph,
        consecutiveMisses,
        inputEpoch,
        todayIso,
      } = payload as {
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
      };

      const nowMs = Date.now();
      const currentKc = kcStates[item.kcId] ?? createInitialKcState(item.kcId, nowMs);
      const diagnosis = correct
        ? null
        : classifyError({
            item,
            explicitErrorCode,
            idk,
            latencyMs,
            medianMs: currentKc.medianMs,
            highConfidence,
            kcStates,
            kcGraph,
          });

      const updatedKc = updateKcMastery(currentKc, {
        correct,
        assisted,
        idk,
        itemDifficulty: item.difficulty,
        guessProb: formatGuessProb(item.format),
        latencyMs,
        todayIso,
        nowMs,
        isTransfer: item.isTransfer,
        errorCode: diagnosis?.errorCode,
      });

      const updatedTermKc =
        item.termKcId && (correct || diagnosis?.errorCode === 'TERM')
          ? updateKcMastery(kcStates[item.termKcId] ?? createInitialKcState(item.termKcId, nowMs), {
              correct,
              assisted,
              idk,
              itemDifficulty: item.difficulty,
              guessProb: formatGuessProb(item.format),
              latencyMs,
              todayIso,
              nowMs,
              errorCode: diagnosis?.errorCode,
            })
          : undefined;

      const directives: AdaptiveDirective[] = [];
      const fatigue = detectFatigue(
        correct ? 0 : consecutiveMisses + 1,
        latencyMs,
        currentKc.medianMs
      );

      if (fatigue.fatigued) {
        directives.push({
          id: `dir-fatigue-${nowMs}`,
          idem: `fatigue-${todayIso}-${Math.floor(nowMs / 60000)}`,
          tier: 'T1',
          lane: 'ADAPT',
          boundary: 'card-boundary',
          slot: 'session-flow',
          action: 'FATIGUE_BREAK',
          payload: { reasonAr: fatigue.reasonAr },
          reasonAr: 'استراحة قصيرة لحماية تركيزك',
          inputEpoch,
          createdAt: nowMs,
          ttlMs: 15_000,
        });
      } else if (diagnosis?.errorCode === 'PREREQ' && diagnosis.triggerPrereqId) {
        directives.push({
          id: `dir-prereq-${nowMs}`,
          idem: `prereq-${diagnosis.triggerPrereqId}-${item.itemId}`,
          tier: 'T1',
          lane: 'ADAPT',
          boundary: 'card-boundary',
          slot: 'detour',
          action: 'PUSH_PREREQ_DETOUR',
          payload: { targetKcId: diagnosis.triggerPrereqId, fromItemId: item.itemId },
          reasonAr: 'نثبّت الأساس الأول ونرجع فوراً',
          inputEpoch,
          createdAt: nowMs,
          ttlMs: 20_000,
        });
      } else if (!correct && diagnosis) {
        directives.push({
          id: `dir-coach-${nowMs}`,
          idem: `coach-${diagnosis.errorCode}-${item.itemId}-${Math.floor(nowMs / 5000)}`,
          tier: 'T0',
          lane: 'ADAPT',
          boundary: 'now-safe',
          slot: 'coach',
          action: 'COACH_SAY',
          payload: {
            phraseKey:
              diagnosis.errorCode === 'IMPULSIVE_SLIP'
                ? 'slow_down'
                : diagnosis.errorCode === 'TERM'
                  ? 'term_focus'
                  : diagnosis.hypercorrection
                    ? 'hypercorrection_surprise'
                    : 'gentle_retry',
          },
          inputEpoch,
          createdAt: nowMs,
          ttlMs: 8_000,
        });
      }

      self.postMessage({
        id,
        ok: true,
        computeMs: Number((performance.now() - t0).toFixed(2)),
        updatedKc,
        updatedTermKc,
        diagnosis,
        directives,
      });
      return;
    }

    if (type === 'COMPOSE_SPRINT') {
      const queue = composeSprintQueue(payload);
      self.postMessage({
        id,
        ok: true,
        computeMs: Number((performance.now() - t0).toFixed(2)),
        queue,
      });
      return;
    }

    self.postMessage({ id, ok: false, error: `Unknown brain command: ${type}` });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'BrainWorker failure',
    });
  }
};
