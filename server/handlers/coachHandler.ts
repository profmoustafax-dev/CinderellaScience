import { z } from 'zod';
import { routeAiJsonCall, type CoachMode } from './aiRouter.ts';

/**
 * Shared Framework-Agnostic AI Coach Handler (`coachHandler.ts`)
 * - Strips PII and always sends `studentAlias: "Cinderella"`
 * - Supports optional `subjectId` (default: 'science-prep1')
 * - Routes through 3-Tier `aiRouter.ts` (`fast_nudge` vs `deep_diagnosis`)
 * - Strictly validates returned coaching plan + 2-3 MCQ drills (4 choices, 1 correct) with Zod
 */

const ChoiceSchema = z.object({
  id: z.string().min(1).max(8),
  textEn: z.string().min(1).max(260),
  isCorrect: z.boolean(),
  misconceptionAr: z.string().max(320).optional(),
});

const DrillSchema = z
  .object({
    kcId: z.string().min(1).max(120),
    lessonId: z.string().min(1).max(80),
    promptArBefore: z.string().min(1).max(400),
    keyTermEn: z.string().min(1).max(120),
    keyTermArGloss: z.string().min(1).max(160),
    promptArAfter: z.string().max(400).optional(),
    choices: z.array(ChoiceSchema).length(4),
    spotlightHintAr: z.string().min(1).max(320),
    explanationAr: z.string().min(1).max(500),
  })
  .refine((d) => d.choices.filter((c) => c.isCorrect).length === 1, {
    message: 'Each drill must have exactly 1 correct choice',
  });

const CoachPlanSchema = z.object({
  headlineAr: z.string().min(2).max(220),
  adviceAr: z.string().min(5).max(900),
  roadmapAr: z.array(z.string().min(2).max(280)).min(1).max(4),
  recommendedAction: z.object({
    labelEn: z.string().min(2).max(80),
    route: z
      .string()
      .min(2)
      .max(120)
      .refine((r) => r.startsWith('#/'), { message: 'Route must be a local hash route starting with #/' }),
    reasonAr: z.string().min(2).max(260),
  }),
  generatedDrills: z.array(DrillSchema).min(2).max(3),
});

function sanitizeTelemetryPii(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  // Whitelist strictly non-PII academic metrics
  return {
    studentAlias: 'Cinderella',
    masteryPct: typeof obj.masteryPct === 'number' ? obj.masteryPct : 0,
    masteredCount: typeof obj.masteredCount === 'number' ? obj.masteredCount : 0,
    totalKcs: typeof obj.totalKcs === 'number' ? obj.totalKcs : 0,
    completedLessons: typeof obj.completedLessons === 'number' ? obj.completedLessons : 0,
    totalLessons: typeof obj.totalLessons === 'number' ? obj.totalLessons : 0,
    diagnosticCompleted: Boolean(obj.diagnosticCompleted),
    pendingExamMistakes: typeof obj.pendingExamMistakes === 'number' ? obj.pendingExamMistakes : 0,
    lastExamPct: typeof obj.lastExamPct === 'number' ? obj.lastExamPct : null,
    lastExamTitleEn: typeof obj.lastExamTitleEn === 'string' ? obj.lastExamTitleEn.slice(0, 100) : null,
    weakestKc: obj.weakestKc && typeof obj.weakestKc === 'object' ? obj.weakestKc : null,
    dominantError: obj.dominantError && typeof obj.dominantError === 'object' ? obj.dominantError : null,
  };
}

export interface CoachHandlerResult {
  status: number;
  json: Record<string, unknown>;
}

export async function handleCoachRequest(body: unknown): Promise<CoachHandlerResult> {
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    if (!payload.telemetry) {
      return {
        status: 400,
        json: { code: 'INVALID_INPUT', error: 'Missing telemetry payload.' },
      };
    }

    const subjectId =
      typeof payload.subjectId === 'string' && payload.subjectId.trim()
        ? payload.subjectId.trim().slice(0, 60)
        : 'science-prep1';

    const SUBJECT_LABELS: Record<string, { name: string; examLang: 'en' | 'ar' }> = {
      'science-prep1': { name: 'First Term Science (MOE 2026-2027)', examLang: 'en' },
      'math-prep1': { name: 'First Term Mathematics (MOE 2026-2027)', examLang: 'en' },
      'english-prep1': { name: 'First Term English (MOE 2026-2027)', examLang: 'en' },
      'ict-prep1': { name: 'First Term ICT (MOE 2026-2027)', examLang: 'en' },
      'arabic-prep1': { name: 'First Term Arabic Language (MOE 2026-2027)', examLang: 'ar' },
      'social-prep1': { name: 'First Term Social Studies (MOE 2026-2027)', examLang: 'ar' },
      'islamic-prep1': { name: 'First Term Islamic Education (MOE 2026-2027)', examLang: 'ar' },
    };
    const subjectMeta = SUBJECT_LABELS[subjectId] ?? {
      name: `First Term ${subjectId} (MOE 2026-2027)`,
      examLang: 'en' as const,
    };
    const examLangRule =
      subjectMeta.examLang === 'en'
        ? 'All subject terms (keyTermEn) and MCQ answer choices (textEn) MUST be accurate verbatim Egyptian Prep 1 Official Language School English (with exact verified arithmetic/math calculations for Math).'
        : 'Preserve exact verbatim Egyptian Prep 1 MOE textbook terminology in keyTermEn and accurate textbook MCQ choices in textEn.';

    const triggerReason = String(payload.triggerReason || 'on_demand').slice(0, 60);
    const currentRoute = String(payload.currentRoute || '#/').slice(0, 120);
    const mode: CoachMode =
      payload.mode === 'deep_diagnosis' || triggerReason === 'exam_complete'
        ? 'deep_diagnosis'
        : 'fast_nudge';

    const cleanTelemetry = sanitizeTelemetryPii(payload.telemetry);
    const recentMistakes = Array.isArray(payload.recentMistakes)
      ? payload.recentMistakes.slice(-6)
      : [];
    const availableLessons = Array.isArray(payload.availableLessons)
      ? payload.availableLessons.slice(0, 30)
      : [];

    const systemInstruction = `You are Nora (نورا), an affectionate, sharp Egyptian older sister tutoring Cinderella (سندريلا), a 13-year-old Egyptian girl in Prep 1 (Grade 7) Official Language Schools (رسمية لغات), Subject: ${subjectMeta.name} (${subjectId}).

CRITICAL RULES:
1. Return ONLY a single valid raw JSON object (no markdown fences, no commentary outside JSON).
2. All Arabic text (headlineAr, adviceAr, roadmapAr, reasonAr, promptArBefore, promptArAfter, misconceptionAr, spotlightHintAr, explanationAr) MUST be warm, natural feminine Cairo Egyptian Arabic (عامية مصرية قاهرية حنونة وبسيطة) addressed directly to Cinderella — NEVER stiff MSA (فصحى) and NEVER the word "غلط".
3. ${examLangRule}
4. Generate 2 to 3 brand-new, high-yield, academically accurate Prep 1 ${subjectMeta.name} MCQ drills targeting her weakest KC or recent mistakes. Double-check every calculation so the single correct choice is 100% mathematically/scientifically verified. Each drill MUST have EXACTLY 4 choices (id: "a", "b", "c", "d") with EXACTLY ONE choice having isCorrect: true.
5. Keep recommendedAction.route strictly valid starting with "#/" using exact IDs from Available Lessons (e.g. "#/lesson/u1/u1-l1", "#/practice/u1-l1", "#/practice/exam-remediation", "#/exam/${subjectId}/exam-final", "#/diagnostic").

REQUIRED JSON SHAPE:
{
  "headlineAr": "string (<= 12 words in Cairo Egyptian Arabic)",
  "adviceAr": "string (2-3 warm Cairo Egyptian Arabic sentences)",
  "roadmapAr": ["step 1", "step 2", "step 3"],
  "recommendedAction": {
    "labelEn": "Short English CTA (2-5 words)",
    "route": "#/...",
    "reasonAr": "1 short Cairo Egyptian Arabic sentence"
  },
  "generatedDrills": [
    {
      "kcId": "string",
      "lessonId": "u1-l1",
      "promptArBefore": "warm Cairo Egyptian Arabic lead-in",
      "keyTermEn": "Official Subject Key Term",
      "keyTermArGloss": "short Arabic meaning",
      "promptArAfter": "optional Cairo Arabic ending",
      "choices": [
        { "id": "a", "textEn": "Option A", "isCorrect": true },
        { "id": "b", "textEn": "Option B", "isCorrect": false, "misconceptionAr": "short Egyptian hint" },
        { "id": "c", "textEn": "Option C", "isCorrect": false, "misconceptionAr": "short Egyptian hint" },
        { "id": "d", "textEn": "Option D", "isCorrect": false, "misconceptionAr": "short Egyptian hint" }
      ],
      "spotlightHintAr": "short helpful Cairo Egyptian Arabic hint",
      "explanationAr": "clear warm Cairo Egyptian Arabic explanation"
    }
  ]
}`;

    const userPrompt = `Analyze studentAlias "Cinderella" live telemetry (${mode} mode) and output ONLY the JSON object matching the required shape.
Subject ID: ${subjectId}
Mode: ${mode}
Trigger Reason: ${triggerReason}
Current Route: ${currentRoute}
Telemetry: ${JSON.stringify(cleanTelemetry)}
Recent Mistakes: ${JSON.stringify(recentMistakes)}
Available Lessons: ${JSON.stringify(availableLessons)}`;

    const routed = await routeAiJsonCall({
      mode,
      systemInstruction,
      userPrompt,
      validate: (parsed) => CoachPlanSchema.safeParse(parsed).success,
    });

    if (!routed.ok) {
      return {
        status: 200,
        json: {
          fallback: true,
          code: 'LOCAL_ADAPTIVE_FALLBACK',
          reason: routed.reason,
        },
      };
    }

    const validated = CoachPlanSchema.parse(routed.json);
    return {
      status: 200,
      json: {
        ...validated,
        _meta: {
          provider: routed.provider,
          model: routed.model,
          tier: routed.tier,
          mode,
        },
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI Coach generation failed';
    console.warn('[/api/coach] Error:', message);
    return {
      status: 200,
      json: {
        fallback: true,
        code: 'LOCAL_ADAPTIVE_FALLBACK',
        reason: message,
      },
    };
  }
}
