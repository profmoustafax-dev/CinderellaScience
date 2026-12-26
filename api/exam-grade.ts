import { readJsonBody, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import { applyPublicHubCors } from './_telegramStore.ts';

interface ExamGradeRequestBody {
  subjectId?: 'arabic' | 'social' | 'english' | 'math' | 'science';
  subjectLabelAr?: string;
  modelNumber?: number;
  bookletPages?: string;
  officialMinutes?: number;
  elapsedSeconds?: number;
  messages?: Array<{ role: 'user' | 'assistant'; text: string; ts?: string; viaVoice?: boolean }>;
  lessonCatalog?: Array<{ id: string; title: string }>;
}

const STUCK_RE =
  /(مش عارف|معرفش|مش فاهم|مفهمتش|نسيت|صعب|تخطي|سبته|فاضي|skip|pass|don't know|dont know|no idea|stuck)/i;

function computePaceDiagnostics(
  officialMinutes: number,
  elapsedSeconds: number,
  userMessages: string[],
) {
  const officialSec = Math.max(60, officialMinutes * 60);
  const timeRatio = elapsedSeconds / officialSec;
  const combined = userMessages.join('\n');
  const lines = combined
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
  const wordCount = combined.split(/\s+/).filter(Boolean).length;
  const stuckCount = lines.filter((l) => STUCK_RE.test(l)).length;
  const answeredCount = Math.max(0, lines.length - stuckCount);

  let paceCode: 'rushed_blank' | 'rushed_partial' | 'fast_confident' | 'solid_simulation' = 'solid_simulation';
  let paceVerdictAr = '✅ انضباط زمني ممتاز — محاكاة حقيقية لجو اللجنة.';

  if (wordCount < 15 || answeredCount < 3) {
    paceCode = 'rushed_blank';
    paceVerdictAr = '⚠️ إنهاء مبكر جداً بدون حل كافٍ (إجابات قليلة جداً — غالباً استكشاف أو تهرّب من صعوبة الأسئلة).';
  } else if (timeRatio < 0.35 && (stuckCount >= 2 || wordCount < 45)) {
    paceCode = 'rushed_partial';
    paceVerdictAr = '⚡ أنهى الامتحان قبل ثلث الوقت مع وجود أسئلة متروكة أو ناقصة — يحتاج صبراً ومراجعة أعمق.';
  } else if (timeRatio < 0.4) {
    paceCode = 'fast_confident';
    paceVerdictAr = '🚀 أنهى الامتحان بسرعة عالية — راجع دقة الإجابات أدناه للتمييز بين الإتقان والتسرّع.';
  }

  return {
    timeRatio: Math.round(timeRatio * 100) / 100,
    answeredLines: answeredCount,
    stuckLines: stuckCount,
    wordCount,
    paceCode,
    paceVerdictAr,
  };
}

function matchWeakArchetypes(
  userMessages: string[],
  catalog: Array<{ id: string; title: string }>,
): { stuckQuotes: string[]; matchedIds: string[] } {
  const lines = userMessages
    .join('\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
  const stuckLines = lines.filter((l) => STUCK_RE.test(l));
  const targetBlob = (stuckLines.length > 0 ? stuckLines : lines).join(' ').toLowerCase();

  // Score each lesson in lessonCatalog by keyword overlap (Arabic & English tokens >= 3 chars)
  const scored = catalog.map((c) => {
    const tokens = c.title
      .toLowerCase()
      .split(/[\s\-_:,/()،؛]+/)
      .filter((t) => t.length >= 3);
    let score = 0;
    for (const t of tokens) {
      if (targetBlob.includes(t)) score += 2;
    }
    return { id: c.id, score };
  });

  const matched = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.id);

  return {
    stuckQuotes: stuckLines.slice(0, 3).map((s) => s.slice(0, 95)),
    matchedIds: matched.length > 0 ? matched : catalog.slice(0, 2).map((c) => c.id),
  };
}

function buildDeterministicAnalysis(
  body: ExamGradeRequestBody,
  pace: ReturnType<typeof computePaceDiagnostics>,
  userMessages: string[],
) {
  const subjAr = body.subjectLabelAr || body.subjectId || 'المادة';
  const modelNum = body.modelNumber ?? 1;
  const catalog = Array.isArray(body.lessonCatalog) ? body.lessonCatalog : [];
  const { stuckQuotes, matchedIds } = matchWeakArchetypes(userMessages, catalog);

  const estimatedScorePct =
    pace.paceCode === 'rushed_blank'
      ? 15
      : pace.paceCode === 'rushed_partial'
        ? 45
        : Math.min(85, Math.max(50, 50 + pace.answeredLines * 3 - pace.stuckLines * 8));

  const strengthsAr: string[] = [];
  if (pace.answeredLines >= 5) {
    strengthsAr.push(`محاولة جدية ومواجهة فعلية لأسئلة نموذج ${modelNum} (${pace.answeredLines} سطر إجابة).`);
  } else {
    strengthsAr.push(`فتح نموذج ${modelNum} الفعلي وكسر حاجز الرهبة من ورقة الامتحان.`);
  }
  if (pace.stuckLines > 0) {
    strengthsAr.push(`شجاعة وصدق في الاعتراف بـ ${pace.stuckLines} نقطة صعبة لتوجيه المذاكرة عليها.`);
  }

  const weaknessesAr: string[] = [];
  for (const q of stuckQuotes) {
    weaknessesAr.push(`سؤال/نقطة متوقفة: «${q}» — أُضيف درسها تلقائياً لجولات المعسكر الجاية.`);
  }
  if (stuckQuotes.length === 0 && pace.stuckLines > 0) {
    weaknessesAr.push(`تم رصد ${pace.stuckLines} سؤال/نقطة صعبة أو متروكة تحتاج تدريب مباشر غداً.`);
  }
  if (pace.paceCode === 'rushed_blank' || pace.paceCode === 'rushed_partial') {
    weaknessesAr.push('الإنهاء المبكر قبل استثمار زمن اللجنة الكامل قد يُضيّع درجات المراجعة والأسئلة المقالية.');
  }
  if (weaknessesAr.length === 0) {
    weaknessesAr.push('راجع خطوات الحل الكاملة مقابل نموذج الإجابة الرسمي في الكراسة لضمان الدرجة النهائية.');
  }

  return {
    estimatedScorePct,
    strengthsAr,
    weaknessesAr,
    recommendedArchetypes: matchedIds,
    coachFeedbackAr: `عاش يا آسر إنك دخلت امتحان ${subjAr} (نموذج ${modelNum}) بوقت اللجنة الحقيقي! ${pace.paceVerdictAr} ركّز بكرة في الجولات التدريبية على النقاط اللي وقفت قدامك عشان لما تتكرر في اللجنة تحلها بثقة كاملة.`,
    parentSummaryAr: `أتمّ آسر محاكاة ${subjAr} نموذج ${modelNum} في ${Math.round((body.elapsedSeconds ?? 0) / 60)} دقيقة من ${body.officialMinutes ?? 120} د (${pace.answeredLines} سطر إجابة، ${pace.stuckLines} نقطة صعبة). ${pace.paceVerdictAr}`,
  };
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyPublicHubCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Use POST for /api/exam-grade' });
    return;
  }

  let body: ExamGradeRequestBody;
  try {
    body = (await readJsonBody(req, 128 * 1024)) as ExamGradeRequestBody;
  } catch (err) {
    sendJson(res, 400, { ok: false, error: String(err) });
    return;
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const userMsgs = messages
    .filter((m) => m && m.role === 'user' && typeof m.text === 'string' && m.text.trim())
    .map((m) => m.text.trim().slice(0, 1200));

  const officialMinutes = Number(body.officialMinutes) || 120;
  const elapsedSeconds = Math.max(0, Number(body.elapsedSeconds) || 0);
  const pace = computePaceDiagnostics(officialMinutes, elapsedSeconds, userMsgs);
  const fallback = buildDeterministicAnalysis(body, pace, userMsgs);

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (!groqKey || userMsgs.length === 0) {
    sendJson(res, 200, { ok: true, engine: 'deterministic', pace, analysis: fallback });
    return;
  }

  const catalog = Array.isArray(body.lessonCatalog) ? body.lessonCatalog.slice(0, 24) : [];
  const catalogText = catalog.map((c) => `${c.id}: ${c.title}`).join('\n');
  const transcript = userMsgs.map((t, i) => `[${i + 1}] ${t}`).join('\n').slice(0, 7000);

  const systemPrompt = [
    'You are an expert Egyptian Prep 3 (الشهادة الإعدادية — Official Language School, 2026–2027 New MOE Curriculum) Exam Evaluator & Diagnostic Coach for "Super Aser".',
    'Aser just sat a REAL timed Official MOE Booklet Exam (looking at his printed/PDF booklet and typing or voice-dictating his answers in chat).',
    'Your job is to evaluate his submitted transcript honestly, detect every wrong/incomplete/skipped question, evaluate whether his elapsed time reflects real mastery or rushing/skipping, and pinpoint up to 3 exact lesson IDs from the provided lessonCatalog to auto-schedule in tomorrow\'s Bootcamp.',
    'Be honest, specific, respectful, warm Egyptian Arabic (عامية مصرية مهذبة ومحترمة). Never scold or shame; diagnose like a top tactical coach.',
    'Return ONLY valid JSON with exact keys:',
    '{',
    '  "estimatedScorePct": number (0..100, honest estimate based on answered quality and skipped items),',
    '  "strengthsAr": string[] (2-3 concrete strengths in Arabic),',
    '  "weaknessesAr": string[] (2-4 exact question numbers / concepts he missed, got wrong, or left blank in Arabic),',
    '  "recommendedArchetypes": string[] (1-3 exact lesson IDs ONLY from lessonCatalog, e.g. ["M13","M16"]),',
    '  "coachFeedbackAr": string (3-5 lines Egyptian Arabic directly to Aser),',
    '  "parentSummaryAr": string (2-3 crisp lines in Arabic summarizing real readiness, timing honesty, and exact weak spots for his father)',
    '}',
  ].join('\n');

  const userPrompt = [
    `Subject: ${body.subjectLabelAr || body.subjectId} (${body.subjectId})`,
    `Official MOE Model: Model ${body.modelNumber ?? 1} (${body.bookletPages || 'MOE Booklet'})`,
    `Timing: ${Math.round(elapsedSeconds / 60)} min elapsed out of ${officialMinutes} official min (ratio=${pace.timeRatio}).`,
    `Automated pace flag: ${pace.paceVerdictAr}`,
    `Available lessonCatalog IDs:\n${catalogText}`,
    `Aser's Exam Answer Transcript (typed & voice):\n${transcript}`,
  ].join('\n\n');

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.25,
        max_tokens: 750,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!groqRes.ok) {
      sendJson(res, 200, { ok: true, engine: 'deterministic-fallback', pace, analysis: fallback });
      return;
    }

    const data = (await groqRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawJson = data.choices?.[0]?.message?.content?.trim();
    if (!rawJson) {
      sendJson(res, 200, { ok: true, engine: 'deterministic-fallback', pace, analysis: fallback });
      return;
    }

    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const validIds = new Set(catalog.map((c) => c.id));
    const recIds = Array.isArray(parsed.recommendedArchetypes)
      ? parsed.recommendedArchetypes
          .filter((x): x is string => typeof x === 'string' && validIds.has(x))
          .slice(0, 3)
      : fallback.recommendedArchetypes;

    const analysis = {
      estimatedScorePct:
        typeof parsed.estimatedScorePct === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.estimatedScorePct)))
          : fallback.estimatedScorePct,
      strengthsAr:
        Array.isArray(parsed.strengthsAr) && parsed.strengthsAr.length > 0
          ? parsed.strengthsAr.map(String).slice(0, 4)
          : fallback.strengthsAr,
      weaknessesAr:
        Array.isArray(parsed.weaknessesAr) && parsed.weaknessesAr.length > 0
          ? parsed.weaknessesAr.map(String).slice(0, 5)
          : fallback.weaknessesAr,
      recommendedArchetypes: recIds.length > 0 ? recIds : fallback.recommendedArchetypes,
      coachFeedbackAr:
        typeof parsed.coachFeedbackAr === 'string' && parsed.coachFeedbackAr.trim()
          ? parsed.coachFeedbackAr.trim()
          : fallback.coachFeedbackAr,
      parentSummaryAr:
        typeof parsed.parentSummaryAr === 'string' && parsed.parentSummaryAr.trim()
          ? parsed.parentSummaryAr.trim()
          : fallback.parentSummaryAr,
    };

    sendJson(res, 200, { ok: true, engine: 'groq-llama-3.3-70b', pace, analysis });
  } catch {
    sendJson(res, 200, { ok: true, engine: 'deterministic-fallback', pace, analysis: fallback });
  }
}
