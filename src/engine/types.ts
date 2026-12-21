/**
 * Core Subject-Agnostic Types — Project Cinderella Engine v1.0
 * Contains ZERO subject-specific strings or lesson IDs.
 */

export const ENABLE_TIER2_PROXY = false as const;

export type RichSpan =
  | { t: 'ar'; v: string }
  | { t: 'en_text'; v: string }
  | { t: 'en'; v: string; arGloss: string; termKcId: string }
  | { t: 'term'; v: string; arGloss: string }
  | { t: 'math'; latex: string; spokenAr: string }
  | { t: 'chem'; formula: string; spokenAr: string }
  | { t: 'num'; v: string; unit?: string };

export type VisualPrimitiveKind =
  | 'HubMap'
  | 'StepPipeline'
  | 'CausalChain'
  | 'NumberLine'
  | 'CoordinateGrid'
  | 'ComparisonMini'
  | 'LabeledDiagram';

export type ErrorCode =
  | 'CONCEPT'
  | 'PREREQ'
  | 'PROC'
  | 'CALC'
  | 'TERM'
  | 'LANG_READ'
  | 'REPRESENTATION'
  | 'INCOMPLETE'
  | 'IMPULSIVE_SLIP'
  | 'AMBIGUOUS';

export type MasteryGate =
  | 'UNSEEN'
  | 'GAP'
  | 'LEARNING'
  | 'PROCEED'
  | 'EXCELLENCE_MASTERED';

export type LoopStage =
  | 'QUESTION'
  | 'THINKING'
  | 'ERROR_DIAGNOSIS'
  | 'COGNITIVE_INTERVENTION'
  | 'SELF_CORRECTION'
  | 'INDEPENDENT_PRACTICE'
  | 'KNOWLEDGE_TRANSFER'
  | 'DELAYED_MASTERY'
  | 'COMPASSION_BREAK'
  | 'SPRINT_COMPLETE';

export type QuestionFormat =
  | 'mcq'
  | 'complete'
  | 'scientific_term'
  | 'tf_correct'
  | 'give_reason'
  | 'what_happens'
  | 'compare'
  | 'match'
  | 'diagram_label'
  | 'problem';

export type RigorLevel = 'EXAM_LEVEL' | 'SUPPORT_LEVEL';

export interface SubjectPackManifest {
  schemaVersion: '1.0.0';
  engineRange: string;
  packId: string;
  packVersion: number;
  sha256: string;
  subjectId: string;
  subjectNameAr: string;
  subjectNameEn: string;
  grade: 'prep1';
  schoolTrack: 'official-language';
  term: 1 | 2;
  needsMath: boolean;
  instructionLanguage: 'ar-EG';
  examLanguage: 'en' | 'ar';
  numerals: 'latn' | 'arab';
  textbookAuthority: {
    officialTitleVerbatim: string;
    editionYear: string;
    sourceFiles: string[];
    tocHash: string;
    verificationStatus: 'verified' | 'pending';
  };
  units: Array<{
    unitId: string;
    officialOrder: number;
    officialTitleVerbatim: string;
    dataFile: string;
    status: 'ready' | 'pending_pack';
    lessons: Array<{
      lessonId: string;
      officialOrder: number;
      officialTitleVerbatim: string;
      textbookPages: [number, number];
      kcIds: string[];
      audioFiles: string[];
    }>;
  }>;
  exams: Array<{
    examId: string;
    titleAr: string;
    titleEn: string;
    unitScope: string[];
    dataFile: string;
  }>;
}

export interface KcNodeDef {
  kcId: string;
  titleAr: string;
  titleEn: string;
  kind: 'concept' | 'procedure' | 'term';
  level: 'foundation' | 'prep1';
  unitId?: string;
  lessonId?: string;
  prereqs: string[];
  confusableWith: string[];
  examWeight: number;
}

export interface GlossaryEntry {
  termKcId: string;
  termEn: string;
  arGloss: string;
  simpleExplainAr: string;
  phoneticHintAr: string;
  audioSrc: string;
  confusables: string[];
  unitId: string;
  lessonId: string;
}

export interface AtomicCard {
  cardId: string;
  lessonId: string;
  kcId: string;
  newAtoms: 1;
  kind: 'hook' | 'overview' | 'concept' | 'worked_step' | 'faded_step' | 'synthesis' | 'recap' | 'alt';
  sourcePage: number;
  estLines: number;
  compound?: {
    groupId: string;
    topology: 'AGGREGATED_HUB' | 'SEQUENTIAL_PIPELINE' | 'CAUSAL_CHAIN';
    role: 'OVERVIEW' | 'PART' | 'SYNTHESIS' | 'BLIND_RECALL';
    index?: number;
    total: number;
  };
  title: RichSpan[];
  body: RichSpan[];
  visual: {
    primitive?: VisualPrimitiveKind;
    params?: Record<string, unknown>;
    svgAsset?: string;
    imageAsset?: string;
    zoomable?: boolean;
    altAr: string;
  };
  microCheck: {
    kind: 'predict' | 'pick_one' | 'tap_hotspot' | 'order' | 'slider' | 'confidence_wrap';
    prompt: RichSpan[];
    choices?: Array<{
      id: string;
      label: RichSpan[];
      isCorrect?: boolean;
      errorTag?: ErrorCode;
      feedbackAr?: string;
    }>;
    correctOrder?: string[];
    targetValue?: number;
    min?: number;
    max?: number;
    unit?: string;
  };
  deepAudio: {
    src: string;
    durationSec: number;
    speechAr: string;
    transcript: RichSpan[];
  };
  altCardIds: [string, string];
}

export interface RubricRule {
  requiredGroups: Array<{
    labelAr: string;
    any: string[];
    not?: string[];
    weight?: number;
  }>;
  modelAnswerEn: string;
  modelAnswerAr: string;
}

export interface PracticeItem {
  itemId: string;
  lessonId: string;
  kcId: string;
  termKcId?: string;
  prereqKcId?: string;
  format: QuestionFormat;
  difficulty: number; // logit scale [-2, +2]
  sourcePage: number;
  isTransfer?: boolean;
  isDiagnostic?: boolean;
  generatorId?: string;
  prompt: RichSpan[];
  // MCQ
  choices?: Array<{
    id: string;
    label: RichSpan[];
    isCorrect: boolean;
    errorCode?: ErrorCode;
    misconceptionAr?: string;
  }>;
  // Complete / Scientific Term
  acceptedAnswers?: string[];
  unitRequired?: string;
  supportBank?: string[];
  syllableTiles?: string[];
  keypadMode?: 'term' | 'math';
  // True / False + Correction
  tfStatementTokens?: string[];
  tfIsTrue?: boolean;
  tfWrongTokenIndex?: number;
  tfAcceptedCorrections?: string[];
  tfSupportCorrections?: string[];
  // Give Reason
  reasonFramePrefix?: string;
  rubric?: RubricRule;
  supportClauseChips?: Array<{ id: string; text: string; isCorrect: boolean }>;
  // What Happens If
  directionOptions?: string[];
  correctDirection?: string;
  // Compare Between
  compareLeftTitle?: string;
  compareRightTitle?: string;
  compareAspects?: Array<{
    aspectId: string;
    aspectLabel: string;
    leftAccepted: string[];
    rightAccepted: string[];
    supportChips: string[];
  }>;
  // Match
  matchLeft?: Array<{ id: string; label: RichSpan[] }>;
  matchRight?: Array<{ id: string; label: RichSpan[] }>;
  matchPairs?: Record<string, string>;
  // Optional scientific figure for "Look at the opposite figure and answer" questions
  figureAsset?: string;
  figureAlt?: string;
  // Diagram Labeling
  diagramVisual?: {
    primitive?: 'LabeledDiagram';
    params?: Record<string, unknown>;
    imageAsset?: string;
    zoomable?: boolean;
    hotspots?: Array<{ id: string; num: number; xPct: number; yPct: number }>;
    altAr: string;
  };
  diagramHotspots?: Array<{
    id: string;
    labelNum: number;
    accepted: string[];
    supportOptions: string[];
  }>;
  // Multi-step Problem
  problemSteps?: Array<{
    stepId: string;
    labelAr: string;
    labelEn: string;
    expectedExpr: string;
    numericAnswer?: number;
    tolerance?: number;
    unit?: string;
    hintAr: string;
  }>;
  // Immediate synchronous intervention pointers (0ms feedback!)
  interventionCardIds: string[];
  spotlightHintAr: string;
  workedSolutionAr: RichSpan[];
  explanationAr: string;
}

export interface UnitPack {
  unitId: string;
  officialOrder: number;
  officialTitleVerbatim: string;
  lessons: Array<{
    lessonId: string;
    officialOrder: number;
    officialTitleVerbatim: string;
    textbookPages: [number, number];
    summaryAr: string;
    cards: AtomicCard[];
    altCards: Record<string, AtomicCard>;
    practiceItems: PracticeItem[];
  }>;
}

export interface ExamBlueprint {
  examId: string;
  titleAr: string;
  titleEn: string;
  totalMarks: number;
  suggestedMinutes: number;
  source: string;
  sections: Array<{
    sectionId: string;
    titleEn: string;
    titleAr: string;
    marksPerItem: number;
    items: PracticeItem[];
  }>;
}

export interface CoachPhraseBank {
  version: string;
  voice: string;
  phrases: Record<string, Array<{
    id: string;
    textAr: string;
    audioSrc: string;
  }>>;
}

export interface KcState {
  kcId: string;
  theta: number;
  sigma: number;
  stabilityDays: number;
  lastReviewAt: number;
  dueAt: number;
  independentSuccesses: number;
  distinctDaysCorrect: string[];
  transferPassed: boolean;
  delayedPassed: boolean;
  gate: MasteryGate;
  errorHist: Partial<Record<ErrorCode, number>>;
  medianMs: number;
  attempts: number;
}

export interface RepairDetour {
  targetKcId: string;
  reasonError: ErrorCode;
  returnTo: {
    route: string;
    lessonId: string;
    cardId?: string;
    itemId?: string;
  };
  pushedAt: number;
}

export interface ExamRecord {
  examId: string;
  completedAt: number;
  score: number;
  totalMarks: number;
  timedMode: boolean;
  pausedDuringExam: boolean;
  missedItemIds: string[];
  strongKcs: string[];
  weakKcs: string[];
}

export interface LearnerSnapshot {
  version: number;
  updatedAt: number;
  sessionsCompleted: number;
  sprintsToday: number;
  lastSprintDayIso: string;
  weeklyActiveDays: string[];
  diagnosticCompleted: boolean;
  completedCardIds: string[];
  completedLessonIds: string[];
  kcStates: Record<string, KcState>;
  repairStack: RepairDetour[];
  examHistory: ExamRecord[];
  examRemediationQueue: string[];
  preferences: {
    theme: 'light' | 'dark';
    coachMuted: boolean;
    sfxMuted: boolean;
    examTimerOptIn: boolean;
  };
}

export interface DomainEvent {
  eventId: string;
  ts: number;
  type:
    | 'SESSION_STARTED'
    | 'CARD_COMPLETED'
    | 'ATTEMPT_RECORDED'
    | 'KC_UPDATED'
    | 'DETOUR_PUSHED'
    | 'DETOUR_POPPED'
    | 'EXAM_SUBMITTED'
    | 'DIAGNOSTIC_COMPLETED'
    | 'PREF_UPDATED'
    | 'SPRINT_FINISHED'
    | 'FREEZE_DETECTED';
  payload: Record<string, unknown>;
}

export type DirectiveTier = 'T0' | 'T1' | 'T2' | 'T3';
export type DirectiveLane = 'INPUT' | 'ADAPT' | 'BG';
export type CommitBoundary = 'now-safe' | 'card-boundary' | 'session-boundary';

export interface AdaptiveDirective {
  id: string;
  idem: string;
  tier: DirectiveTier;
  lane: DirectiveLane;
  boundary: CommitBoundary;
  slot: string;
  action:
    | 'COACH_SAY'
    | 'PREFETCH'
    | 'SET_PACE'
    | 'INSERT_REMEDIAL'
    | 'PUSH_PREREQ_DETOUR'
    | 'SET_SCAFFOLD'
    | 'REORDER_QUEUE'
    | 'FATIGUE_BREAK'
    | 'SET_TOMORROW_PLAN'
    | 'UPDATE_MASTERY_GATE'
    | 'FORBIDDEN_MUTATE';
  payload: Record<string, unknown>;
  reasonAr?: string;
  inputEpoch: number;
  createdAt: number;
  ttlMs: number;
}

export interface CrashBreadcrumb {
  ts: number;
  code: string;
  route: string;
  detail: string;
}
