import { applyCorsAndAuth, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';
import { isTelegramConfigured, isUpstashConfigured } from './_telegramStore.ts';
import { getTtsHealthInfo } from '../server/handlers/ttsHandler.ts';
import { getAiRouterHealth } from '../server/handlers/aiRouter.ts';
import { getSttHealthInfo } from '../server/handlers/sttHandler.ts';

export default function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyCorsAndAuth(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Use GET for /api/health' });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    runtime: 'vercel-fra1',
    telegramReady: isTelegramConfigured(),
    upstashReady: isUpstashConfigured(),
    dailyCronSchedule: '0 19 * * * (21:00 Cairo)',
    ...getAiRouterHealth(),
    ...getTtsHealthInfo(),
    ...getSttHealthInfo(),
  });
}
