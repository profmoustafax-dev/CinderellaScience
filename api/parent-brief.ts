import { readJsonBody, sendJson, type VercelLikeRequest, type VercelLikeResponse } from './_cors.ts';

function applyPublicHubCors(req: VercelLikeRequest, res: VercelLikeResponse): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin) {
    try {
      const parsed = new URL(origin);
      const allowed =
        (parsed.protocol === 'https:' &&
          (parsed.hostname.endsWith('.github.io') || parsed.hostname.endsWith('.vercel.app'))) ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1';
      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
    } catch {
      /* ignore invalid origin */
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return false;
  }
  return true;
}

interface ParentBriefBody {
  kind?: 'daily_brief' | 'cycle_analysis';
  text?: string;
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
    body = (await readJsonBody(req, 64 * 1024)) as ParentBriefBody;
  } catch (err) {
    sendJson(res, 400, { ok: false, code: 'INVALID_JSON', error: String(err) });
    return;
  }

  const kind = body.kind === 'cycle_analysis' ? 'cycle_analysis' : 'daily_brief';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 4000) {
    sendJson(res, 400, {
      ok: false,
      code: 'INVALID_PAYLOAD',
      error: 'Report text is required and must be <= 4000 chars.',
    });
    return;
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (!botToken || !chatId) {
    sendJson(res, 200, {
      ok: false,
      reason: 'TELEGRAM_NOT_CONFIGURED',
      error: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel Environment Variables.',
    });
    return;
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });
    const tgJson = (await tgRes.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!tgRes.ok || !tgJson.ok) {
      sendJson(res, 502, {
        ok: false,
        reason: 'TELEGRAM_API_ERROR',
        error: tgJson.description || `Telegram HTTP ${tgRes.status}`,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      delivered: 'telegram',
      kind,
    });
  } catch (err) {
    sendJson(res, 502, {
      ok: false,
      reason: 'TELEGRAM_NETWORK_ERROR',
      error: String(err),
    });
  }
}
