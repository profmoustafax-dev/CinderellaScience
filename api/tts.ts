import {
  applyCorsAndAuth,
  readJsonBody,
  sendJson,
  type VercelLikeRequest,
  type VercelLikeResponse,
} from './_cors.ts';
import { handleTtsRequest } from '../server/handlers/ttsHandler.ts';

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (!applyCorsAndAuth(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Use POST for /api/tts' });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { code: 'INVALID_JSON', error: 'Invalid JSON request body.' });
    return;
  }

  const result = await handleTtsRequest(body);
  if (result.buffer && result.contentType) {
    res.statusCode = result.status;
    res.setHeader('Content-Type', result.contentType);
    for (const [k, v] of Object.entries(result.headers ?? {})) {
      res.setHeader(k, v);
    }
    res.end(result.buffer);
    return;
  }

  sendJson(res, result.status, result.json ?? { code: 'TTS_ERROR', error: 'TTS failed' });
}
