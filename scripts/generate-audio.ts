#!/usr/bin/env tsx
/**
 * Project Cinderella — Build-Time Cairo Egyptian Neural TTS Compiler (v2.1 — Batched Precision)
 *
 * Pre-generates 100% static, offline-first Cairo Egyptian Arabic (.m4a) audio assets at build time:
 *   - Egyptian Arabic Voice (`guide`, `deep`, `coach`):
 *       Gemini Native Neural TTS (`gemini-2.5-flash-preview-tts`, voice `Kore`) in smart multi-clip
 *       batches with DP proportional silence-splitting — authentic Cairo Egyptian older-sister
 *       persona ("نورا"), hard Cairo ج, zero formal MSA tanween, and native English code-switching.
 *   - Standalone English Science Terms (`term`):
 *       Microsoft Neural `en-US-JennyNeural` (`rate: -8%`) — crisp native American English pronunciation.
 *   - Codec: Single-format AAC (.m4a) mono 24 kHz, EBU R128 -16 LUFS, True Peak -1.5 dBTP, -movflags +faststart
 *
 * Strictly runs at BUILD TIME on the author machine — NEVER runs in the browser and NEVER ships API keys.
 *
 * Usage:
 *   npx tsx scripts/generate-audio.ts --subject science-prep1 --only coach --batch-size 29 --skip-ids sw1,sw2,sw3,gr1,gr2,gr3,sd1,sd2 --force
 *   npx tsx scripts/generate-audio.ts --subject science-prep1 --only deep --batch-size 7 --skip-ids u1-l1-c1,u1-l1-c2,u1-l1-c3,u1-l1-c4,u1-l1-c5,u1-l1-c7,u1-l1-c8 --force
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const getArg = (flag: string): string | null => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
};

const SUBJECT_ID = getArg('--subject') ?? 'science-prep1';
const ONLY_KINDS = getArg('--only')
  ? new Set(getArg('--only')!.split(',').map((s) => s.trim()))
  : null;
const SKIP_IDS = getArg('--skip-ids')
  ? new Set(getArg('--skip-ids')!.split(',').map((s) => s.trim()))
  : new Set<string>();
const BATCH_SIZE = Math.max(1, Number(getArg('--batch-size')) || 7);
const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

const GEMINI_BATCH_MODEL = 'gemini-2.5-flash-preview-tts';
const GEMINI_VOICE = 'Kore';
const EN_VOICE = 'en-US-JennyNeural';
const PACK_DIR = path.resolve(process.cwd(), 'public/subjects', SUBJECT_ID);

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

interface AudioJob {
  id: string;
  outRelPath: string;
  ssmlBody: string;
  kind: 'coach' | 'term' | 'deep' | 'guide';
}

interface SilenceInterval {
  start: number;
  end: number;
  dur: number;
  mid: number;
}

const GUIDE_SCRIPTS: Array<{ id: string; outRelPath: string; textAr: string }> = [
  {
    id: 'guide-home',
    outRelPath: 'audio/guide/home.m4a',
    textAr:
      'أهلاً يا سندريلا في الصفحة الرئيسية! من تحت تقدري تضغطي على ابدئي المذاكرة عشان تبدئي جولتك اليومية، أو تختاري أي درس من دروس الوحدات الأربعة بتوع الترم الأول، وكمان تقدري تدخلي على امتحان كل وحدة أو الامتحان الشامل للترم في أي وقت.',
  },
  {
    id: 'guide-lesson',
    outRelPath: 'audio/guide/lesson.m4a',
    textAr:
      'هنا شاشة شرح الدرس يا سندريلا! اضغطي على اسمعي الشرح عشان أشرحلك الفكرة بالتفصيل بالمصري، ولو عايزة مثال تاني اضغطي على طريقة تانية، وحلّي التأكيد السريع الصغير عشان تفتحي الكارت اللي بعده.',
  },
  {
    id: 'guide-practice',
    outRelPath: 'audio/guide/practice.m4a',
    textAr:
      'هنا جولة التدريب الذكي يا سندريلا! اختاري الإجابة اللي شايفاها صح، ولو مش عارفة السؤال اضغطي مش عارفة من غير أي قلق، وأنا هرجع أشرحلك الفكرة خطوة بخطوة.',
  },
  {
    id: 'guide-exam',
    outRelPath: 'audio/guide/exam.m4a',
    textAr:
      'أنتِ دلوقتي في شاشة الامتحان الرسمي يا سندريلا. خدي نفس هادي، جاوبي الأسئلة بالترتيب من الزراير اللي تحت، وفي الآخر تقدري تراجعي نتيجتك وتعالجي أي خطأ بضغطة واحدة.',
  },
];

function stripSsmlToPlain(raw: string): string {
  return raw
    .replace(/<lang[^>]*>([\s\S]*?)<\/lang>/gi, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectFdkAac(): boolean {
  try {
    const out = execFileSync('ffmpeg', ['-encoders'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.includes('libfdk_aac');
  } catch {
    return false;
  }
}

const HAS_FDK_AAC = detectFdkAac();

function collectJobs(): AudioJob[] {
  const jobs: AudioJob[] = [];

  for (const g of GUIDE_SCRIPTS) {
    jobs.push({ id: g.id, outRelPath: g.outRelPath, ssmlBody: g.textAr, kind: 'guide' });
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(PACK_DIR, 'manifest.json'), 'utf8'));
  for (const u of manifest.units) {
    if (u.status !== 'ready') continue;
    const unitPath = path.join(PACK_DIR, u.dataFile);
    if (!fs.existsSync(unitPath)) continue;
    const unitData = JSON.parse(fs.readFileSync(unitPath, 'utf8'));
    for (const lesson of unitData.lessons) {
      for (const card of lesson.cards) {
        jobs.push({
          id: card.cardId,
          outRelPath: card.deepAudio.src,
          ssmlBody: card.deepAudio.speechAr,
          kind: 'deep',
        });
      }
    }
  }

  const glossaryFile = path.join(PACK_DIR, 'glossary.json');
  if (fs.existsSync(glossaryFile)) {
    const terms = JSON.parse(fs.readFileSync(glossaryFile, 'utf8')) as Array<{
      termKcId: string;
      termEn: string;
      audioSrc: string;
    }>;
    for (const t of terms) {
      jobs.push({ id: t.termKcId, outRelPath: t.audioSrc, ssmlBody: t.termEn, kind: 'term' });
    }
  }

  const coachFile = path.join(PACK_DIR, 'coach-phrases.json');
  if (fs.existsSync(coachFile)) {
    const coach = JSON.parse(fs.readFileSync(coachFile, 'utf8'));
    for (const variants of Object.values(coach.phrases) as Array<
      Array<{ id: string; textAr: string; audioSrc: string }>
    >) {
      for (const v of variants) {
        jobs.push({ id: v.id, outRelPath: v.audioSrc, ssmlBody: v.textAr, kind: 'coach' });
      }
    }
  }

  return jobs.filter((j) => {
    if (ONLY_KINDS && !ONLY_KINDS.has(j.kind)) return false;
    if (SKIP_IDS.has(j.id)) return false;
    const outAbs = path.join(PACK_DIR, j.outRelPath);
    if (!FORCE && fs.existsSync(outAbs) && fs.statSync(outAbs).size > 512) return false;
    return true;
  });
}

function encodeM4aSegment(inWav: string, outAbs: string, ss?: number, to?: number): void {
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  const codecArgs = HAS_FDK_AAC
    ? ['-c:a', 'libfdk_aac', '-profile:a', 'aac_he', '-b:a', '24k']
    : ['-c:a', 'aac', '-b:a', '28k'];
  const trimArgs = ss !== undefined && to !== undefined ? ['-ss', ss.toFixed(3), '-to', to.toFixed(3)] : [];
  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...trimArgs,
      '-i',
      inWav,
      '-af',
      'silenceremove=start_periods=1:start_silence=0.04:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_silence=0.04:start_threshold=-46dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar',
      '24000',
      '-ac',
      '1',
      ...codecArgs,
      '-movflags',
      '+faststart',
      outAbs,
    ],
    { stdio: 'pipe' }
  );
}

function detectSilences(wavPath: string, totalDur: number, minDur = 0.5): SilenceInterval[] {
  const rawLog = execFileSync(
    'bash',
    ['-c', `ffmpeg -i "${wavPath}" -af silencedetect=noise=-35dB:d=${minDur} -f null - 2>&1`],
    { encoding: 'utf8' }
  );
  const silences: SilenceInterval[] = [];
  let curStart: number | null = null;
  for (const line of rawLog.split('\n')) {
    const ms = line.match(/silence_start:\s*([\d.]+)/);
    if (ms) curStart = parseFloat(ms[1]);
    const me = line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if (me && curStart !== null) {
      const end = parseFloat(me[1]);
      const dur = parseFloat(me[2]);
      if (curStart > 0.35 && end < totalDur - 0.25) {
        silences.push({ start: curStart, end, dur, mid: (curStart + end) / 2 });
      }
      curStart = null;
    }
  }
  return silences;
}

/**
 * Dynamic Programming proportional silence splitter:
 * Chooses exact N-1 inter-clip silence boundaries optimizing both silence duration
 * and proportional alignment with each script's character weight.
 */
function splitBatchBoundaries(
  silences: SilenceInterval[],
  totalDur: number,
  texts: string[]
): number[] {
  const N = texts.length;
  if (N === 1) return [0, totalDur];

  const weights = texts.map((t) => Math.max(12, t.replace(/[\s،؟!.,:()\-]/g, '').length));
  const totalW = weights.reduce((a, b) => a + b, 0);
  const expDurs = weights.map((w) => (totalDur * w) / totalW);

  // Build candidate cut points: [0, ...silence mids, totalDur]
  const pts: Array<{ t: number; silDur: number }> = [
    { t: 0, silDur: 0 },
    ...silences.map((s) => ({ t: s.mid, silDur: s.dur })),
    { t: totalDur, silDur: 0 },
  ];

  const M = pts.length;
  if (M - 2 < N - 1) {
    // Fallback: proportional boundaries snapped to nearest available silence
    const out = [0];
    let acc = 0;
    for (let i = 0; i < N - 1; i++) {
      acc += expDurs[i];
      let best = acc;
      let bestDist = Infinity;
      for (const s of silences) {
        const d = Math.abs(s.mid - acc);
        if (d < bestDist && d < expDurs[i] * 0.45 && s.mid > out[out.length - 1] + 0.5) {
          bestDist = d;
          best = s.mid;
        }
      }
      out.push(best);
    }
    out.push(totalDur);
    return out;
  }

  // DP[i][j] = min cost to place first i segments ending at pts[j]
  const INF = 1e12;
  const dp: number[][] = Array.from({ length: N + 1 }, () => new Array(M).fill(INF));
  const prev: number[][] = Array.from({ length: N + 1 }, () => new Array(M).fill(-1));
  dp[0][0] = 0;

  for (let i = 1; i <= N; i++) {
    const jEnd = i === N ? M - 1 : M - (N - i) - 1;
    const jStart = i === N ? M - 1 : i;
    for (let j = jStart; j <= jEnd; j++) {
      const kMax = j - 1;
      for (let k = i - 1; k <= kMax; k++) {
        if (dp[i - 1][k] >= INF / 2) continue;
        const segDur = pts[j].t - pts[k].t;
        if (segDur < 0.8) continue;
        const ratio = segDur / expDurs[i - 1];
        const ratioPenalty = (ratio - 1) * (ratio - 1) * 5.0;
        const extremePenalty = ratio < 0.45 || ratio > 1.9 ? 25.0 : 0;
        const silBonus = i < N ? Math.min(pts[j].silDur, 2.2) * 2.2 : 0;
        const cost = dp[i - 1][k] + ratioPenalty + extremePenalty - silBonus;
        if (cost < dp[i][j]) {
          dp[i][j] = cost;
          prev[i][j] = k;
        }
      }
    }
  }

  if (dp[N][M - 1] >= INF / 2) {
    // Graceful proportional fallback if DP couldn't find feasible chain
    const out = [0];
    let acc = 0;
    for (let i = 0; i < N - 1; i++) {
      acc += expDurs[i];
      out.push(acc);
    }
    out.push(totalDur);
    return out;
  }

  const chosen: number[] = new Array(N + 1);
  let cur = M - 1;
  for (let i = N; i >= 0; i--) {
    chosen[i] = pts[cur].t;
    cur = i > 0 ? prev[i][cur] : 0;
  }
  return chosen;
}

async function synthBatchGeminiCairo(batch: AudioJob[], batchIdx: number): Promise<void> {
  if (!ai) throw new Error('GEMINI_API_KEY is missing');

  const texts = batch.map((j) => stripSsmlToPlain(j.ssmlBody));
  const isCoach = batch[0].kind === 'coach';

  const prompt = isCoach
    ? `اقرئي الجمل الـ ${batch.length} الجاية بصوت أخت مصرية قاهرية حنونة ومبهجة اسمها نورا بتشجّع أختها سندريلا بالعامية المصرية القاهرية الأصيلة (الجيم مصرية ناشفة زي g، ومن غير أي تشكيل فصحى أو تنوين، ونطق طبيعي وواضح للمصطلحات الإنجليزية).
مهم جداً: اقرئي كل جملة بطبيعية، ووقفي سكتة واضحة مدتها ثانية ونص بعد كل جملة قبل ما تبدئي الجملة اللي بعدها. متقريش الأرقام.

${texts.map((t, i) => `${i + 1}) ${t}`).join('\n\n')}`
    : `اقرئي الفقرات التعليمية الـ ${batch.length} الجاية بصوت أخت مصرية قاهرية شاطرة وحنونة اسمها نورا بتشرح علوم لأختها سندريلا بالعامية المصرية القاهرية الأصيلة (الجيم مصرية ناشفة زي g، ومن غير أي تنوين أو تشكيل فصحى على الكلام العامي، مع نطق إنجليزي واضح وطبيعي لكل المصطلحات العلمية الإنجليزية).
مهم جداً: اقرئي كل فقرة بطبيعية وسلاسة ومن غير توقف طويل جواها، وبعد نهاية كل فقرة وقفي سكتة واضحة مدتها ثانيتين قبل ما تبدئي الفقرة اللي بعدها. متقريش أرقام الفقرات.

${texts.map((t, i) => `${i + 1}) ${t}`).join('\n\n')}`;

  const t0 = Date.now();
  let pcm: Buffer | null = null;
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res: any = await ai.models.generateContent({
        model: GEMINI_BATCH_MODEL,
        contents: prompt,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } },
        },
      });
      const part = res?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData);
      if (!part?.inlineData?.data) throw new Error('No inlineData audio in response');
      pcm = Buffer.from(part.inlineData.data, 'base64');
      break;
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (msg.includes('per day') || msg.includes('quota')) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }

  if (!pcm) throw lastErr instanceof Error ? lastErr : new Error('Batch TTS failed');

  const tmpPcm = `/tmp/cinderella_batch_${batchIdx}.pcm`;
  const tmpWav = `/tmp/cinderella_batch_${batchIdx}.wav`;
  fs.writeFileSync(tmpPcm, pcm);
  execFileSync('ffmpeg', ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', tmpPcm, tmpWav], { stdio: 'pipe' });

  const totalDur = pcm.length / 48000;
  let silences = detectSilences(tmpWav, totalDur, isCoach ? 0.55 : 0.7);
  if (silences.length < batch.length - 1) {
    silences = detectSilences(tmpWav, totalDur, 0.35);
  }

  // Detect and trim extreme trailing silence hallucinations if any
  const effectiveEnd =
    silences.length > 0 && silences[silences.length - 1].dur > 10
      ? silences[silences.length - 1].start + 0.3
      : totalDur;
  const cleanSilences = silences.filter((s) => s.end < effectiveEnd - 0.15);

  const bounds = splitBatchBoundaries(cleanSilences, effectiveEnd, texts);
  console.log(
    `[BATCH ${batchIdx}] ${batch.length} clips synthesized in ${((Date.now() - t0) / 1000).toFixed(1)}s | total=${effectiveEnd.toFixed(1)}s | silences=${cleanSilences.length}`
  );

  for (let i = 0; i < batch.length; i++) {
    const job = batch[i];
    const outAbs = path.join(PACK_DIR, job.outRelPath);
    encodeM4aSegment(tmpWav, outAbs, bounds[i], bounds[i + 1]);
    const kb = (fs.statSync(outAbs).size / 1024).toFixed(1);
    console.log(
      `  [OK] ${job.outRelPath} (${(bounds[i + 1] - bounds[i]).toFixed(2)}s, ${kb} KB)`
    );
  }

  try {
    fs.unlinkSync(tmpPcm);
    fs.unlinkSync(tmpWav);
  } catch {}
}

async function synthTermEdge(job: AudioJob): Promise<void> {
  const outAbs = path.join(PACK_DIR, job.outRelPath);
  const plainText = stripSsmlToPlain(job.ssmlBody);
  const tts = new MsEdgeTTS();
  await tts.setMetadata(EN_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(plainText, { rate: '-8%' });
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  tts.close();
  const tmpMp3 = `${outAbs}.tmp.mp3`;
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(tmpMp3, Buffer.concat(chunks));
  try {
    encodeM4aSegment(tmpMp3, outAbs);
  } finally {
    if (fs.existsSync(tmpMp3)) fs.unlinkSync(tmpMp3);
  }
  const kb = (fs.statSync(outAbs).size / 1024).toFixed(1);
  console.log(`[OK] ${job.outRelPath} (${kb} KB)`);
}

async function main() {
  const jobs = collectJobs();
  console.log(
    `Project Cinderella Cairo Batch Compiler — Subject: ${SUBJECT_ID} | Pending Clips: ${jobs.length} | BatchSize: ${BATCH_SIZE}`
  );
  if (DRY_RUN) {
    for (const j of jobs) console.log(`[DRY-RUN] ${j.kind} -> ${j.outRelPath}`);
    return;
  }

  const termJobs = jobs.filter((j) => j.kind === 'term');
  const arJobs = jobs.filter((j) => j.kind !== 'term');

  for (const tj of termJobs) {
    await synthTermEdge(tj);
  }

  // Group Arabic jobs by kind so coach & deep aren't mixed in the same prompt
  const kinds: Array<'guide' | 'coach' | 'deep'> = ['guide', 'coach', 'deep'];
  let batchIdx = 1;
  for (const kind of kinds) {
    const group = arJobs.filter((j) => j.kind === kind);
    for (let i = 0; i < group.length; i += BATCH_SIZE) {
      const slice = group.slice(i, i + BATCH_SIZE);
      await synthBatchGeminiCairo(slice, batchIdx++);
    }
  }

  console.log('ALL BATCHES COMPLETED SUCCESSFULLY.');
}

main().catch((err) => {
  console.error('COMPILER ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
