import { sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import {
  isTelegramConfigured,
  isUpstashConfigured,
  loadCloudSnapshot,
  saveCloudSnapshot,
  sendTelegramDocument,
  sendTelegramMessage,
  todayCairo,
} from './_telegramStore.ts';

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Use GET for /api/daily-cron' });
    return;
  }

  // Optional CRON_SECRET guard if configured in Vercel
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (cronSecret) {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized cron call' });
      return;
    }
  }

  if (!isTelegramConfigured()) {
    sendJson(res, 200, { ok: false, reason: 'TELEGRAM_NOT_CONFIGURED' });
    return;
  }

  const today = todayCairo();
  const compactDate = today.replace(/-/g, '').slice(2);
  const snapshot = await loadCloudSnapshot();

  // Case 1: We have a snapshot from TODAY
  if (snapshot && snapshot.day === today) {
    const isDuplicateOfInstant = snapshot.lastInstantSentCode === snapshot.msgCode;
    const statusBadge = isDuplicateOfInstant
      ? '✅ نسخة تأكيد يومية (مطابقة لآخر إشعار فوري — لم يفتك شيء)'
      : '🆕 تحديث جديد لم يصلك بالإشعار الفوري';

    const header = `🕘 التقرير اليومي المجدول (9 مساءً) [${snapshot.msgCode} · DAILY-9PM]\n${statusBadge}`;
    const tg = snapshot.cycleAnalysisText
      ? await sendTelegramDocument(
          `SuperAser_Daily9PM_${snapshot.msgCode}.txt`,
          `${header}\n\n${snapshot.cycleAnalysisText}`,
          `${header}\n\n${snapshot.dailyBriefText}`,
        )
      : await sendTelegramMessage(`${header}\n\n${snapshot.dailyBriefText}`);
    if (tg.ok && !isDuplicateOfInstant) {
      await saveCloudSnapshot({ ...snapshot, lastInstantSentCode: snapshot.msgCode });
    }
    sendJson(res, 200, {
      ok: tg.ok,
      mode: isDuplicateOfInstant ? 'daily_duplicate_confirmation' : 'daily_new_delivery',
      msgCode: snapshot.msgCode,
      error: tg.error,
    });
    return;
  }

  // Case 2: No activity synced today (Rest day OR Upstash not configured yet)
  const restCode = `SA-${compactDate}-REST`;
  const lastSeen = snapshot?.meta?.totalSeen ?? 0;
  const lastTotal = snapshot?.meta?.totalQuestions ?? 293;
  const lastDocs = snapshot?.meta?.docsReady ?? 0;
  const lastRounds = snapshot?.meta?.discoveryRounds ?? 0;
  const dbHint = isUpstashConfigured()
    ? `آخر تحديث محفوظ كان بتاريخ: ${snapshot?.day ?? 'لا يوجد بعد'} (كود: ${snapshot?.msgCode ?? '—'})`
    : 'ملاحظة تقنية: اربط Upstash Redis المجاني في Vercel لحفظ آخر حالة بين الجلسات.';

  const restMessage = [
    `🕘 التقرير اليومي المجدول (9 مساءً) [${restCode} · DAILY-9PM]`,
    `1) الإيقاع: لم يتم فتح التطبيق اليوم (يوم راحة / إعادة شحن)`,
    `2) آخر تغطية مسجلة للنماذج: ${lastSeen}/${lastTotal} سؤال · أوراق المنحة: ${lastDocs}/8 · جولات الاستكشاف: ${lastRounds}/4`,
    `3) اعمل الليلة (DO): افتح كلام عادي ودود مع آسر عن يومه أو لعبه بدون أي ذكر للمذاكرة أو الامتحانات.`,
    `4) وقّف الليلة (STOP): ممنوع سؤال «ما ذاكرتش ليه النهارده؟» — الهدوء هو اللي بيخليه يفتح التطبيق بكرة بنفسه.`,
    `— ${dbHint}`,
  ].join('\n');

  const tg = await sendTelegramMessage(restMessage);
  sendJson(res, 200, {
    ok: tg.ok,
    mode: 'daily_rest_report',
    msgCode: restCode,
    upstashConfigured: isUpstashConfigured(),
    error: tg.error,
  });
}
