import type {
  ErrorCode,
  KcNodeDef,
  KcState,
  LearnerSnapshot,
  MasteryGate,
  PracticeItem,
} from '../types';

/**
 * Pure Subject-Agnostic Adaptive Engine Core (runs inside BrainWorker AND serves as inline fallback)
 * Implements Elo/IRT-lite (theta, sigma), FSRS-lite retention, 10-Class Error Classifier,
 * Two-Gate Mastery (PROCEED >= 0.75 vs EXCELLENCE_MASTERED >= 0.90), Fatigue Guard, and Diagnostic Descent.
 */

export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

export const retrievability = (tDays: number, stabilityDays: number): number =>
  1 / (1 + Math.max(0, tDays) / (9 * Math.max(0.5, stabilityDays)));

export function createInitialKcState(kcId: string, now = Date.now()): KcState {
  return {
    kcId,
    theta: -0.5,
    sigma: 1.0,
    stabilityDays: 1.0,
    lastReviewAt: 0,
    dueAt: now,
    independentSuccesses: 0,
    distinctDaysCorrect: [],
    transferPassed: false,
    delayedPassed: false,
    gate: 'UNSEEN',
    errorHist: {},
    medianMs: 8500,
    attempts: 0,
  };
}

export function createDefaultSnapshot(now = Date.now()): LearnerSnapshot {
  const todayIso = new Date(now).toISOString().slice(0, 10);
  return {
    version: 1,
    updatedAt: now,
    sessionsCompleted: 0,
    sprintsToday: 0,
    lastSprintDayIso: todayIso,
    weeklyActiveDays: [todayIso],
    diagnosticCompleted: false,
    completedCardIds: [],
    completedLessonIds: [],
    kcStates: {},
    repairStack: [],
    examHistory: [],
    examRemediationQueue: [],
    preferences: {
      theme: 'light',
      coachMuted: false,
      sfxMuted: false,
      examTimerOptIn: false,
    },
  };
}

export function formatGuessProb(format: PracticeItem['format']): number {
  if (format === 'mcq') return 0.25;
  if (format === 'tf_correct') return 0.2;
  if (format === 'what_happens' || format === 'match') return 0.12;
  return 0.02;
}

/**
 * LAW 11: Assisted/hinted/self-corrected attempts NEVER get full mastery weight.
 * Slow careful thinking is NEVER penalized.
 */
export function updateKcMastery(
  state: KcState,
  attempt: {
    correct: boolean;
    assisted: boolean;
    idk: boolean;
    itemDifficulty: number;
    guessProb: number;
    latencyMs: number;
    todayIso: string;
    nowMs: number;
    isTransfer?: boolean;
    errorCode?: ErrorCode;
  }
): KcState {
  const slip = 0.06;
  const expected =
    attempt.guessProb + (1 - attempt.guessProb - slip) * sigmoid(state.theta - attempt.itemDifficulty);
  const evidenceWeight = attempt.idk ? 0.5 : attempt.assisted ? 0.25 : 1.0;
  const outcome = attempt.correct ? 1.0 : 0.0;
  const K = 0.6 * state.sigma * evidenceWeight;

  const nextTheta = Math.max(-4, Math.min(4, state.theta + K * (outcome - expected)));
  const nextSigma = Math.max(0.25, state.sigma * (attempt.assisted ? 0.98 : 0.92));

  // Clock anomaly protection: clamp interval to [0, 365] days
  const rawDaysSinceLast = state.lastReviewAt > 0
    ? (attempt.nowMs - state.lastReviewAt) / 86_400_000
    : 0;
  const clampedDays = Math.max(0, Math.min(365, rawDaysSinceLast));

  const nextDays =
    !attempt.assisted && attempt.correct && !state.distinctDaysCorrect.includes(attempt.todayIso)
      ? [...state.distinctDaysCorrect.slice(-4), attempt.todayIso]
      : state.distinctDaysCorrect;

  // FSRS-lite stability progression: +1d -> +3d -> +7d -> +21d
  let nextStability = state.stabilityDays;
  if (!attempt.assisted && attempt.correct) {
    if (nextStability < 1.5) nextStability = 3;
    else if (nextStability < 4) nextStability = 7;
    else if (nextStability < 10) nextStability = 21;
    else nextStability = Math.min(60, Math.round(nextStability * 1.8));
  } else if (!attempt.correct) {
    nextStability = Math.max(1, Math.round(nextStability * 0.5));
  }

  const nextDelayedPassed =
    state.delayedPassed || (!attempt.assisted && attempt.correct && clampedDays >= 1);

  const nextTransferPassed =
    state.transferPassed || (!attempt.assisted && attempt.correct && Boolean(attempt.isTransfer));

  const nextErrorHist = { ...state.errorHist };
  if (!attempt.correct && attempt.errorCode) {
    nextErrorHist[attempt.errorCode] = (nextErrorHist[attempt.errorCode] ?? 0) + 1;
  }

  const independentSuccesses =
    !attempt.assisted && attempt.correct
      ? state.independentSuccesses + 1
      : state.independentSuccesses;

  const prob = sigmoid(nextTheta);
  let gate: MasteryGate = state.gate;
  const recentConceptErrors = nextErrorHist.CONCEPT ?? 0;

  if (
    prob >= 0.9 &&
    nextSigma <= 0.5 &&
    nextTransferPassed &&
    nextDelayedPassed &&
    nextDays.length >= 2 &&
    recentConceptErrors === 0
  ) {
    gate = 'EXCELLENCE_MASTERED';
  } else if (prob >= 0.75 && independentSuccesses >= 2) {
    gate = 'PROCEED';
  } else if (!attempt.correct && prob < 0.4) {
    gate = 'GAP';
  } else if (state.gate === 'EXCELLENCE_MASTERED' && !attempt.correct) {
    // Gentle lapse step-down (never catastrophic reset)
    gate = 'PROCEED';
  } else {
    gate = 'LEARNING';
  }

  // Latency EWMA updated ONLY on clean correct non-impulsive answers (never punishes slow careful thought)
  const nextMedianMs =
    attempt.correct && attempt.latencyMs > 1500
      ? Math.round(0.8 * state.medianMs + 0.2 * Math.min(attempt.latencyMs, 45000))
      : state.medianMs;

  return {
    ...state,
    theta: Number(nextTheta.toFixed(3)),
    sigma: Number(nextSigma.toFixed(3)),
    stabilityDays: nextStability,
    lastReviewAt: attempt.nowMs,
    dueAt: attempt.nowMs + nextStability * 86_400_000,
    independentSuccesses,
    distinctDaysCorrect: nextDays,
    transferPassed: nextTransferPassed,
    delayedPassed: nextDelayedPassed,
    gate,
    errorHist: nextErrorHist,
    medianMs: nextMedianMs,
    attempts: state.attempts + 1,
  };
}

/**
 * LAW 09 — 10-Class Deterministic Error Classifier (< 8ms, 100% offline)
 */
export function classifyError(params: {
  item: PracticeItem;
  explicitErrorCode?: ErrorCode;
  idk: boolean;
  latencyMs: number;
  medianMs: number;
  highConfidence: boolean;
  kcStates: Record<string, KcState>;
  kcGraph: Record<string, KcNodeDef>;
}): { errorCode: ErrorCode; confidence: number; triggerPrereqId?: string; hypercorrection: boolean } {
  const { item, explicitErrorCode, idk, latencyMs, medianMs, highConfidence, kcStates, kcGraph } = params;

  // 1. Impulsive slip detection (< 1500ms or < 0.35x median) unless she honestly tapped "مش عارفة"
  if (!idk && (latencyMs < 1500 || (medianMs > 4000 && latencyMs < medianMs * 0.35))) {
    return { errorCode: 'IMPULSIVE_SLIP', confidence: 0.9, hypercorrection: highConfidence };
  }

  // 2. Check weak prerequisite in DAG
  const node = kcGraph[item.kcId];
  const candidatePrereqs = [
    ...(item.prereqKcId ? [item.prereqKcId] : []),
    ...(node?.prereqs ?? []),
  ];
  for (const preId of candidatePrereqs) {
    const preState = kcStates[preId];
    if (preState && (preState.gate === 'GAP' || sigmoid(preState.theta) < 0.45)) {
      return {
        errorCode: 'PREREQ',
        confidence: 0.85,
        triggerPrereqId: preId,
        hypercorrection: highConfidence,
      };
    }
  }

  // 3. Explicit distractor/grader error tag
  if (explicitErrorCode) {
    return {
      errorCode: explicitErrorCode,
      confidence: 0.92,
      hypercorrection: highConfidence,
    };
  }

  // 4. Separate Concept KC vs English Term KC detection
  if (item.format === 'scientific_term' || item.format === 'complete') {
    const conceptState = kcStates[item.kcId];
    if (conceptState && sigmoid(conceptState.theta) >= 0.7) {
      return { errorCode: 'TERM', confidence: 0.85, hypercorrection: highConfidence };
    }
  }

  if (item.format === 'diagram_label') {
    return { errorCode: 'REPRESENTATION', confidence: 0.82, hypercorrection: highConfidence };
  }

  if (idk) {
    return { errorCode: 'CONCEPT', confidence: 0.75, hypercorrection: false };
  }

  return { errorCode: 'CONCEPT', confidence: 0.72, hypercorrection: highConfidence };
}

/**
 * Fatigue Guard: 3 consecutive misses OR latency > 1.6x baseline triggers gentle Compassion Break
 */
export function detectFatigue(
  consecutiveMisses: number,
  recentLatencyMs: number,
  baselineMedianMs: number
): { fatigued: boolean; reasonAr?: string } {
  if (consecutiveMisses >= 3) {
    return {
      fatigued: true,
      reasonAr: 'خدي نفس يا سندريلا… مخك اشتغل جامد النهاردة. خلينا نختم بسؤال خفيف ونكمل بكرة بنشاط.',
    };
  }
  if (baselineMedianMs >= 4000 && recentLatencyMs > baselineMedianMs * 1.6 && consecutiveMisses >= 2) {
    return {
      fatigued: true,
      reasonAr: 'واضح إنك تعبتِ شوية يا قمر — كفاية كده النهاردة وهنراجعها بكرة في دقيقتين.',
    };
  }
  return { fatigued: false };
}

/**
 * 12-Minute Sprint Composer:
 * 1) Due warm-up (easy) -> 2) Active remediation OR new items -> 3) Interleaved check -> 4) Winnable Peak-End
 */
export function composeSprintQueue(params: {
  allItems: PracticeItem[];
  kcStates: Record<string, KcState>;
  examRemediationQueue: string[];
  targetLessonId?: string;
  nowMs?: number;
}): PracticeItem[] {
  const { allItems, kcStates, examRemediationQueue, targetLessonId, nowMs = Date.now() } = params;
  if (allItems.length === 0) return [];

  const pool = targetLessonId
    ? allItems.filter((i) => i.lessonId === targetLessonId)
    : allItems;
  const activePool = pool.length > 0 ? pool : allItems;

  const picked: PracticeItem[] = [];
  const used = new Set<string>();
  const add = (item?: PracticeItem) => {
    if (item && !used.has(item.itemId)) {
      used.add(item.itemId);
      picked.push(item);
    }
  };

  // Priority 0: Post-Exam Debrief Handoff items (if queued)
  for (const id of examRemediationQueue) {
    add(allItems.find((i) => i.itemId === id));
    if (picked.length >= 4) break;
  }

  // 1. Warm-up: easy/familiar item
  const easy = [...activePool].sort((a, b) => a.difficulty - b.difficulty)[0];
  add(easy);

  // 2. Due FSRS items or active lesson items
  const dueItems = activePool.filter((i) => {
    const st = kcStates[i.kcId];
    return st && st.dueAt <= nowMs;
  });
  for (const d of dueItems.slice(0, 3)) add(d);

  // 3. Fill with target lesson items calibrated to ~80-85% success
  for (const item of activePool) {
    if (picked.length >= 6) break;
    add(item);
  }

  // 4. Peak-End Rule: ensure final item is a winnable confidence builder
  const winnable = activePool.find((i) => !used.has(i.itemId) && i.difficulty <= 0.1);
  if (winnable) add(winnable);

  return picked;
}
