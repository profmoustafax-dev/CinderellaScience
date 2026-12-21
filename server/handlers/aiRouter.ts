import { GoogleGenAI } from '@google/genai';

/**
 * 3-Tier Cardless Free Giant AI Failover Router (`aiRouter.ts`)
 * - Tier 1A (`fast_nudge`): GEMINI_FAST_MODEL (default gemini-3.5-flash-lite) + verified Gemini backups
 * - Tier 1B (`deep_diagnosis`): GEMINI_DEEP_MODEL (default gemini-3.8-flash) -> GEMINI_DEEP_BACKUP_MODEL (default gemini-3.6-flash) + verified Gemini backups
 * - Tier 2 (Groq Free): openai/gpt-oss-120b -> qwen/qwen3.8-27b
 * - Tier 3A (OpenRouter :free): configurable free giant model
 * - Tier 3B (Cloudflare Workers AI Free): @cf/meta/llama-3.3-70b-instruct-fp8-fast
 * - Tier 4: Graceful local fallback signal (never crashes UI)
 *
 * Soft in-memory cooldowns skip rate-limited (429/503/402) or unavailable (404) models cleanly.
 */

export type CoachMode = 'fast_nudge' | 'deep_diagnosis';

export interface AiRouteResult {
  ok: true;
  rawText: string;
  json: unknown;
  provider: 'gemini' | 'groq' | 'openrouter' | 'cloudflare';
  model: string;
  tier: string;
}

export interface AiRouteFailure {
  ok: false;
  tier: 'local-fallback';
  reason: string;
}

// Soft in-memory cooldown map: modelKey -> cooldownUntilMs
const cooldownMap = new Map<string, number>();

function isCoolingDown(key: string): boolean {
  const until = cooldownMap.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownMap.delete(key);
    return false;
  }
  return true;
}

function setCooldown(key: string, ms: number): void {
  cooldownMap.set(key, Date.now() + ms);
}

function classifyHttpStatus(err: unknown): number {
  const anyErr = err as { status?: number; code?: number; message?: string };
  if (typeof anyErr?.status === 'number') return anyErr.status;
  if (typeof anyErr?.code === 'number') return anyErr.code;
  const msg = String(anyErr?.message || err || '');
  const lower = msg.toLowerCase();
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || lower.includes('quota')) return 429;
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('402') || lower.includes('payment')) return 402;
  if (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    lower.includes('not found') ||
    lower.includes('not supported') ||
    lower.includes('unknown model')
  ) {
    return 404;
  }
  return 500;
}

/**
 * Extracts the outermost balanced JSON object from raw LLM output
 * (strips markdown fences and surrounding prose cleanly without requiring fragile responseSchema locks).
 */
export function extractBalancedJson(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^\uFEFF/, '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Scan for outermost balanced { ... }
  }

  let startIdx = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) startIdx = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && startIdx !== -1) {
          const candidate = cleaned.slice(startIdx, i + 1);
          return JSON.parse(candidate);
        }
      }
    }
  }

  throw new Error('No balanced JSON object found in AI output');
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiModel(params: {
  ai: GoogleGenAI;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  timeoutMs: number;
}): Promise<string> {
  // Never pass responseSchema or MINIMAL thinking on gemini-3.8-flash / deep models.
  // Use low thinking on gemini-helium so it stays responsive within mobile latency budgets.
  const interaction = await withTimeout(
    params.ai.interactions.create({
      model: params.model,
      system_instruction: params.systemInstruction,
      input: params.userPrompt,
      ...(params.model === 'gemini-helium'
        ? { generation_config: { thinking_level: 'low' as const } }
        : {}),
      store: false,
      stream: false,
    }),
    params.timeoutMs,
    `Gemini(${params.model})`
  );

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error(`Empty output from Gemini(${params.model})`);
  }
  return text;
}

async function callOpenAiCompatibleProvider(params: {
  url: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  timeoutMs: number;
  extraHeaders?: Record<string, string>;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const res = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        ...(params.extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.35,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const e = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`) as Error & { status?: number };
      e.status = res.status;
      throw e;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error(`Empty content from ${params.model}`);
    }
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function callCloudflareWorkersAi(params: {
  accountId: string;
  apiToken: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  timeoutMs: number;
}): Promise<string> {
  // Validate accountId format strictly before building provider URL
  if (!/^[a-f0-9]{16,64}$/i.test(params.accountId)) {
    throw new Error('Invalid CF_ACCOUNT_ID format');
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${params.accountId}/ai/run/${params.model}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiToken}`,
      },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const e = new Error(`CF HTTP ${res.status}: ${errText.slice(0, 180)}`) as Error & { status?: number };
      e.status = res.status;
      throw e;
    }

    const data = (await res.json()) as { result?: { response?: string } };
    const text = data?.result?.response?.trim();
    if (!text) throw new Error('Empty response from Cloudflare Workers AI');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export function getAiRouterHealth() {
  const fastModel = process.env.GEMINI_FAST_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const deepModel = process.env.GEMINI_DEEP_MODEL?.trim() || 'gemini-3.8-flash';
  const deepBackup = process.env.GEMINI_DEEP_BACKUP_MODEL?.trim() || 'gemini-3.6-flash';
  return {
    geminiReady: Boolean(process.env.GEMINI_API_KEY?.trim()),
    groqReady: Boolean(process.env.GROQ_API_KEY?.trim()),
    openRouterReady: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    cloudflareReady: Boolean(process.env.CF_ACCOUNT_ID?.trim() && process.env.CF_API_TOKEN?.trim()),
    models: {
      fast: fastModel,
      deep: deepModel,
      deepBackup,
    },
  };
}

export async function routeAiJsonCall(params: {
  mode: CoachMode;
  systemInstruction: string;
  userPrompt: string;
  validate?: (parsed: unknown) => boolean;
}): Promise<AiRouteResult | AiRouteFailure> {
  const deadline = Date.now() + 19_500;
  const remainingMs = () => Math.max(2500, deadline - Date.now());

  const geminiAi = getGeminiClient();
  const fastModel = process.env.GEMINI_FAST_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const deepModel = process.env.GEMINI_DEEP_MODEL?.trim() || 'gemini-3.8-flash';
  const deepBackup = process.env.GEMINI_DEEP_BACKUP_MODEL?.trim() || 'gemini-3.6-flash';

  const geminiQueue =
    params.mode === 'deep_diagnosis'
      ? Array.from(new Set([deepModel, deepBackup, fastModel]))
      : Array.from(new Set([fastModel, 'gemini-helium']));

  const errors: string[] = [];

  // TIER 1 (1A fast_nudge / 1B deep_diagnosis): Google Gemini
  if (geminiAi) {
    let skipSlowDeepBackup = false;
    for (const model of geminiQueue) {
      if (Date.now() >= deadline - 1500) break;
      if (skipSlowDeepBackup && model === deepBackup && model !== fastModel) continue;
      const key = `gemini:${model}`;
      if (isCoolingDown(key)) continue;
      try {
        const perCallBudget =
          model === fastModel
            ? Math.min(11_000, remainingMs())
            : params.mode === 'deep_diagnosis'
              ? Math.min(13_500, remainingMs())
              : Math.min(9_500, remainingMs());
        const rawText = await callGeminiModel({
          ai: geminiAi,
          model,
          systemInstruction: params.systemInstruction,
          userPrompt: params.userPrompt,
          timeoutMs: perCallBudget,
        });
        const json = extractBalancedJson(rawText);
        if (params.validate && !params.validate(json)) {
          throw new Error(`Schema validation rejected output from ${model}`);
        }
        return {
          ok: true,
          rawText,
          json,
          provider: 'gemini',
          model,
          tier: params.mode === 'deep_diagnosis' ? 'tier1b-gemini-deep' : 'tier1a-gemini-fast',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const status = classifyHttpStatus(err);
        if (status === 429 || status === 503 || status === 402) {
          setCooldown(key, 60_000);
        } else if (status === 404) {
          setCooldown(key, 10 * 60_000);
        } else if (msg.includes('timed out') && model === deepModel) {
          // Primary deep model timed out; jump straight to fastModel to stay well under 22s
          skipSlowDeepBackup = true;
        }
        errors.push(`${key}: ${msg}`);
      }
    }
  }

  // TIER 2: Groq Free Giant Models
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const groqModels = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];
    for (const model of groqModels) {
      const key = `groq:${model}`;
      if (isCoolingDown(key)) continue;
      try {
        const rawText = await callOpenAiCompatibleProvider({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: groqKey,
          model,
          systemInstruction: params.systemInstruction,
          userPrompt: params.userPrompt,
          timeoutMs: 12000,
        });
        const json = extractBalancedJson(rawText);
        if (params.validate && !params.validate(json)) {
          throw new Error(`Schema validation rejected output from groq:${model}`);
        }
        return {
          ok: true,
          rawText,
          json,
          provider: 'groq',
          model,
          tier: 'tier2-groq',
        };
      } catch (err) {
        const status = classifyHttpStatus(err);
        if (status === 429 || status === 503 || status === 402) setCooldown(key, 60_000);
        else if (status === 404) setCooldown(key, 10 * 60_000);
        errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // TIER 3A: OpenRouter :free
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const model = process.env.OPENROUTER_FREE_MODEL?.trim() || 'meta-llama/llama-3.3-70b-instruct:free';
    const key = `openrouter:${model}`;
    if (!isCoolingDown(key)) {
      try {
        const rawText = await callOpenAiCompatibleProvider({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: openRouterKey,
          model,
          systemInstruction: params.systemInstruction,
          userPrompt: params.userPrompt,
          timeoutMs: 12000,
          extraHeaders: {
            'HTTP-Referer': 'https://profmoustafaiesa-ui.github.io',
            'X-Title': 'Project Cinderella Science',
          },
        });
        const json = extractBalancedJson(rawText);
        if (params.validate && !params.validate(json)) {
          throw new Error(`Schema validation rejected output from openrouter:${model}`);
        }
        return {
          ok: true,
          rawText,
          json,
          provider: 'openrouter',
          model,
          tier: 'tier3a-openrouter-free',
        };
      } catch (err) {
        const status = classifyHttpStatus(err);
        if (status === 429 || status === 503 || status === 402) setCooldown(key, 60_000);
        errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // TIER 3B: Cloudflare Workers AI Free
  const cfAccount = process.env.CF_ACCOUNT_ID?.trim();
  const cfToken = process.env.CF_API_TOKEN?.trim();
  if (cfAccount && cfToken) {
    const model = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
    const key = `cloudflare:${model}`;
    if (!isCoolingDown(key)) {
      try {
        const rawText = await callCloudflareWorkersAi({
          accountId: cfAccount,
          apiToken: cfToken,
          model,
          systemInstruction: params.systemInstruction,
          userPrompt: params.userPrompt,
          timeoutMs: 12000,
        });
        const json = extractBalancedJson(rawText);
        if (params.validate && !params.validate(json)) {
          throw new Error(`Schema validation rejected output from cloudflare:${model}`);
        }
        return {
          ok: true,
          rawText,
          json,
          provider: 'cloudflare',
          model,
          tier: 'tier3b-cloudflare-free',
        };
      } catch (err) {
        const status = classifyHttpStatus(err);
        if (status === 429 || status === 503 || status === 402) setCooldown(key, 60_000);
        errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  return {
    ok: false,
    tier: 'local-fallback',
    reason: errors.length > 0 ? errors[errors.length - 1] : 'No upstream AI providers configured',
  };
}
