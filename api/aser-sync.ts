import { readJsonBody, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import {
  applyPublicHubCors,
  loadCloudSnapshot,
  saveCloudSnapshot,
  sendTelegramDocument,
  sendTelegramMessage,
  todayCairo,
  type CloudSnapshot,
} from './_telegramStore.ts';

interface SyncBody {
  msgCode?: string;
  rev?: number;
  day?: string;
  trigger?: string;
  dailyBriefText?: string;
  cycleAnalysisText?: string;
  sendInstant?: boolean;
  includeCycleAnalysis?: boolean;
  meta?: CloudSnapshot['meta'];
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyPublicHubCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST for /api/aser-sync' });
    return;
  }

  let body: SyncBody;
  try {
    body = (await readJsonBody(req, 256 * 1024)) as SyncBody;
  } catch (err) {
    sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: String(err) });
    return;
  }

  const day = typeof body.day === 'string' && body.day.length === 10 ? body.day : todayCairo();
  const rev = typeof body.rev === 'number' && Number.isFinite(body.rev) ? Math.max(0, Math.floor(body.rev)) : 1;
  const trigger = typeof body.trigger === 'string' ? body.trigger.slice(0, 32) : 'UPDATE';
  const msgCode =
    typeof body.msgCode === 'string' && body.msgCode.trim()
      ? body.msgCode.trim().slice(0, 40)
      : `SA-${day.replace(/-/g, '').slice(2)}-R${String(rev).padStart(2, '0')}`;
  const dailyBriefText = typeof body.dailyBriefText === 'string' ? body.dailyBriefText.trim().slice(0, 4000) : '';
  const cycleAnalysisText =
    typeof body.cycleAnalysisText === 'string' ? body.cycleAnalysisText.trim().slice(0, 120000) : undefined;

  if (!dailyBriefText) {
    sendJson(res, 400, { ok: false, code: 'INVALID_PAYLOAD', error: 'dailyBriefText is required.' });
    return;
  }

  // Dedupe check against cloud snapshot so the exact same code never spams instant Telegram twice
  const existing = await loadCloudSnapshot();
  const alreadySentInstant = existing?.lastInstantSentCode === msgCode;

  let instantSent = false;
  let instantReason: string | undefined;

  if (body.sendInstant && !alreadySentInstant) {
    const header = `⚡ إشعار فوري [${msgCode} · ${trigger}]`;
    if (body.includeCycleAnalysis && cycleAnalysisText) {
      const caption = `${header}\n${dailyBriefText}`;
      const filename = `SuperAser_Log_${msgCode}.txt`;
      const tg = await sendTelegramDocument(filename, `${header}\n\n${cycleAnalysisText}`, caption);
      instantSent = tg.ok;
      instantReason = tg.reason;
    } else {
      const tg = await sendTelegramMessage(`${header}\n\n${dailyBriefText}`);
      instantSent = tg.ok;
      instantReason = tg.reason;
    }
  } else if (alreadySentInstant) {
    instantSent = true;
    instantReason = 'DEDUPED_ALREADY_SENT';
  }

  const snapshot: CloudSnapshot = {
    msgCode,
    rev,
    day,
    trigger,
    dailyBriefText,
    cycleAnalysisText,
    lastInstantSentCode: instantSent ? msgCode : (existing?.lastInstantSentCode ?? null),
    updatedAt: new Date().toISOString(),
    meta: body.meta,
  };

  const cloudSaved = await saveCloudSnapshot(snapshot);

  sendJson(res, 200, {
    ok: instantSent || cloudSaved,
    msgCode,
    instantSent,
    cloudSaved,
    reason: instantReason,
  });
}
