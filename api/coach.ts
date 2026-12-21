import {
  applyCorsAndAuth,
  readJsonBody,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_cors.ts';
import { handleCoachRequest } from '../server/handlers/coachHandler.ts';

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyCorsAndAuth(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Use POST for /api/coach' });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { code: 'INVALID_JSON', error: 'Invalid JSON request body.' });
    return;
  }

  const result = await handleCoachRequest(body);
  sendJson(res, result.status, result.json);
}
