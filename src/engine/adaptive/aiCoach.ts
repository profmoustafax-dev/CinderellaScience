import type {
  ErrorCode,
  KcNodeDef,
  LearnerSnapshot,
  PracticeItem,
  RichSpan,
  SubjectPackManifest,
} from '../types';
import { apiHeaders, apiUrl } from '../../lib/apiConfig';

export type AICoachMode = 'fast_nudge' | 'deep_diagnosis';

export type AICoachTriggerReason =
  | 'on_demand'
  | 'two_consecutive_errors'
  | 'practice_penultimate'
  | 'lesson_complete'
  | 'exam_complete';

export interface RecentMistakeRecord {
  itemId: string;
  kcId: string;
  lessonId: string;
  errorCode: ErrorCode;
  ts: number;
}

export interface AICoachTelemetry {
  masteryPct: number;
  masteredCount: number;
  totalKcs: number;
  completedLessons: number;
  totalLessons: number;
  diagnosticCompleted: boolean;
  pendingExamMistakes: number;
  lastExamPct: number | null;
  lastExamTitleEn: string | null;
  weakestKc: {
    kcId: string;
    titleEn: string;
    titleAr: string;
    lessonId?: string;
    gate: string;
    theta: number;
  } | null;
  dominantError: {
    code: ErrorCode;
    count: number;
  } | null;
}

export interface AICoachPlan {
  source: 'gemini-live' | 'local-adaptive';
  triggerReason: AICoachTriggerReason;
  generatedAt: number;
  headlineAr: string;
  adviceAr: string;
  recommendedAction: {
    labelEn: string;
    route: string;
    reasonAr: string;
  };
  roadmapAr: string[];
  generatedDrills: PracticeItem[];
  telemetry: AICoachTelemetry;
}

const ERROR_COACH_EXPLAIN_AR: Record<ErrorCode, string> = {
  TERM: 'لاحظت إن أكتر نقطة بتضيع درجات هي نسيان المصطلح الإنجليزي الدقيق أو حرف فيه. دوسي على المصطلحات الزرقا واسمعي نطقها وكرّريها بصوت عالي.',
  CONCEPT: 'أكتر حاجة محتاجة تتثبّت هي الفكرة العلمية نفسها قبل الحل. لو دخلنا الشرح مع الرسم العلمي دقيقة واحدة، السؤال هيبقى سهل جداً.',
  PREREQ: 'في فكرة أساسية قديمة محتاجة مراجعة سريعة عشان الدرس الجديد يركب عليها بسهولة.',
  PROC: 'الخطوات محتاجة تمشي بالترتيب الثابت (القانون ← التعويض ← الناتج + الوحدة) من غير استعجال.',
  CALC: 'الفكرة عندك ممتازة! بس الحسابات أو الأرقام محتاجة مراجعة سريعة قبل ما تدوسي Check Answer.',
  LANG_READ: 'خلي بالك من كلمة واحدة في رأس السؤال زي except أو not — قراءة السؤال بهدوء هتزود درجتك فوراً.',
  REPRESENTATION: 'الأسئلة اللي فيها رسومات وأشكال محتاجة نبص على الأسهم والأرقام على الرسم الأول — تقدري تعملي Zoom بصباعينك على أي رسم.',
  INCOMPLETE: 'إجابتك صح في بدايتها، بس في الامتحان الرسمي لازم نكتب السبب كامل أو الشرط التاني عشان ناخد الدرجة النهائية.',
  IMPULSIVE_SLIP: 'إنتي عارفة الإجابة يا سندريلا، بس السرعة بتخلّي في غلطة بسيطة. خدي نفس ٣ ثواني قبل الاختيار.',
  AMBIGUOUS: 'تعالي نحل سؤالين متدرجين على النقطة دي عشان نثبّتها بنسبة ١٠٠٪.',
};

export function collectCoachTelemetry(
  snapshot: LearnerSnapshot,
  kcGraph: Record<string, KcNodeDef>,
  manifest: SubjectPackManifest | null
): AICoachTelemetry {
  const prepKcs = Object.values(kcGraph).filter((k) => k.level === 'prep1');
  const totalKcs = prepKcs.length;

  let masteredCount = 0;
  let weakest: AICoachTelemetry['weakestKc'] = null;
  let weakestScore = Infinity;

  const errorCounts: Partial<Record<ErrorCode, number>> = {};

  for (const kc of prepKcs) {
    const st = snapshot.kcStates[kc.kcId];
    const gate = st?.gate ?? 'UNSEEN';
    if (gate === 'EXCELLENCE_MASTERED' || gate === 'PROCEED') {
      masteredCount += 1;
    }

    if (st?.errorHist) {
      for (const [code, cnt] of Object.entries(st.errorHist)) {
        const c = code as ErrorCode;
        errorCounts[c] = (errorCounts[c] ?? 0) + (cnt ?? 0);
      }
    }

    // Prioritize GAP > LEARNING > UNSEEN with lowest theta
    const gateWeight =
      gate === 'GAP' ? 0 : gate === 'LEARNING' ? 1 : gate === 'UNSEEN' ? 2 : 3;
    const score = gateWeight * 10 + (st?.theta ?? 0);
    if (gateWeight < 3 && score < weakestScore) {
      weakestScore = score;
      weakest = {
        kcId: kc.kcId,
        titleEn: kc.titleEn,
        titleAr: kc.titleAr,
        lessonId: kc.lessonId,
        gate,
        theta: st?.theta ?? 0,
      };
    }
  }

  let dominantError: AICoachTelemetry['dominantError'] = null;
  for (const [code, count] of Object.entries(errorCounts)) {
    if (count && (!dominantError || count > dominantError.count)) {
      dominantError = { code: code as ErrorCode, count };
    }
  }

  const allLessons = manifest?.units.flatMap((u) => u.lessons) ?? [];
  const totalLessons = allLessons.length;
  const completedLessons = snapshot.completedLessonIds.length;

  const lastExam = snapshot.examHistory[snapshot.examHistory.length - 1] ?? null;
  const lastExamMeta = lastExam
    ? manifest?.exams.find((e) => e.examId === lastExam.examId)
    : null;

  return {
    masteryPct: totalKcs > 0 ? Math.round((masteredCount / totalKcs) * 100) : 0,
    masteredCount,
    totalKcs,
    completedLessons,
    totalLessons,
    diagnosticCompleted: snapshot.diagnosticCompleted,
    pendingExamMistakes: snapshot.examRemediationQueue.length,
    lastExamPct: lastExam ? Math.round((lastExam.score / Math.max(1, lastExam.totalMarks)) * 100) : null,
    lastExamTitleEn: lastExamMeta?.titleEn ?? null,
    weakestKc: weakest,
    dominantError,
  };
}

export function buildLocalExcellencePlan(
  telemetry: AICoachTelemetry,
  triggerReason: AICoachTriggerReason = 'on_demand'
): AICoachPlan {
  const {
    masteryPct,
    diagnosticCompleted,
    pendingExamMistakes,
    weakestKc,
    dominantError,
    lastExamPct,
  } = telemetry;

  if (pendingExamMistakes > 0) {
    return {
      source: 'local-adaptive',
      triggerReason,
      generatedAt: Date.now(),
      headlineAr: 'أقصر طريق لدرجة الامتياز دلوقتي: نصلّح غلطات آخر امتحان!',
      adviceAr:
        `عندك ${pendingExamMistakes} أسئلة من الامتحان الرسمي لسه محتاجين نثبّتهم. ` +
        (dominantError ? ERROR_COACH_EXPLAIN_AR[dominantError.code] : 'لو صلّحناهم دلوقتي درجتك هتطلع فوراً.'),
      recommendedAction: {
        labelEn: `Fix ${pendingExamMistakes} Exam Mistakes`,
        route: '#/practice/exam-remediation',
        reasonAr: 'ندخل على غلطات الامتحان سؤال بسؤال ونقفلهم ١٠٠٪.',
      },
      roadmapAr: [
        `١) صلّحي الـ ${pendingExamMistakes} أسئلة اللي فاتوا في الامتحان الرسمي دلوقتي.`,
        weakestKc
          ? `٢) بعدها راجعي نقطة ${weakestKc.titleEn} في الشرح والرسومات العلمية.`
          : '٢) اعملي تدريب سريع على أهم مصطلحات المنهج.',
        '٣) امتحني امتحان رسمي بالإنجليزي عشان تتأكدي إن درجتك فوق ٩٠٪.',
      ],
      generatedDrills: [],
      telemetry,
    };
  }

  if (!diagnosticCompleted) {
    return {
      source: 'local-adaptive',
      triggerReason,
      generatedAt: Date.now(),
      headlineAr: 'تعالي نرسم خريطتك الأول في ٥ دقايق!',
      adviceAr:
        'لسه ما عملناش خريطة مستواكي في العلوم. لما نعملها، هعرف بالظبط إيه الدروس اللي شاطرة فيها وإيه النقط اللي محتاجة تظبيط من غير ما نضيع وقتك.',
      recommendedAction: {
        labelEn: 'Start My Map',
        route: '#/diagnostic',
        reasonAr: '٨ أسئلة خفيفة من غير درجات — بتحدّد لك أسرع خطة للتفوق.',
      },
      roadmapAr: [
        '١) خلّصي My Map دلوقتي (دوسة واحدة على I Don’t Know لو نقطة مش فاكراها).',
        '٢) ابدئي بأول درس في Unit 1 واسمعي شرح نورا مع الرسومات.',
        '٣) حلّي التدريب الذكي وبعده ادخلي Exam U1 بالإنجليزي.',
      ],
      generatedDrills: [],
      telemetry,
    };
  }

  if (weakestKc && weakestKc.lessonId) {
    const isGap = weakestKc.gate === 'GAP';
    const nextRoute = isGap
      ? `#/lesson/${weakestKc.lessonId}`
      : `#/practice/${weakestKc.lessonId}`;

    return {
      source: 'local-adaptive',
      triggerReason,
      generatedAt: Date.now(),
      headlineAr: isGap
        ? `نقطة ${weakestKc.titleEn} محتاجة نظرة سريعة في الشرح`
        : `جاهزة نثبّت ${weakestKc.titleEn} بالتدريب؟`,
      adviceAr:
        `نسبة إتقانك الكلية دلوقتي ${masteryPct}٪. ` +
        (dominantError
          ? ERROR_COACH_EXPLAIN_AR[dominantError.code]
          : `أهم خطوة هترفع مستواكي دلوقتي هي تثبيت درس ${weakestKc.titleEn}.`),
      recommendedAction: {
        labelEn: isGap ? 'Open Weakest Lesson' : 'Practice Weakest Topic',
        route: nextRoute,
        reasonAr: isGap
          ? `هنفتح درس ${weakestKc.titleEn} بالرسومات العلمية وشرح نورا.`
          : `هنحل تدريب ذكي مركز على ${weakestKc.titleEn} عشان نوصله للامتياز.`,
      },
      roadmapAr: [
        isGap
          ? `١) راجعي بطاقات ${weakestKc.titleEn} واسمعي شرح نورا الصوتي.`
          : `١) خلّصي جولة تدريب واحدة على ${weakestKc.titleEn}.`,
        '٢) اضغطي على المصطلحات الإنجليزية الزرقا عشان تفتكري الإملاء والنطق في الامتحان.',
        lastExamPct !== null && lastExamPct >= 90
          ? '٣) جربي Term Final Exam عشان تحافظي على مستواكي الممتاز!'
          : '٣) اختبري نفسك في Official Exam عشان تشوفي درجتك الجديدة.',
      ],
      generatedDrills: [],
      telemetry,
    };
  }

  return {
    source: 'local-adaptive',
    triggerReason,
    generatedAt: Date.now(),
    headlineAr: 'ممتازة يا سندريلا! إنتي جاهزة لتحدّي الامتحان الشامل!',
    adviceAr:
      `نسبة إتقانك وصلت ${masteryPct}٪ وده مستوى متفوق جداً. دلوقتي أحسن خطوة إنك تحلي Term Final Exam بالكامل بالإنجليزي زي ورقة امتحان آخر الترم بالظبط.`,
    recommendedAction: {
      labelEn: 'Take Term Final Exam',
      route: '#/exam/science-prep1/exam-final',
      reasonAr: 'محاكاة كاملة لامتحان الترم الأول باللغة الإنجليزية.',
    },
    roadmapAr: [
      '١) ادخلي Term Final Exam وجاوبي بهدوء وبخطوات منظمة.',
      '٢) لو فاتك أي سؤال، دوسي Fix Exam Mistakes عشان نقفله للأبد.',
      '٣) استخدمي AI Coach بعد كل امتحان عشان يجهّزلك أسئلة مراجعة مخصوصة.',
    ],
    generatedDrills: [],
    telemetry,
  };
}

interface RawGeminiDrill {
  kcId?: string;
  lessonId?: string;
  promptArBefore?: string;
  keyTermEn?: string;
  keyTermArGloss?: string;
  promptArAfter?: string;
  choices?: Array<{
    id?: string;
    textEn?: string;
    isCorrect?: boolean;
    misconceptionAr?: string;
  }>;
  spotlightHintAr?: string;
  explanationAr?: string;
}

function normalizeGeminiDrills(
  rawDrills: RawGeminiDrill[] | undefined,
  fallbackKcId: string,
  fallbackLessonId: string
): PracticeItem[] {
  if (!Array.isArray(rawDrills)) return [];
  const valid: PracticeItem[] = [];
  const stamp = Date.now();

  for (let i = 0; i < rawDrills.length && valid.length < 3; i++) {
    const d = rawDrills[i];
    if (!d || !Array.isArray(d.choices) || d.choices.length < 3) continue;
    const correctCount = d.choices.filter((c) => Boolean(c.isCorrect)).length;
    if (correctCount !== 1) continue;

    const kcId = (d.kcId || fallbackKcId).trim();
    const lessonId = (d.lessonId || fallbackLessonId).trim();
    const termEn = (d.keyTermEn || '').trim();
    const termGloss = (d.keyTermArGloss || termEn).trim();

    const promptSpans: RichSpan[] = [];
    if (d.promptArBefore?.trim()) {
      promptSpans.push({ t: 'ar', v: `${d.promptArBefore.trim()} ` });
    }
    if (termEn) {
      promptSpans.push({
        t: 'en',
        v: termEn,
        arGloss: termGloss,
        termKcId: `term.${termEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      });
    }
    if (d.promptArAfter?.trim()) {
      promptSpans.push({ t: 'ar', v: ` ${d.promptArAfter.trim()}` });
    }
    if (promptSpans.length === 0) continue;

    const correctChoice = d.choices.find((c) => c.isCorrect);
    const normalizedChoices = d.choices.slice(0, 4).map((c, cIdx) => ({
      id: c.id || ['a', 'b', 'c', 'd'][cIdx] || String(cIdx),
      label: [{ t: 'en_text' as const, v: String(c.textEn || '').trim() }],
      isCorrect: Boolean(c.isCorrect),
      errorCode: c.isCorrect ? undefined : ('CONCEPT' as ErrorCode),
      misconceptionAr: c.misconceptionAr?.trim() || undefined,
    }));

    if (normalizedChoices.some((c) => !c.label[0].v)) continue;

    valid.push({
      itemId: `ai-drill-${stamp}-${i}`,
      lessonId,
      kcId,
      format: 'mcq',
      difficulty: 0.15,
      sourcePage: 1,
      isTransfer: true,
      prompt: promptSpans,
      choices: normalizedChoices,
      interventionCardIds: [],
      spotlightHintAr: d.spotlightHintAr?.trim() || 'ركّزي في المصطلح الإنجليزي الأساسي في السؤال.',
      workedSolutionAr: [
        { t: 'en_text', v: String(correctChoice?.textEn || '') },
      ],
      explanationAr: d.explanationAr?.trim() || 'ممتازة! دي الإجابة الصحيحة.',
    });
  }

  return valid;
}

export async function requestAICoachPlan(params: {
  snapshot: LearnerSnapshot;
  kcGraph: Record<string, KcNodeDef>;
  manifest: SubjectPackManifest | null;
  currentRoute: string;
  triggerReason: AICoachTriggerReason;
  recentMistakes: RecentMistakeRecord[];
  mode?: AICoachMode;
}): Promise<AICoachPlan> {
  const telemetry = collectCoachTelemetry(params.snapshot, params.kcGraph, params.manifest);
  const localPlan = buildLocalExcellencePlan(telemetry, params.triggerReason);

  if (!navigator.onLine) {
    return localPlan;
  }

  const availableLessons =
    params.manifest?.units.flatMap((u) =>
      u.lessons.map((l) => ({
        lessonId: l.lessonId,
        unitId: u.unitId,
        titleEn: l.officialTitleVerbatim,
      }))
    ) ?? [];

  const resolvedMode: AICoachMode =
    params.mode ?? (params.triggerReason === 'exam_complete' ? 'deep_diagnosis' : 'fast_nudge');

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 22000);

  try {
    const res = await fetch(apiUrl('/api/coach'), {
      method: 'POST',
      headers: apiHeaders(),
      signal: controller.signal,
      body: JSON.stringify({
        subjectId: params.manifest?.subjectId ?? 'science-prep1',
        mode: resolvedMode,
        telemetry,
        currentRoute: params.currentRoute,
        triggerReason: params.triggerReason,
        recentMistakes: params.recentMistakes.slice(-6),
        availableLessons,
      }),
    });
    window.clearTimeout(timer);

    if (!res.ok) return localPlan;

    const data = (await res.json()) as Partial<{
      fallback: boolean;
      headlineAr: string;
      adviceAr: string;
      roadmapAr: string[];
      recommendedAction: { labelEn: string; route: string; reasonAr: string };
      generatedDrills: RawGeminiDrill[];
    }>;

    if (data.fallback) return localPlan;

    if (
      typeof data.headlineAr === 'string' &&
      typeof data.adviceAr === 'string' &&
      Array.isArray(data.roadmapAr) &&
      data.roadmapAr.length > 0
    ) {
      let safeRoute =
        data.recommendedAction?.route && data.recommendedAction.route.startsWith('#/')
          ? data.recommendedAction.route
          : localPlan.recommendedAction.route;

      // Normalize shorthand #/lesson/:lessonId -> #/lesson/:unitId/:lessonId
      const lessonShortMatch = safeRoute.match(/^#\/lesson\/([^/]+)$/);
      if (lessonShortMatch) {
        const matched = availableLessons.find((l) => l.lessonId === lessonShortMatch[1]);
        if (matched) {
          safeRoute = `#/lesson/${matched.unitId}/${matched.lessonId}`;
        }
      }

      const fallbackKcId = telemetry.weakestKc?.kcId || 'u1.l1.subatomic_particles';
      const fallbackLessonId = telemetry.weakestKc?.lessonId || 'u1-l1';
      const generatedDrills = normalizeGeminiDrills(
        data.generatedDrills,
        fallbackKcId,
        fallbackLessonId
      );

      return {
        source: 'gemini-live',
        triggerReason: params.triggerReason,
        generatedAt: Date.now(),
        headlineAr: data.headlineAr,
        adviceAr: data.adviceAr,
        recommendedAction: {
          labelEn: data.recommendedAction?.labelEn || localPlan.recommendedAction.labelEn,
          route: safeRoute,
          reasonAr: data.recommendedAction?.reasonAr || localPlan.recommendedAction.reasonAr,
        },
        roadmapAr: data.roadmapAr.slice(0, 4),
        generatedDrills,
        telemetry,
      };
    }
  } catch {
    window.clearTimeout(timer);
  }

  return localPlan;
}
