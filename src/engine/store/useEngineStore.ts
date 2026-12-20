import { create } from 'zustand';
import type {
  AdaptiveDirective,
  CoachPhraseBank,
  ExamBlueprint,
  ExamRecord,
  GlossaryEntry,
  KcNodeDef,
  KcState,
  LearnerSnapshot,
  PracticeItem,
  SubjectPackManifest,
  UnitPack,
} from '../types';
import { createDefaultSnapshot, createInitialKcState } from '../adaptive/core';
import { workerClient } from '../workers/workerClient';
import { audioArbitrator } from '../audio/AudioArbitrator';
import { sfxEngine } from '../audio/sfx';
import { safeCommitGate } from '../adaptive/SafeCommitGate';
import { offlineManager } from '../pwa/usePWAInstall';

export interface ActiveToast {
  id: string;
  textAr: string;
  undoAction?: () => void;
}

interface EngineState {
  booted: boolean;
  loadingError: string | null;
  route: string;
  packBasePath: string;
  manifest: SubjectPackManifest | null;
  kcGraph: Record<string, KcNodeDef>;
  glossary: Record<string, GlossaryEntry>;
  units: Record<string, UnitPack>;
  exams: Record<string, ExamBlueprint>;
  snapshot: LearnerSnapshot;
  offlineUnits: Record<string, boolean>;
  uiGuideOpen: boolean;
  activeToast: ActiveToast | null;
  activeTermPopover: { v: string; arGloss: string; termKcId: string; extra?: GlossaryEntry } | null;

  boot: (subjectId: string) => Promise<void>;
  navigate: (hashRoute: string) => void;
  toggleTheme: () => void;
  toggleCoachMute: () => void;
  toggleSfxMute: () => void;
  setUiGuideOpen: (open: boolean) => void;
  openTermPopover: (term: { v: string; arGloss: string; termKcId: string }) => void;
  closeTermPopover: () => void;
  dismissToast: () => void;
  showToast: (textAr: string, undoAction?: () => void) => void;

  markCardCompleted: (cardId: string, lessonId: string, totalCardsInLesson: number) => void;
  recordAttempt: (params: {
    item: PracticeItem;
    correct: boolean;
    assisted: boolean;
    idk: boolean;
    highConfidence: boolean;
    latencyMs: number;
    explicitErrorCode?: import('../types').ErrorCode;
    consecutiveMisses: number;
  }) => Promise<{
    updatedKc: KcState;
    diagnosis: { errorCode: import('../types').ErrorCode; confidence: number; triggerPrereqId?: string; hypercorrection: boolean } | null;
  }>;
  completeDiagnostic: (updates: Record<string, KcState>) => void;
  submitExamResult: (record: ExamRecord) => void;
  queueExamRemediation: (itemIds: string[]) => void;
  clearExamRemediationItem: (itemId: string) => void;
  pushDetour: (detour: import('../types').RepairDetour) => void;
  popDetour: () => import('../types').RepairDetour | undefined;
  finishSprint: () => void;
  downloadUnitOffline: (unitId: string) => Promise<void>;
  purgeAudioCache: () => Promise<void>;
  importBackupJson: (jsonText: string) => Promise<void>;
}

const HASH_KEY = 'cinderella_lastGoodHash';

function getCurrentHash(): string {
  const h = window.location.hash;
  return h && h.startsWith('#/') ? h : '#/';
}

export const useEngineStore = create<EngineState>((set, get) => ({
  booted: false,
  loadingError: null,
  route: getCurrentHash(),
  packBasePath: './subjects/science-prep1',
  manifest: null,
  kcGraph: {},
  glossary: {},
  units: {},
  exams: {},
  snapshot: createDefaultSnapshot(),
  offlineUnits: {},
  uiGuideOpen: false,
  activeToast: null,
  activeTermPopover: null,

  boot: async (subjectId: string) => {
    const base = `./subjects/${subjectId}`;
    workerClient.start();
    void offlineManager.registerServiceWorker();

    try {
      const [snapshot, manifestRes, skillsRes, glossaryRes, coachRes] = await Promise.all([
        workerClient.loadSnapshot(),
        fetch(`${base}/manifest.json`),
        fetch(`${base}/skills.json`),
        fetch(`${base}/glossary.json`),
        fetch(`${base}/coach-phrases.json`),
      ]);

      if (!manifestRes.ok) throw new Error('تعذر تحميل بيانات المنهج');

      const { SubjectPackManifestSchema, UnitPackSchema, ExamBlueprintSchema } = await import(
        '../validation/schemas'
      );
      const manifestRaw = await manifestRes.json();
      const manifest = SubjectPackManifestSchema.parse(manifestRaw);
      const skillsArr = (await skillsRes.json()) as KcNodeDef[];
      const kcGraph: Record<string, KcNodeDef> = {};
      for (const s of skillsArr) kcGraph[s.kcId] = s;

      const glossaryArr = (await glossaryRes.json()) as GlossaryEntry[];
      const glossary: Record<string, GlossaryEntry> = {};
      for (const g of glossaryArr) glossary[g.termKcId] = g;

      if (coachRes.ok) {
        const bank = (await coachRes.json()) as CoachPhraseBank;
        audioArbitrator.setPhraseBank(bank);
      }

      // Load all ready units & exams statically
      const units: Record<string, UnitPack> = {};
      const offlineUnits: Record<string, boolean> = {};
      for (const u of manifest.units) {
        if (u.status === 'ready') {
          const uRes = await fetch(`${base}/${u.dataFile}`);
          if (uRes.ok) {
            const parsed = UnitPackSchema.parse(await uRes.json()) as unknown as UnitPack;
            units[u.unitId] = parsed;
            offlineUnits[u.unitId] = await offlineManager.checkUrlsCached([`${base}/${u.dataFile}`]);
          }
        }
      }

      const exams: Record<string, ExamBlueprint> = {};
      for (const ex of manifest.exams) {
        const exRes = await fetch(`${base}/${ex.dataFile}`);
        if (exRes.ok) {
          const parsed = ExamBlueprintSchema.parse(await exRes.json()) as unknown as ExamBlueprint;
          exams[ex.examId] = parsed;
        }
      }

      // Apply persisted theme & audio settings
      if (snapshot.preferences.theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      audioArbitrator.setMuted(snapshot.preferences.coachMuted);
      audioArbitrator.setSessionCount(snapshot.sessionsCompleted + 1);
      sfxEngine.setMuted(snapshot.preferences.sfxMuted);
      const firstAudio = manifest.units[0]?.lessons[0]?.audioFiles[0];
      if (firstAudio) {
        void audioArbitrator.probeAudioPack(`${base}/${firstAudio}`);
      }

      // Register SafeCommitGate handler
      safeCommitGate.onCommit((dir: AdaptiveDirective) => {
        if (dir.action === 'COACH_SAY' && typeof dir.payload.phraseKey === 'string') {
          void audioArbitrator.coachSay(dir.payload.phraseKey, { eventKind: 'error' });
        } else if (dir.action === 'FATIGUE_BREAK' && dir.reasonAr) {
          get().showToast(dir.reasonAr);
        }
      });

      // Request persistent storage after Session 1 (LAW 21)
      if (snapshot.sessionsCompleted >= 1) {
        void offlineManager.requestPersistentStorage();
      }

      set({
        booted: true,
        loadingError: null,
        packBasePath: base,
        manifest,
        kcGraph,
        glossary,
        units,
        exams,
        snapshot,
        offlineUnits,
        route: getCurrentHash(),
      });

      // Signal outer framework-free boot.js that React booted cleanly
      (window as unknown as { __CINDERELLA_MARK_BOOT_OK__?: () => void }).__CINDERELLA_MARK_BOOT_OK__?.();
    } catch (err) {
      set({
        booted: true,
        loadingError: err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل المنهج',
      });
    }
  },

  navigate: (hashRoute: string) => {
    const clean = hashRoute.startsWith('#/') ? hashRoute : `#/${hashRoute.replace(/^#?\/?/, '')}`;
    audioArbitrator.bargeIn();
    window.location.hash = clean;
    try {
      if (!clean.startsWith('#/exam/')) {
        localStorage.setItem(HASH_KEY, clean);
      }
    } catch {}
    set({ route: clean, uiGuideOpen: false, activeTermPopover: null });
    safeCommitGate.flush('card-boundary');
  },

  toggleTheme: () => {
    const cur = get().snapshot;
    const nextTheme = cur.preferences.theme === 'light' ? 'dark' : 'light';
    if (nextTheme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    try { localStorage.setItem('cinderella_theme', nextTheme); } catch {}
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      preferences: { ...cur.preferences, theme: nextTheme },
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `pref-theme-${Date.now()}`,
      ts: Date.now(),
      type: 'PREF_UPDATED',
      payload: { theme: nextTheme },
    });
  },

  toggleCoachMute: () => {
    const cur = get().snapshot;
    const muted = !cur.preferences.coachMuted;
    audioArbitrator.setMuted(muted);
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      preferences: { ...cur.preferences, coachMuted: muted },
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next);
  },

  toggleSfxMute: () => {
    const cur = get().snapshot;
    const muted = !cur.preferences.sfxMuted;
    sfxEngine.setMuted(muted);
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      preferences: { ...cur.preferences, sfxMuted: muted },
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next);
  },

  setUiGuideOpen: (open) => {
    audioArbitrator.bargeIn();
    set({ uiGuideOpen: open });
  },

  openTermPopover: (term) => {
    const extra = get().glossary[term.termKcId];
    set({ activeTermPopover: { ...term, extra } });
    if (extra?.audioSrc) {
      void audioArbitrator.playTermPronunciation(term.v, `${get().packBasePath}/${extra.audioSrc}`);
    } else {
      void audioArbitrator.playTermPronunciation(term.v);
    }
  },

  closeTermPopover: () => set({ activeTermPopover: null }),

  dismissToast: () => set({ activeToast: null }),

  showToast: (textAr, undoAction) => {
    const id = `toast-${Date.now()}`;
    set({ activeToast: { id, textAr, undoAction } });
    window.setTimeout(() => {
      if (get().activeToast?.id === id) {
        set({ activeToast: null });
      }
    }, 4500);
  },

  markCardCompleted: (cardId, lessonId, totalCardsInLesson) => {
    const cur = get().snapshot;
    const completedCardIds = cur.completedCardIds.includes(cardId)
      ? cur.completedCardIds
      : [...cur.completedCardIds, cardId];

    const lessonDoneCount = completedCardIds.filter((c) => c.startsWith(lessonId)).length;
    const completedLessonIds =
      lessonDoneCount >= totalCardsInLesson && !cur.completedLessonIds.includes(lessonId)
        ? [...cur.completedLessonIds, lessonId]
        : cur.completedLessonIds;

    const todayIso = new Date().toISOString().slice(0, 10);
    const weeklyActiveDays = cur.weeklyActiveDays.includes(todayIso)
      ? cur.weeklyActiveDays
      : [...cur.weeklyActiveDays.slice(-6), todayIso];

    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      completedCardIds,
      completedLessonIds,
      weeklyActiveDays,
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `card-${cardId}-${Date.now()}`,
      ts: Date.now(),
      type: 'CARD_COMPLETED',
      payload: { cardId, lessonId },
    });
  },

  recordAttempt: async ({
    item,
    correct,
    assisted,
    idk,
    highConfidence,
    latencyMs,
    explicitErrorCode,
    consecutiveMisses,
  }) => {
    const { snapshot, kcGraph } = get();
    const todayIso = new Date().toISOString().slice(0, 10);
    const res = await workerClient.evaluateAttempt({
      item,
      correct,
      assisted,
      idk,
      highConfidence,
      latencyMs,
      explicitErrorCode,
      kcStates: snapshot.kcStates,
      kcGraph,
      consecutiveMisses,
      inputEpoch: safeCommitGate.getInputEpoch(),
      todayIso,
    });

    const nextKcStates = {
      ...snapshot.kcStates,
      [res.updatedKc.kcId]: res.updatedKc,
    };
    if (res.updatedTermKc) {
      nextKcStates[res.updatedTermKc.kcId] = res.updatedTermKc;
    }

    const nextSnapshot: LearnerSnapshot = {
      ...snapshot,
      updatedAt: Date.now(),
      kcStates: nextKcStates,
    };

    set({ snapshot: nextSnapshot });
    void workerClient.commitSnapshot(nextSnapshot, {
      eventId: `att-${item.itemId}-${Date.now()}`,
      ts: Date.now(),
      type: 'ATTEMPT_RECORDED',
      payload: {
        itemId: item.itemId,
        kcId: item.kcId,
        correct,
        assisted,
        idk,
        errorCode: res.diagnosis?.errorCode ?? null,
      },
    });

    for (const dir of res.directives) {
      safeCommitGate.enqueue(dir);
    }

    return { updatedKc: res.updatedKc, diagnosis: res.diagnosis };
  },

  completeDiagnostic: (updates) => {
    const cur = get().snapshot;
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      diagnosticCompleted: true,
      kcStates: { ...cur.kcStates, ...updates },
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `diag-${Date.now()}`,
      ts: Date.now(),
      type: 'DIAGNOSTIC_COMPLETED',
      payload: { count: Object.keys(updates).length },
    });
  },

  submitExamResult: (record) => {
    const cur = get().snapshot;
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      sessionsCompleted: cur.sessionsCompleted + 1,
      examHistory: [...cur.examHistory.slice(-19), record],
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `exam-${record.examId}-${record.completedAt}`,
      ts: Date.now(),
      type: 'EXAM_SUBMITTED',
      payload: { examId: record.examId, score: record.score, total: record.totalMarks },
    });
  },

  queueExamRemediation: (itemIds) => {
    const cur = get().snapshot;
    const merged = Array.from(new Set([...itemIds, ...cur.examRemediationQueue]));
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      examRemediationQueue: merged,
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next);
  },

  clearExamRemediationItem: (itemId) => {
    const cur = get().snapshot;
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      examRemediationQueue: cur.examRemediationQueue.filter((id) => id !== itemId),
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next);
  },

  pushDetour: (detour) => {
    const cur = get().snapshot;
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      repairStack: [...cur.repairStack, detour],
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `detour-push-${Date.now()}`,
      ts: Date.now(),
      type: 'DETOUR_PUSHED',
      payload: { targetKcId: detour.targetKcId, returnTo: detour.returnTo },
    });
  },

  popDetour: () => {
    const cur = get().snapshot;
    if (cur.repairStack.length === 0) return undefined;
    const top = cur.repairStack[cur.repairStack.length - 1];
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      repairStack: cur.repairStack.slice(0, -1),
    };
    set({ snapshot: next });
    void workerClient.commitSnapshot(next, {
      eventId: `detour-pop-${Date.now()}`,
      ts: Date.now(),
      type: 'DETOUR_POPPED',
      payload: { targetKcId: top.targetKcId },
    });
    return top;
  },

  finishSprint: () => {
    const cur = get().snapshot;
    const todayIso = new Date().toISOString().slice(0, 10);
    const sprintsToday = cur.lastSprintDayIso === todayIso ? cur.sprintsToday + 1 : 1;
    const next: LearnerSnapshot = {
      ...cur,
      updatedAt: Date.now(),
      sessionsCompleted: cur.sessionsCompleted + 1,
      sprintsToday,
      lastSprintDayIso: todayIso,
    };
    set({ snapshot: next });
    audioArbitrator.setSessionCount(next.sessionsCompleted + 1);
    void workerClient.commitSnapshot(next, {
      eventId: `sprint-${Date.now()}`,
      ts: Date.now(),
      type: 'SPRINT_FINISHED',
      payload: { sprintsToday },
    });
    void offlineManager.requestPersistentStorage();
  },

  downloadUnitOffline: async (unitId) => {
    const { manifest, packBasePath } = get();
    const u = manifest?.units.find((x) => x.unitId === unitId);
    if (!u) return;
    const urls = [`${packBasePath}/${u.dataFile}`, `${packBasePath}/manifest.json`, `${packBasePath}/glossary.json`];
    const audioUrls = u.lessons.flatMap((l) => l.audioFiles.map((a) => `${packBasePath}/${a}`));
    await offlineManager.cacheUnitForOffline(urls, audioUrls);
    set((s) => ({ offlineUnits: { ...s.offlineUnits, [unitId]: true } }));
    get().showToast('الوحدة جاهزة دلوقتي للمذاكرة أوفلاين بالكامل ✓');
  },

  purgeAudioCache: async () => {
    await offlineManager.purgeAudioOnly();
    get().showToast('تم مسح الصوتيات لتوفير مساحة — كل درجاتك وتقدمك محفوظين بأمان ✓');
  },

  importBackupJson: async (jsonText) => {
    const snapshot = await workerClient.importBackup(jsonText);
    set({ snapshot });
    get().showToast('تم استرجاع نسخة تقدمك بنجاح ✓');
  },
}));

export function getKcStateOrDefault(kcStates: Record<string, KcState>, kcId: string): KcState {
  return kcStates[kcId] ?? createInitialKcState(kcId);
}
