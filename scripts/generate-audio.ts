#!/usr/bin/env tsx
/**
 * Project Cinderella — Build-Time Neural TTS Audio Compiler (v1.3 — Locked ar-EG-SalmaNeural)
 *
 * Pre-generates 100% static, offline-first Cairo Egyptian Arabic (.m4a) audio assets at build time:
 *   - Egyptian Arabic Voice: Microsoft Neural `ar-EG-SalmaNeural` (`rate: -6%`)
 *   - English Science Term Voice: Microsoft Neural `en-US-JennyNeural` (`rate: -8%`)
 *   - Codec: AAC (.m4a) mono 24 kHz, EBU R128 -16 LUFS, True Peak -1.5 dBTP, -movflags +faststart
 *
 * Usage (author/build machine only — NEVER runs in browser):
 *   npx tsx scripts/generate-audio.ts --subject science-prep1
 *   npx tsx scripts/generate-audio.ts --subject science-prep1 --force
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const SUBJECT_ARG_IDX = process.argv.indexOf('--subject');
const SUBJECT_ID = SUBJECT_ARG_IDX >= 0 ? process.argv[SUBJECT_ARG_IDX + 1] : 'science-prep1';
const ONLY_ARG_IDX = process.argv.indexOf('--only');
const ONLY_KINDS =
  ONLY_ARG_IDX >= 0 ? new Set(process.argv[ONLY_ARG_IDX + 1].split(',').map((s) => s.trim())) : null;
const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');

const AR_VOICE = 'ar-EG-SalmaNeural';
const EN_VOICE = 'en-US-JennyNeural';
const PACK_DIR = path.resolve(process.cwd(), 'public/subjects', SUBJECT_ID);

interface AudioJob {
  id: string;
  outRelPath: string;
  ssmlBody: string;
  kind: 'coach' | 'term' | 'deep' | 'guide';
}

const GUIDE_SCRIPTS: Array<{ id: string; outRelPath: string; textAr: string }> = [
  {
    id: 'guide-home',
    outRelPath: 'audio/guide/home.m4a',
    textAr:
      'أهلاً يا سندريلا في الصفحة الرئيسية! من تحت تقدري تضغطي على ابدئي المذاكرة لجولتك اليومية، أو تختاري أي درس من دروس الوحدات الأربعة للترم الأول، وكمان تقدري تدخلي على امتحان كل وحدة أو الامتحان الشامل للترم في أي وقت.',
  },
  {
    id: 'guide-lesson',
    outRelPath: 'audio/guide/lesson.m4a',
    textAr:
      'هنا شاشة شرح الدرس يا سندريلا! اضغطي على اسمعي الشرح عشان أشرحلك الفكرة بالتفصيل بالعامية المصرية، ولو عايزة مثال تاني اضغطي على طريقة تانية، وحلّي التأكيد السريع الصغير عشان تفتحي الكارت اللي بعده.',
  },
  {
    id: 'guide-practice',
    outRelPath: 'audio/guide/practice.m4a',
    textAr:
      'هنا جولة التدريب الذكي يا سندريلا! اختاري الإجابة اللي شايفاها صح، ولو مش عارفة السؤال اضغطي مش عارفة من غير أي قلق وأنا هرجع أشرحلك الفكرة خطوة بخطوة.',
  },
  {
    id: 'guide-exam',
    outRelPath: 'audio/guide/exam.m4a',
    textAr:
      'أنتِ دلوقتي في شاشة الامتحان الرسمي يا سندريلا. خدي نفس هادي، جاوبي الأسئلة بالترتيب بالزراير اللي تحت، وفي الآخر تقدري تراجعي نتيجتك وتعالجي أي خطأ بضغطة واحدة.',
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

  // 1. UI Guide Clips
  for (const g of GUIDE_SCRIPTS) {
    jobs.push({ id: g.id, outRelPath: g.outRelPath, ssmlBody: g.textAr, kind: 'guide' });
  }

  // 2. Deep Explanation Card Audio across all ready units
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

  // 3. Verbatim English Term Pronunciation Clips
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

  // 4. Core Coach Phrase Bank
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

  return ONLY_KINDS ? jobs.filter((j) => ONLY_KINDS.has(j.kind)) : jobs;
}

async function synthMp3Edge(job: AudioJob): Promise<Buffer> {
  const isTerm = job.kind === 'term';
  const plainText = stripSsmlToPlain(job.ssmlBody);
  const tts = new MsEdgeTTS();
  await tts.setMetadata(isTerm ? EN_VOICE : AR_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(plainText, { rate: isTerm ? '-8%' : '-6%' });
  const chunks: Buffer[] = [];
  for await (const chunk of audioStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  tts.close();
  const buf = Buffer.concat(chunks);
  if (buf.length < 256) {
    throw new Error(`Empty audio stream returned for ${job.id}`);
  }
  return buf;
}

async function synthesizeAndEncode(job: AudioJob): Promise<void> {
  const outAbs = path.join(PACK_DIR, job.outRelPath);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  if (DRY_RUN) {
    console.log(`[DRY-RUN] ${job.kind.toUpperCase()} -> ${job.outRelPath}`);
    return;
  }

  if (!FORCE && fs.existsSync(outAbs) && fs.statSync(outAbs).size > 512) {
    return;
  }

  let mp3Buf: Buffer | null = null;
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      mp3Buf = await synthMp3Edge(job);
      break;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }

  if (!mp3Buf) {
    throw lastErr instanceof Error ? lastErr : new Error(`Failed to synthesize ${job.id}`);
  }

  const tmpMp3 = `${outAbs}.tmp.mp3`;
  fs.writeFileSync(tmpMp3, mp3Buf);

  const codecArgs = HAS_FDK_AAC
    ? ['-c:a', 'libfdk_aac', '-profile:a', 'aac_he', '-b:a', '24k']
    : ['-c:a', 'aac', '-b:a', '28k'];

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      tmpMp3,
      '-af',
      'silenceremove=start_periods=1:start_silence=0.06:start_threshold=-50dB,loudnorm=I=-16:TP=-1.5:LRA=11',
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

  fs.unlinkSync(tmpMp3);
  const kb = (fs.statSync(outAbs).size / 1024).toFixed(1);
  console.log(`[OK] ${job.outRelPath} (${kb} KB)`);
}

async function main() {
  const jobs = collectJobs();
  console.log(`Project Cinderella TTS Compiler — Subject: ${SUBJECT_ID} | Voice: ${AR_VOICE} | Clips: ${jobs.length}`);

  const concurrency = 6;
  let cursor = 0;
  let okCount = 0;
  let failCount = 0;

  async function worker() {
    while (cursor < jobs.length) {
      const idx = cursor++;
      const job = jobs[idx];
      try {
        await synthesizeAndEncode(job);
        okCount++;
      } catch (err) {
        failCount++;
        console.error(`[ERR] ${job.outRelPath}:`, err instanceof Error ? err.message : err);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  console.log(`Finished: ${okCount} OK, ${failCount} failed.`);
  if (failCount > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
