import { readJsonBody, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import {
  applyPublicHubCors,
  loadCloudSnapshot,
  saveCloudSnapshot,
  sendTelegramDocument,
  sendTelegramMessage,
  todayCairo,
} from './_telegramStore.ts';

interface ParentBriefBody {
  kind?: 'daily_brief' | 'cycle_analysis';
  msgCode?: string;
  text?: string;
  caption?: string;
  meta?: Record<string, unknown>;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyPublicHubCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST for /api/parent-brief' });
    return;
  }

  let body: ParentBriefBody;
  try {
    body = (await readJsonBody(req, 256 * 1024)) as ParentBriefBody;
  } catch (err) {
    sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: String(err) });
    return;
  }

  const kind = body.kind === 'cycle_analysis' ? 'cycle_analysis' : 'daily_brief';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 120000) {
    sendJson(res, 400, {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'Report text is required and must be <= 120000 chars.',
    });
    return;
  }

  const day = todayCairo();
  const msgCode =
    typeof body.msgCode === 'string' && body.msgCode.trim()
      ? body.msgCode.trim().slice(0, 40)
      : `SA-${day.replace(/-/g, '').slice(2)}-MANUAL`;

  const filename = `SuperAser_Report_${msgCode}.txt`;
  const fileContent = `📩 تقرير Super Aser الموحّد الشامل [${msgCode}]\n\n${text}`;
  const caption =
    typeof body.caption === 'string' && body.caption.trim()
      ? `📎 التقرير الموحّد [${msgCode}]\n${body.caption.trim()}`
      : `📎 التقرير الموحّد الشامل [${msgCode} · .txt]`;
  const tg = await sendTelegramDocument(filename, fileContent, caption);

  if (!tg.ok) {
    sendJson(res, tg.reason === 'TELEGRAM_NOT_CONFIGURED' ? 200 : 502, {
      ok: false,
      msgCode,
      reason: tg.reason,
      error: tg.error,
    });
    return;
  }

  // Also record lastInstantSentCode in Upstash if configured so 9PM cron knows this code was already delivered
  const existing = await loadCloudSnapshot();
  if (existing && existing.day === day) {
    await saveCloudSnapshot({
      ...existing,
      lastInstantSentCode: msgCode,
      updatedAt: new Date().toISOString(),
    });
  }

  sendJson(res, 200, {
    ok: true,
    delivered: 'telegram',
    kind,
    msgCode,
  });
}
