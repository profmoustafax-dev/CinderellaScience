import type { VercelLikeRequest, VercelLikeResponse } from './_cors.ts';

export const SNAPSHOT_REDIS_KEY = 'superaser:latest_snapshot:v1';

export interface CloudSnapshot {
  msgCode: string;
  rev: number;
  day: string; // YYYY-MM-DD (Africa/Cairo)
  trigger: string;
  dailyBriefText: string;
  cycleAnalysisText?: string;
  lastInstantSentCode?: string | null;
  updatedAt: string;
  meta?: {
    totalSeen?: number;
    totalQuestions?: number;
    totalCorrect?: number;
    docsReady?: number;
    docsTotal?: number;
    discoveryRounds?: number;
  };
}

export function applyPublicHubCors(req: VercelLikeRequest, res: VercelLikeResponse): boolean {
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
      /* ignore */
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return false;
  }
  return true;
}

export function isTelegramConfigured(): boolean {
  return Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim() && (process.env.TELEGRAM_CHAT_ID || '').trim());
}

export function isUpstashConfigured(): boolean {
  return Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || '').trim() && (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
  );
}

function splitTelegramChunks(text: string, maxLen = 3850): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return [trimmed];
  const lines = trimmed.split('\n');
  const parts: string[] = [];
  let cur = '';
  for (const line of lines) {
    if (cur && cur.length + 1 + line.length > maxLen) {
      parts.push(cur);
      cur = line;
    } else {
      cur = cur ? `${cur}\n${line}` : line;
    }
  }
  if (cur) parts.push(cur);
  if (parts.length <= 1) return parts;
  return parts.map((p, idx) => `📄 (${idx + 1}/${parts.length})\n${p}`);
}

export async function sendTelegramMessage(
  text: string,
): Promise<{ ok: boolean; reason?: string; error?: string }> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) {
    return {
      ok: false,
      reason: 'TELEGRAM_NOT_CONFIGURED',
      error: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel Environment Variables.',
    };
  }

  const chunks = splitTelegramChunks(text, 3850);
  try {
    for (const chunk of chunks) {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: chunk,
          disable_web_page_preview: true,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (!res.ok || !json.ok) {
        return {
          ok: false,
          reason: 'TELEGRAM_API_ERROR',
          error: json.description || `Telegram HTTP ${res.status}`,
        };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'TELEGRAM_NETWORK_ERROR', error: String(err) };
  }
}

export async function sendTelegramDocument(
  filename: string,
  content: string,
  caption?: string,
): Promise<{ ok: boolean; reason?: string; error?: string }> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) {
    return {
      ok: false,
      reason: 'TELEGRAM_NOT_CONFIGURED',
      error: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel Environment Variables.',
    };
  }

  try {
    const form = new FormData();
    form.append('chat_id', chatId);
    if (caption && caption.trim()) {
      form.append('caption', caption.trim().slice(0, 1000));
    }
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'SuperAser_Log.txt';
    // Include UTF-8 BOM so Windows Notepad, iOS QuickLook, and Android display Arabic cleanly
    const blob = new Blob(['\uFEFF' + content], { type: 'text/plain; charset=utf-8' });
    form.append('document', blob, safeName);

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: 'POST',
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        reason: 'TELEGRAM_API_ERROR',
        error: json.description || `Telegram HTTP ${res.status}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'TELEGRAM_NETWORK_ERROR', error: String(err) };
  }
}

export async function saveCloudSnapshot(snapshot: CloudSnapshot): Promise<boolean> {
  const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!baseUrl || !token) return false;

  try {
    const res = await fetch(`${baseUrl}/set/${encodeURIComponent(SNAPSHOT_REDIS_KEY)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(snapshot),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function loadCloudSnapshot(): Promise<CloudSnapshot | null> {
  const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!baseUrl || !token) return null;

  try {
    const res = await fetch(`${baseUrl}/get/${encodeURIComponent(SNAPSHOT_REDIS_KEY)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { result?: string | CloudSnapshot | null };
    if (!data.result) return null;
    if (typeof data.result === 'string') {
      return JSON.parse(data.result) as CloudSnapshot;
    }
    return data.result;
  } catch {
    return null;
  }
}

export function todayCairo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}
