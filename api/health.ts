import { applyCorsAndAuth, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors';
import { getTtsHealthInfo } from '../server/handlers/ttsHandler';
import { getAiRouterHealth } from '../server/handlers/aiRouter';

export default function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyCorsAndAuth(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Use GET for /api/health' });
    return;
  }

  sendJson(res, 200, {
    ok: true,
    runtime: 'vercel-fra1',
    ...getAiRouterHealth(),
    ...getTtsHealthInfo(),
  });
}
