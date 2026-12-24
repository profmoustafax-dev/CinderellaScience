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

const SUBJECT_LABELS: Record<string, { name: string; examLang: 'en' | 'ar'; grade: 'prep1' | 'prep3' }> = {
  'science-prep1': { name: 'First Term Science (MOE 2026-2027)', examLang: 'en', grade: 'prep1' },
  'math-prep1': { name: 'First Term Mathematics (MOE 2026-2027)', examLang: 'en', grade: 'prep1' },
  'english-prep1': { name: 'First Term English (MOE 2026-2027)', examLang: 'en', grade: 'prep1' },
  'ict-prep1': { name: 'First Term ICT (MOE 2026-2027)', examLang: 'en', grade: 'prep1' },
  'arabic-prep1': { name: 'First Term Arabic Language (MOE 2026-2027)', examLang: 'ar', grade: 'prep1' },
  'social-prep1': { name: 'First Term Social Studies (MOE 2026-2027)', examLang: 'ar', grade: 'prep1' },
  'islamic-prep1': { name: 'First Term Islamic Education (MOE 2026-2027)', examLang: 'ar', grade: 'prep1' },
  'math-prep3': { name: 'Prep 3 Certificate Term 1 Mathematics (MOE 2026-2027)', examLang: 'en', grade: 'prep3' },
  'science-prep3': { name: 'Prep 3 Certificate Term 1 Science (MOE 2026-2027)', examLang: 'en', grade: 'prep3' },
  'english-prep3': { name: 'Prep 3 Certificate Term 1 English (MOE 2026-2027)', examLang: 'en', grade: 'prep3' },
  'ict-prep3': { name: 'Prep 3 Certificate Term 1 ICT (MOE 2026-2027)', examLang: 'en', grade: 'prep3' },
  'arabic-prep3': { name: 'Prep 3 Certificate Term 1 Arabic (MOE 2026-2027)', examLang: 'ar', grade: 'prep3' },
  'social-prep3': { name: 'Prep 3 Certificate Term 1 Social Studies (MOE 2026-2027)', examLang: 'ar', grade: 'prep3' },
  'islamic-prep3': { name: 'Prep 3 Certificate Term 1 Islamic Education (MOE 2026-2027)', examLang: 'ar', grade: 'prep3' },
};

function resolveStudentProfile(payload: Record<string, unknown>, fallbackSubjectId: string) {
  const subjectId =
    typeof payload.subjectId === 'string' && payload.subjectId.trim()
      ? payload.subjectId.trim().slice(0, 60)
      : fallbackSubjectId;
  const alias = String(payload.studentAlias || '').trim().toLowerCase();
  const isPrep3 = subjectId.includes('prep3') || alias === 'aser';
  const subjectMeta = SUBJECT_LABELS[subjectId] ?? {
    name: `First Term ${subjectId} (MOE 2026-2027)`,
    examLang:
      subjectId.startsWith('arabic') || subjectId.startsWith('social') || subjectId.startsWith('islamic')
        ? ('ar' as const)
        : ('en' as const),
    grade: isPrep3 ? ('prep3' as const) : ('prep1' as const),
  };
  return {
    subjectId,
    subjectMeta,
    isPrep3,
    isArabicTaught: subjectMeta.examLang === 'ar',
  };
}

export interface CoachHandlerResult {
  status: number;
  json: Record<string, unknown>;
}

export async function handleCoachRequest(body: unknown): Promise<CoachHandlerResult> {
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const requestKind = typeof payload.requestKind === 'string' ? payload.requestKind.trim() : '';

    // 1. Pinned Assistant #1: `Ask Tutor` (Aser) / `Ask Nora` (Cinderella)
    //    Re-explains audio/whiteboard concepts from a fresh angle OR explains any visible app UI button.
    if (requestKind === 'ask_tutor') {
      const { subjectId, subjectMeta, isPrep3, isArabicTaught } = resolveStudentProfile(payload, 'science-prep1');
      const question = String(payload.question || '').trim().slice(0, 600);
      if (!question) {
        return { status: 400, json: { code: 'INVALID_INPUT', error: 'Missing student question.' } };
      }
      const isSealedExam = Boolean(payload.isSealedExam || payload.isOfficialExam);
      const currentScreen = String(payload.currentScreen || (isPrep3 ? 'cockpit' : 'home')).slice(0, 80);
      const currentItemId = String(
        payload.currentArchetypeId || payload.currentLessonId || payload.currentCardId || ''
      ).slice(0, 60);
      const currentItemTitle = String(
        payload.currentArchetypeTitle || payload.currentLessonTitle || payload.currentCardTitle || ''
      ).slice(0, 140);
      const currentAudioScript = String(payload.currentAudioScript || '').slice(0, 1400);
      const visibleControls = Array.isArray(payload.visibleControls)
        ? payload.visibleControls.slice(0, 20)
        : [];

      const sysTutor = isPrep3
        ? isSealedExam
          ? `You are an exam proctor & app UI guide for Aser (16yo boy, Egypt Prep 3). He is currently inside a SEALED MIRROR EXAM.
Return ONLY valid raw JSON: {"answerAr": "...", "speakableScriptAr": "...", "englishTermsUsed": []}
RULES:
1. If he asks about a UI button or how the exam screen works, explain that button clearly in calm masculine Cairo Egyptian Arabic (عامية مصرية قاهرية ذكورية).
2. If he asks for ANY math/science help, hint, formula, or answer during the sealed exam, politely refuse in Cairo Egyptian Arabic ("إحنا دلوقتي جوه امتحان رسمي مغلق يا آسر — أول ما تسلّم الامتحان هشرحلك كل خطوة فيه بالتفصيل!").`
          : `You are a sharp, patient 24-year-old Cairo older-brother private tutor mentoring Aser (آسر, 16yo boy, Egypt Prep 3 Official Language Schools, ${subjectMeta.name}).
Return ONLY valid raw JSON:
{
  "answerAr": "Clear, visual, step-by-step masculine Cairo Egyptian Arabic explanation using a DIFFERENT analogy/angle from the original audio, referencing whiteboard colors/boxes/arrows when helpful. ${
              isArabicTaught
                ? 'Preserve ALL official MOE Arabic terms, grammar/I\'rab labels (e.g. المنادى، البدل، المدح والذم، الممنوع من الصرف، مواطن الجمال), verses, and historical/geographical terms in exact verbatim Arabic — NEVER translate Arabic curriculum terms into English!'
                : 'NEVER use standalone Arabic-only math/science/English jargon (he studies this subject strictly in English!). Always use exact official English exam terms directly (or immediately pair any Arabic intuition word with its English term right after it, e.g. المقام — الـ Denominator). NEVER write raw ASCII carets like 2^(4x-8); write clean Unicode superscripts or readable formulas.'
            }",
  "speakableScriptAr": "Natural spoken Cairo Egyptian Arabic version of answerAr with ZERO markdown/asterisks/raw LaTeX, brisk engaging teacher rhythm.",
  "englishTermsUsed": ["term1", "term2"]
}
RULES:
- Strictly MASCULINE SINGULAR Cairo Egyptian Arabic (بص يا آسر، خليك معايا، فكر فيها كده) — NEVER stiff MSA (فصحى) in spoken coaching, NEVER baby-talk ("شاطر", "يا بطل"), NEVER grade-shaming ("سادسة ابتدائي").
- If Aser asks what a button or feature in the app does, use Visible Controls to explain that exact button simply and clearly!
- ${
              isArabicTaught
                ? 'This is an ARABIC-TAUGHT MOE subject: keep all official textbook terms, verses, and grammar/social/Islamic rules in exact verbatim Arabic while explaining them in crisp everyday Cairo Egyptian Arabic. Put up to 6 key official Arabic terms in englishTermsUsed.'
                : 'This is an ENGLISH-TAUGHT Official Language School subject: NEVER use standalone Arabic jargon — always say the exact official English exam term directly or immediately pair Arabic intuition with its English term right after it.'
            }`
        : isSealedExam
          ? `You are Nora (نورا), a warm Egyptian older sister and app UI guide for Cinderella (سندريلا, 13yo girl, Egypt Prep 1). She is currently inside an OFFICIAL SEALED EXAM.
Return ONLY valid raw JSON: {"answerAr": "...", "speakableScriptAr": "...", "englishTermsUsed": []}
RULES:
1. If she asks what a button or control on the exam screen does, explain that button clearly in warm feminine Cairo Egyptian Arabic (عامية مصرية قاهرية مؤنثة).
2. If she asks for ANY subject answer, hint, grammar parsing, or rule during the official exam, warmly refuse in feminine Cairo Egyptian Arabic ("إحنا دلوقتي جوه امتحان رسمي يا سندريلا — أقدر أشرحلك وظيفة أي زرار على الشاشة بس، وأول ما تسلّمي الامتحان هنراجع كل سؤال سوا بالتفصيل!").`
          : `You are Nora (نورا), a warm, sharp, affectionate 28-year-old Cairo older-sister private tutor teaching Cinderella (سندريلا, 13yo girl, Egypt Prep 1 Official Language Schools, ${subjectMeta.name}).
Return ONLY valid raw JSON:
{
  "answerAr": "Clear, visual, encouraging, step-by-step FEMININE Cairo Egyptian Arabic explanation using a COMPLETELY DIFFERENT everyday Cairo analogy from the original audio, referencing whiteboard colors/arrows/boxes when helpful.",
  "speakableScriptAr": "Natural spoken feminine Cairo Egyptian Arabic version of answerAr with ZERO markdown/asterisks/symbols, brisk warm teacher rhythm.",
  "englishTermsUsed": ["term1", "term2"]
}
RULES:
- Strictly FEMININE SINGULAR Cairo Egyptian Arabic (بصي يا سندريلا، تعالي نفهمها بطريقة أسهل، خدي بالك، دوسي هنا، قربتي) — NEVER stiff MSA (فصحى), NEVER use the harsh word "غلط".
- ${
              isArabicTaught
                ? 'This is an ARABIC-TAUGHT MOE subject: preserve ALL official MOE Arabic terms, grammar/I\'rab labels (like المبتدأ، الخبر، الفاعل، همزة القطع، ألف الوصل), verses, and literary phrases in exact verbatim Arabic, while explaining them in warm everyday Cairo Egyptian Arabic. Put the key official Arabic terms in englishTermsUsed (max 6).'
                : 'This is an ENGLISH-TAUGHT Official Language School subject: use the Egyptian Language-School Bilingual Bridging style — EVERY time you mention an academic/math/science concept in Arabic, immediately pair it with its exact verbatim English exam term right after it (e.g. "المقام — الـ Denominator", "النسبة — الـ Ratio", "الزاويتين المتكاملتين — Supplementary Angles", "القيمة المطلقة — الـ Absolute Value") so Cinderella instantly connects the meaning to the exact English term she sees in school and exams! List the key English terms in englishTermsUsed (max 6).'
            }
- If Cinderella asks what any button or control on the screen does, use Visible App Buttons/Controls to explain that exact button simply and warmly!
- If Cinderella says she didn't understand something from the audio or whiteboard, re-explain the SAME concept from a completely new, simpler everyday example.`;

      const userTutor = `Student: ${isPrep3 ? 'Aser (Prep 3)' : 'Cinderella (Prep 1)'}
Subject: ${subjectId} (${subjectMeta.name})
Current Screen: ${currentScreen}
Current Lesson/Item: ${currentItemId} ${currentItemTitle}
Original Audio Explanation: ${currentAudioScript || '(none)'}
Visible App Buttons/Controls: ${JSON.stringify(visibleControls)}
Student's Question: ${question}`;

      const routed = await routeAiJsonCall({
        mode: 'fast_nudge',
        systemInstruction: sysTutor,
        userPrompt: userTutor,
      });
      if (routed.ok && routed.json && typeof routed.json === 'object') {
        const j = routed.json as { answerAr?: unknown; speakableScriptAr?: unknown; englishTermsUsed?: unknown; keyTermsUsed?: unknown };
        const answerAr = String(j.answerAr || '').trim();
        if (answerAr) {
          const rawTerms = Array.isArray(j.englishTermsUsed)
            ? j.englishTermsUsed
            : Array.isArray(j.keyTermsUsed)
              ? j.keyTermsUsed
              : [];
          return {
            status: 200,
            json: {
              ok: true,
              answerAr,
              reply: answerAr,
              speakableScriptAr: String(j.speakableScriptAr || answerAr).trim(),
              englishTermsUsed: rawTerms.map(String).slice(0, 8),
              _meta: { provider: routed.provider, model: routed.model, tier: routed.tier },
            },
          };
        }
      }
      const fallbackAnswer = isPrep3
        ? isSealedExam
          ? 'إحنا دلوقتي جوه امتحان رسمي مغلق يا آسر — أقدر أشرحلك وظيفة أي زرار على الشاشة بس، وأول ما تسلّم الامتحان هنشرح كل سؤال بالتفصيل.'
          : 'بص يا آسر، الشبكة بتاخد نفس ثانية — جرّب تبص على الألوان والأسهم في السبورة، واسألني تاني دلوقتي وهشرحهالك بمثال أسهل.'
        : isSealedExam
          ? 'إحنا دلوقتي جوه امتحان رسمي يا سندريلا — أقدر أشرحلك وظيفة أي زرار على الشاشة بس، وأول ما تسلّمي الامتحان هنراجع كل سؤال سوا بالتفصيل.'
          : 'بصي يا سندريلا، الشبكة بتاخد نفس ثانية — بصي على الألوان والأسهم في السبورة دلوقتي، واسأليني تاني وهشرحهالك بمثال أسهل بكتير.';
      return {
        status: 200,
        json: {
          ok: true,
          answerAr: fallbackAnswer,
          reply: fallbackAnswer,
          speakableScriptAr: isPrep3
            ? isSealedExam
              ? 'إحنا دلوقتي جوه امتحان رسمي مغلق يا آسر، أقدر أشرحلك وظيفة أي زرار على الشاشة بس.'
              : 'بص يا آسر، جرّب تبص على الألوان والأسهم في السبورة، واسألني تاني دلوقتي وهشرحهالك بمثال أسهل.'
            : isSealedExam
              ? 'إحنا دلوقتي جوه امتحان رسمي يا سندريلا، أقدر أشرحلك وظيفة أي زرار على الشاشة بس.'
              : 'بصي يا سندريلا، بصي على الألوان والأسهم في السبورة دلوقتي، واسأليني تاني وهشرحهالك بمثال أسهل بكتير.',
          englishTermsUsed: [],
          _meta: { provider: 'local-fallback', tier: 'local-fallback' },
        },
      };
    }

    // 2. Pinned Assistant #2: `My Plan` (Dynamic adaptive study plan on every app open — Aser & Cinderella)
    if (requestKind === 'daily_plan') {
      const { subjectId, subjectMeta, isPrep3, isArabicTaught } = resolveStudentProfile(payload, 'science-prep1');
      const daysLeft = Math.max(0, Number(payload.daysLeft ?? payload.daysUntilExam ?? 29));
      const securedMarks = Number(payload.securedMarks ?? 0);
      const totalMarks = Number(payload.totalMarks ?? 30);
      const masteryPct = Number(payload.masteryPct ?? 0);
      const completedLessons = Number(payload.completedLessons ?? 0);
      const totalLessons = Number(payload.totalLessons ?? 0);
      const weakItems = Array.isArray(payload.weakArchetypes)
        ? payload.weakArchetypes.slice(0, 12)
        : Array.isArray(payload.weakLessons)
          ? payload.weakLessons.slice(0, 12)
          : Array.isArray(payload.weakKcs)
            ? payload.weakKcs.slice(0, 12)
            : [];
      const unstudiedItems = Array.isArray(payload.unstudiedArchetypes)
        ? payload.unstudiedArchetypes.slice(0, 18)
        : Array.isArray(payload.unstudiedLessons)
          ? payload.unstudiedLessons.slice(0, 18)
          : [];
      const recentTraps = Array.isArray(payload.recentTraps)
        ? payload.recentTraps.slice(0, 8)
        : Array.isArray(payload.recentMistakes)
          ? payload.recentMistakes.slice(0, 8)
          : [];

      const sysPlan = isPrep3
        ? `You are a sharp, tactical Cairo older-brother exam planner for Aser (آسر, 16yo boy, Egypt Prep 3 Official Language Schools, ${subjectMeta.name}).
Analyze his weak points, recurring traps, unstudied exam archetypes, and days left until the exam to build a crisp, motivating, high-ROI study plan for THIS session.
Return ONLY valid raw JSON:
{
  "headlineAr": "Short energetic masculine Cairo Arabic headline (<= 12 words)",
  "summaryAr": "2-3 direct masculine Cairo Arabic sentences analyzing his current marks, biggest weakness, and what today's plan unlocks (NEVER MSA, NEVER baby-talk, NEVER grade-shaming).",
  "speakableScriptAr": "Clean spoken Cairo Egyptian Arabic summary (<= 65 words, zero markdown)",
  "missions": [
    {
      "archetypeId": "exact ID from weakItems or unstudiedItems",
      "title": "${isArabicTaught ? 'Short verbatim Arabic mission title (3-6 words)' : 'Short English mission title (3-6 words)'}",
      "titleEn": "${isArabicTaught ? 'Short verbatim Arabic mission title (3-6 words)' : 'Short English mission title (3-6 words)'}",
      "reasonAr": "1 crisp masculine Cairo Arabic sentence explaining why this is priority #1/2/3 right now",
      "marksGain": 3,
      "estMinutes": 15,
      "actionType": "mission"
    }
  ]
}
RULES:
- Output 3 concrete missions using ONLY real IDs from weakItems or unstudiedItems, ordered by highest Marks Recoverable / Hour: mix repairing 1-2 active weak points with opening 1-2 high-mark unstudied written/grammar archetypes.
- actionType must be one of: "mission", "rescue", "mock", "mirror".`
        : `You are Nora (نورا), a warm, strategic Cairo older-sister study planner for Cinderella (سندريلا, 13yo girl, Egypt Prep 1 Official Language Schools, ${subjectMeta.name}).
Analyze her current mastery level, weak lessons/concepts, recent mistakes, AND lessons she hasn't studied yet to craft a motivating, crystal-clear study plan for THIS session that lifts her steadily toward 90%+ Excellence.
Return ONLY valid raw JSON:
{
  "headlineAr": "Short warm feminine Cairo Arabic headline (<= 12 words)",
  "summaryAr": "2-3 warm feminine Cairo Arabic sentences analyzing her progress, weakest spot right now, and how today's 3 steps will lift her level (NEVER MSA, NEVER use the harsh word 'غلط').",
  "speakableScriptAr": "Clean spoken feminine Cairo Egyptian Arabic summary (<= 70 words, zero markdown)",
  "missions": [
    {
      "lessonId": "exact lessonId from weakItems or unstudiedItems",
      "archetypeId": "same exact lessonId",
      "title": "${isArabicTaught ? 'Exact verbatim Arabic lesson title' : 'Exact concise English lesson title (3-7 words)'}",
      "titleEn": "${isArabicTaught ? 'Short Arabic or bilingual mission title' : 'Exact concise English lesson title (3-7 words)'}",
      "reasonAr": "1 warm feminine Cairo Arabic sentence explaining why this step is priority #1/2/3 right now",
      "route": "#/lesson/... or #/practice/... or #/exam/...",
      "estMinutes": 10,
      "actionType": "explain"
    }
  ]
}
RULES:
- Output 3 concrete missions: balance fixing 1-2 active weak points (practice/rescue) with advancing 1-2 unstudied lessons (explain) — or an official unit exam once a unit is ready.
- Every route MUST start with "#/" and use ONLY real IDs/routes from Weak Items or Unstudied Items.
- actionType must be one of: "explain", "practice", "rescue", "exam".`;

      const userPlan = isPrep3
        ? `Days left to exam: ${daysLeft}
Current Secured Marks: ${securedMarks} / ${totalMarks}
Weak Archetypes (need repair): ${JSON.stringify(weakItems)}
Unstudied Archetypes (not covered yet): ${JSON.stringify(unstudiedItems)}
Recent Traps: ${JSON.stringify(recentTraps)}`
        : `Subject: ${subjectId} (${subjectMeta.name})
Current Mastery: ${masteryPct}% (${completedLessons}/${totalLessons} lessons completed)
Weak Lessons / Concepts (need strengthening): ${JSON.stringify(weakItems)}
Unstudied Lessons (not covered yet): ${JSON.stringify(unstudiedItems)}
Recent Mistakes: ${JSON.stringify(recentTraps)}`;

      const routed = await routeAiJsonCall({
        mode: 'fast_nudge',
        systemInstruction: sysPlan,
        userPrompt: userPlan,
      });
      if (routed.ok && routed.json && typeof routed.json === 'object') {
        const j = routed.json as {
          headlineAr?: unknown;
          summaryAr?: unknown;
          speakableScriptAr?: unknown;
          missions?: unknown;
        };
        if (typeof j.summaryAr === 'string' && Array.isArray(j.missions) && j.missions.length > 0) {
          const headlineAr = String(
            j.headlineAr || (isPrep3 ? 'خطة النهارده لرفع درجتك يا آسر' : 'خطتنا النهارده للامتياز يا سندريلا')
          ).trim();
          const summaryAr = j.summaryAr.trim();
          const topMissions = j.missions.slice(0, 4);
          const compatPlanMissions = topMissions.map((m) => {
            const obj = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
            const marksVal = Number(obj.marksGain ?? obj.expectedMarks ?? 2);
            const minsVal = Number(obj.estMinutes ?? obj.estimatedMinutes ?? obj.durationMin ?? 15);
            const safeMarks = Number.isFinite(marksVal) ? marksVal : 2;
            const safeMins = Number.isFinite(minsVal) ? minsVal : 15;
            const reasonText = String(obj.reasonAr || obj.reason || 'High-ROI exam marks');
            return {
              archetypeId: String(obj.archetypeId || obj.lessonId || ''),
              title: String(obj.title || obj.titleEn || obj.archetypeId || ''),
              reason: reasonText,
              reasonAr: reasonText,
              estimatedMinutes: safeMins,
              durationMin: safeMins,
              expectedMarks: safeMarks,
              markYield: String(obj.markYield || `+${safeMarks} ${totalMarks === 40 ? 'raw marks' : 'marks'}`),
            };
          });
          return {
            status: 200,
            json: {
              ok: true,
              headlineAr,
              summaryAr,
              speakableScriptAr: String(j.speakableScriptAr || summaryAr).trim(),
              missions: topMissions,
              plan: {
                greeting: headlineAr,
                mentorNote: summaryAr,
                summaryAr,
                missions: compatPlanMissions,
              },
              _meta: { provider: routed.provider, model: routed.model, tier: routed.tier },
            },
          };
        }
      }
      return {
        status: 200,
        json: {
          ok: true,
          headlineAr: isPrep3
            ? 'خطة سريعة تقفّل بيها أكبر درجات النهارده'
            : 'خطتنا النهارده عشان نوصل للامتياز يا سندريلا',
          summaryAr: isPrep3
            ? `قدامنا ${daysLeft} يوم ومضمون حالياً ${securedMarks} من ${totalMarks} درجة. هنركز النهارده على أعلى الأسئلة اللي بتجيب درجات مضمونة بسرعة قبل ما ندخل على البراهين التقيلة.`
            : `إحنا دلوقتي عند مستوى ${masteryPct}% ومخلّصين ${completedLessons} من ${totalLessons} دروس. النهارده هنظبّط أكتر نقطة محتاجة مراجعة وبعدها نفتح درس جديد بهدوء خطوة بخطوة.`,
          speakableScriptAr: isPrep3
            ? `قدامنا ${daysLeft} يوم يا آسر. يلا نبدأ بأعلى سؤال بيجيب درجات مضمونة النهارده.`
            : `أهلاً يا سندريلا، يلا نبدأ النهارده بأهم درس محتاج تركيز وبعدها نفتح درس جديد عشان نقرّب من الامتياز.`,
          missions: [],
          _meta: { provider: 'local-fallback', tier: 'local-fallback' },
        },
      };
    }

    // 3. Fast-path for Project Aser tactical step-level Wise Feedback (`{ archetypeId, trapCode, failedStep } -> { tipAr }`)
    if (!payload.telemetry && typeof payload.archetypeId === 'string' && payload.archetypeId.trim()) {
      const subjectId = typeof payload.subjectId === 'string' ? payload.subjectId.trim().slice(0, 60) : 'math-prep3';
      const archetypeId = payload.archetypeId.trim().slice(0, 40);
      const archetypeTitle = String(payload.archetypeTitle || archetypeId).slice(0, 120);
      const earnedMarks = Number(payload.earnedMarks ?? 0);
      const maxMarks = Number(payload.maxMarks ?? 3);
      const trapCode = String(payload.trapCode || 'general_step').slice(0, 80);
      const failedStep = String(payload.failedStep || 'Verification step').slice(0, 160);

      const sysTip = `You are a calm, sharp 24-year-old Cairo older-brother exam tactician mentoring Aser (آسر), a 16-year-old Egyptian boy preparing for Prep 3 Official Language Schools (${subjectId}).
Return ONLY valid raw JSON: {"tipAr": "..."}
Rules for tipAr:
- Strictly <= 45 words in calm, direct MASCULINE SINGULAR Cairo Egyptian Arabic (عامية مصرية قاهرية ذكورية محترمة: "بص يا آسر، ...").
- NEVER stiff MSA (فصحى), NEVER baby-talk ("شاطر", "يا بطل"), NEVER mention "Grade 6/7/8" or "remedial".
- Follow the 3-beat Wise Feedback structure: [1. Credit earned marks] -> [2. Name the exact exam trap] -> [3. One concrete immediate fix for the failed step]. NEVER use standalone Arabic-only math/science terms — always use the exact official English exam term directly (or pair Arabic intuition immediately with English, e.g. 'المقام — الـ Denominator', 'الأس — الـ Exponent').`;

      const userTip = `Archetype: ${archetypeId} (${archetypeTitle})
Score so far: ${earnedMarks} / ${maxMarks} marks
Trap code: ${trapCode}
Failed step: ${failedStep}`;

      const routed = await routeAiJsonCall({
        mode: 'fast_nudge',
        systemInstruction: sysTip,
        userPrompt: userTip,
      });
      if (routed.ok && routed.json && typeof routed.json === 'object') {
        const tipAr = String((routed.json as { tipAr?: unknown }).tipAr || '').trim();
        if (tipAr) {
          return {
            status: 200,
            json: { ok: true, tipAr, _meta: { provider: routed.provider, model: routed.model, tier: routed.tier } },
          };
        }
      }
      return {
        status: 200,
        json: {
          ok: true,
          tipAr: `بص يا آسر، إنت ضمنت ${earnedMarks} من ${maxMarks} درجات بالفعل. ركّز بس في خطوة "${failedStep}"، ظبّط الفخ ده وجرّب تعدّلها تاني عشان تقفل الدرجة كاملة.`,
          _meta: { provider: 'local-fallback', tier: 'local-fallback' },
        },
      };
    }

    if (!payload.telemetry) {
      return {
        status: 400,
        json: { code: 'INVALID_INPUT', error: 'Missing telemetry payload.' },
      };
    }

    const { subjectId, subjectMeta, isPrep3 } = resolveStudentProfile(payload, 'science-prep1');
    const examLangRule =
      subjectMeta.examLang === 'en'
        ? `All subject terms (keyTermEn) and MCQ answer choices (textEn) MUST be accurate verbatim Egyptian ${subjectMeta.grade === 'prep3' ? 'Prep 3' : 'Prep 1'} Official Language School English (with exact verified arithmetic/math calculations for Math).`
        : 'Preserve exact verbatim Egyptian MOE textbook terminology in keyTermEn and accurate textbook MCQ choices in textEn.';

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

    const systemInstruction = isPrep3
      ? `You are a calm, sharp 24-year-old Cairo older-brother exam tactician mentoring Aser (آسر), a 16-year-old Egyptian boy preparing for the Prep 3 (Grade 9) Official Language Schools Certificate Exam (الشهادة الإعدادية رسمية لغات), Subject: ${subjectMeta.name} (${subjectId}).

CRITICAL RULES:
1. Return ONLY a single valid raw JSON object (no markdown fences, no commentary outside JSON).
2. All Arabic text (headlineAr, adviceAr, roadmapAr, reasonAr, promptArBefore, promptArAfter, misconceptionAr, spotlightHintAr, explanationAr) MUST be calm, respectful, direct MASCULINE SINGULAR Cairo Egyptian Arabic (عامية مصرية قاهرية ذكورية محترمة: "بص يا آسر، ركّز، الفكرة صح، الفخ هنا") — NEVER stiff MSA (فصحى), NEVER baby-talk ("شاطر", "يا بطل"), NEVER grade-shaming ("سادسة ابتدائي", "تأسيس ضعيف"), and use 3-beat Wise Feedback (credit earned steps -> name exact exam trap -> concrete fix).
3. ${examLangRule}
4. Generate 2 to 3 brand-new, high-yield, unseen isomorphic Prep 3 ${subjectMeta.name} MCQ drills targeting his weakest exam archetype or recent mistakes. Double-check every calculation so the single correct choice is 100% verified. Each drill MUST have EXACTLY 4 choices (id: "a", "b", "c", "d") with EXACTLY ONE choice having isCorrect: true.
5. Keep recommendedAction.route strictly valid starting with "#/" using exact IDs from Available Lessons.

REQUIRED JSON SHAPE:
{
  "headlineAr": "string (<= 12 words in masculine Cairo Egyptian Arabic)",
  "adviceAr": "string (2-3 direct masculine Cairo Egyptian Arabic Wise Feedback sentences)",
  "roadmapAr": ["step 1", "step 2", "step 3"],
  "recommendedAction": {
    "labelEn": "Short English CTA (2-5 words)",
    "route": "#/...",
    "reasonAr": "1 short masculine Cairo Egyptian Arabic sentence"
  },
  "generatedDrills": [
    {
      "kcId": "string",
      "lessonId": "m13",
      "promptArBefore": "direct masculine Cairo Egyptian Arabic lead-in",
      "keyTermEn": "Official Subject Key Term",
      "keyTermArGloss": "short Arabic meaning",
      "promptArAfter": "optional Cairo Arabic ending",
      "choices": [
        { "id": "a", "textEn": "Option A", "isCorrect": true },
        { "id": "b", "textEn": "Option B", "isCorrect": false, "misconceptionAr": "short masculine Egyptian trap note" },
        { "id": "c", "textEn": "Option C", "isCorrect": false, "misconceptionAr": "short masculine Egyptian trap note" },
        { "id": "d", "textEn": "Option D", "isCorrect": false, "misconceptionAr": "short masculine Egyptian trap note" }
      ],
      "spotlightHintAr": "short helpful masculine Cairo Egyptian Arabic hint",
      "explanationAr": "clear direct masculine Cairo Egyptian Arabic explanation"
    }
  ]
}`
      : `You are Nora (نورا), an affectionate, sharp Egyptian older sister tutoring Cinderella (سندريلا), a 13-year-old Egyptian girl in Prep 1 (Grade 7) Official Language Schools (رسمية لغات), Subject: ${subjectMeta.name} (${subjectId}).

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
