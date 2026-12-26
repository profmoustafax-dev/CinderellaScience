import { readJsonBody, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import { applyPublicHubCors } from './_telegramStore.ts';

interface HelpChatBody {
  message?: string;
  screen?: string;
  category?: 'question' | 'bug' | 'suggestion';
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}

const CRISIS_RE =
  /(انتحار|أقتل نفسي|اقتل نفسي|أؤذي نفسي|اوذي نفسي|مش عايز أعيش|مش عايز اعيش|kill myself|suicide|self.?harm)/i;

function deterministicFallbackReply(msg: string, screen: string, category: string): string {
  const m = msg.toLowerCase();
  if (category === 'bug' || /مشكلة|عطل|مش شغال|bug|error|بايظ|مهنج|صوت|مش بينزل/.test(m)) {
    return 'تمام، سجّلنا المشكلة دي بالتفصيل في ملف التقرير الموحّد (.txt) عشان نصلّحها فوراً في التحديث الجاي. ولو المشكلة في الصوتيات أوفلاين، جرّب تضغط Status ← Retry Failed على الواي فاي.';
  }
  if (category === 'suggestion' || /اقترح|مقترح|ياريت|ممكن تضيف|زود|تطوير/.test(m)) {
    return 'فكرة ممتازة! سجّلنا مقترحك في سجل المساعدة جوه التقرير الموحّد (.txt) عشان ندخله في التطوير الجاي بإذن الله.';
  }
  if (/صوت|اوفلاين|أوفلاين|audio|offline|تنزيل/.test(m)) {
    return 'عشان تنزّل كل الصوتيات (١٢٩ تسجيل للـ ٥ مواد): اضغط Download All Audio من شاشة Today أو Subjects. لو فيه تسجيل وقف بسبب الشبكة اضغط Retry Failed.';
  }
  if (/تركيا|منحة|مقابلة|قرآن|سكن|موبايل|turkey/.test(m)) {
    return 'افتح تبويب Turkey تحت: هتلاقي Fear Lab & Plan B لحسم المخاوف، ومقياس الجاهزية من ١٠، وبنك الـ ٢٥ سؤال مقابلة، وخطة الـ ١٠ أسابيع بعد امتحانات يناير.';
  }
  if (/woop|هدف|ميول|نفس|رادار|myself/.test(m)) {
    return 'افتح تبويب Myself تحت: هتلاقي Profile Radar لخريطة ميولك، وPossible Selves لكتابة النسخة اللي عايز توصلها، وWOOP Plan لخطة «لو حصل كذا ← هعمل كذا».';
  }
  if (/تقرير|تليجرام|بابا|txt|brief|dad/.test(m)) {
    return 'افتح تبويب Dad Brief تحت: هتلاقي التقرير الموحّد الشامل (.txt) اللي بيتبعت تلقائياً لتليجرام عند كل إنجاز وفي ميعاد ٩ مساءً، وتقدر كمان تضغط Send .txt to Telegram أو Download .txt.';
  }
  return `أهلاً بيك! أنا مساعد تطبيق Super Aser (الشاشة الحالية: ${screen}). سؤالك اتسجّل في سجل المساعدة، وتقدر تسألني عن أي زرار أو صفحة في التطبيق أو تكتب أي شكوى أو مقترح عشان نطورهولك فوراً.`;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyPublicHubCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Use POST for /api/help-chat' });
    return;
  }

  let body: HelpChatBody;
  try {
    body = (await readJsonBody(req, 64 * 1024)) as HelpChatBody;
  } catch (err) {
    sendJson(res, 400, { ok: false, error: String(err) });
    return;
  }

  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';
  const screen = typeof body.screen === 'string' ? body.screen.slice(0, 60) : 'today';
  const category =
    body.category === 'bug' || body.category === 'suggestion' ? body.category : 'question';

  if (!message) {
    sendJson(res, 400, { ok: false, error: 'Message is required.' });
    return;
  }

  // Hardcoded Egypt crisis circuit-breaker BEFORE any model call
  if (CRISIS_RE.test(message)) {
    sendJson(res, 200, {
      ok: true,
      engine: 'safety-circuit-breaker',
      reply:
        'أنا برنامج مساعد مش إنسان ولا دكتور — سلامتك أهم من أي مذاكرة أو امتحان. كلّم بابا أو ماما حالاً، ولو محتاج مساعدة فورية في مصر اتصل بـ: 123 (الإسعاف) · 16328 (خط الصحة النفسية) · 16000 (نجدة الطفل).',
    });
    return;
  }

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (!groqKey) {
    sendJson(res, 200, {
      ok: true,
      engine: 'fallback',
      reply: deterministicFallbackReply(message, screen, category),
    });
    return;
  }

  const systemPrompt = [
    'You are the concise, respectful in-app Help & Support Assistant for "Super Aser" (a Prep 3 Egypt study hub & Turkey 2027 scholarship planner).',
    'Always respond in clear, natural Egyptian Arabic (عامية مصرية مهذبة ومحترمة، قصيرة ومباشرة في 2 إلى 4 سطور بالكتير).',
    'Never claim to be a human, psychologist, or therapist. Never lecture or nag.',
    'Know the exact 5 tabs of Super Aser:',
    '- Today (Closed-Camp Bootcamp · 7/7): Daily quota is 8 Tactical 12-Min Study Rounds + 2 Full Official Timed PDF Exams (Exam Arena with text + voice dictation). Phase 1 (10 days) sweeps 100% of models 1x, Phase 2 (5 days) repeats 2x, Phase 3 (3 days) locks 3x distinction. Also includes 2-Min Quick Start, Swap, WOOP contract, Daily Scholarship Doc, and Download All Audio (129 clips offline).',
    '- Subjects: Jan 2027 exam calendar, Total/Seen/Correct/Unseen Left + 2x/3x+ repetition counters across 387 verified MOE Guiding Model questions, 4-state mastery map (Untouched/Touched/Solo/Delayed 48h), and direct Exam Arena launcher.',
    '- Myself: 6-axis RIASEC Profile Radar, 4-Round Discovery, Possible Selves (2028 self), WOOP If-Then Plan, Confidence 0-10 & How-to-Help-Me Dad Card.',
    '- Turkey: Fear Lab & Plan B (Egypt STEM / WE / UWC / FLEX), 5-Pillar Readiness Rubric (/10), 25-Question Interview Bank (thinking frameworks, no memorization), 10-Week Plan (Jan 25 – Apr 4), 8 Istanbul Intel cards.',
    '- Dad Brief: Unified .txt Master Report (Send .txt to Telegram, Download .txt, WhatsApp, Copy) + View All 8 Docs + auto-sync with unique code SA-YYMMDD-R##.',
    `Current screen the user is on: ${screen}. Message category: ${category}.`,
    'If the user reports a bug, complaint, or suggestion, thank them clearly and confirm it has been logged in the unified .txt report for the next update.',
  ].join('\n');

  const safeHistory = Array.isArray(body.history)
    ? body.history
        .slice(-6)
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
        .map((m) => ({ role: m.role, content: m.text.slice(0, 600) }))
    : [];

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.35,
        max_tokens: 320,
        messages: [
          { role: 'system', content: systemPrompt },
          ...safeHistory,
          { role: 'user', content: message },
        ],
      }),
    });

    if (!groqRes.ok) {
      throw new Error(`Groq HTTP ${groqRes.status}`);
    }
    const json = (await groqRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reply = json.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('Empty Groq reply');

    sendJson(res, 200, { ok: true, engine: 'groq-llama3.3', reply });
  } catch {
    sendJson(res, 200, {
      ok: true,
      engine: 'fallback',
      reply: deterministicFallbackReply(message, screen, category),
    });
  }
}
