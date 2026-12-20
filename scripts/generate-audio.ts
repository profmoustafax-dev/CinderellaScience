#!/usr/bin/env tsx
/**
 * Project Cinderella — Build-Time Neural TTS Audio Compiler (v1.1 Performance-Locked)
 *
 * Synthesizes Egyptian Arabic narration + crisp English term pronunciation using:
 *   Voice: Microsoft Azure Neural `ar-EG-SalmaNeural`
 *   SSML:  <prosody rate="-6%"> + <lang xml:lang="en-US"> around embedded English terms
 *   Codec: Single-Format HE-AAC v1 (.m4a) @ 24 kbps mono, 24 kHz
 *   Loudness: EBU R128 -16 LUFS, True Peak -1.5 dBTP, -movflags +faststart (~3.0 KB/sec)
 *
 * Usage (on author machine — NEVER runs in client browser):
 *   AZURE_SPEECH_KEY=... AZURE_SPEECH_REGION=westeurope npx tsx scripts/generate-audio.ts --subject science-prep1
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const SUBJECT_ARG_IDX = process.argv.indexOf('--subject');
const SUBJECT_ID = SUBJECT_ARG_IDX >= 0 ? process.argv[SUBJECT_ARG_IDX + 1] : 'science-prep1';
const DRY_RUN = process.argv.includes('--dry-run');

const AZURE_KEY = process.env.AZURE_SPEECH_KEY || '';
const AZURE_REGION = process.env.AZURE_SPEECH_REGION || 'westeurope';
const VOICE_NAME = 'ar-EG-SalmaNeural';

const PACK_DIR = path.resolve(process.cwd(), 'public/subjects', SUBJECT_ID);

interface AudioJob {
  id: string;
  outRelPath: string;
  ssmlBody: string;
  kind: 'coach' | 'term' | 'deep';
}

function escapeXmlText(raw: string): string {
  // Preserve explicit <lang xml:lang="en-US">...</lang> tags authored in speechAr
  const tokens = raw.split(/(<lang xml:lang="en-US">.*?<\/lang>)/g);
  return tokens
    .map((tok) => {
      if (tok.startsWith('<lang xml:lang="en-US">')) return tok;
      return tok
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    })
    .join('');
}

function buildSsml(inner: string, isEnglishTerm = false): string {
  if (isEnglishTerm) {
    return `<speak version="1.0" xml:lang="ar-EG">
  <voice name="${VOICE_NAME}">
    <prosody rate="-8%">
      <lang xml:lang="en-US">${escapeXmlText(inner)}</lang>
    </prosody>
  </voice>
</speak>`;
  }
  return `<speak version="1.0" xml:lang="ar-EG">
  <voice name="${VOICE_NAME}">
    <prosody rate="-6%">
      ${escapeXmlText(inner)}
    </prosody>
  </voice>
</speak>`;
}

function collectJobs(): AudioJob[] {
  const jobs: AudioJob[] = [];

  // 1. Core Coach Phrase Bank (~66 clips)
  const coachFile = path.join(PACK_DIR, 'coach-phrases.json');
  if (fs.existsSync(coachFile)) {
    const coach = JSON.parse(fs.readFileSync(coachFile, 'utf8'));
    for (const variants of Object.values(coach.phrases) as Array<Array<{ id: string; textAr: string; audioSrc: string }>>) {
      for (const v of variants) {
        jobs.push({ id: v.id, outRelPath: v.audioSrc, ssmlBody: v.textAr, kind: 'coach' });
      }
    }
  }

  // 2. Verbatim English Term Pronunciation Clips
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

  // 3. Deep Explanation Card Audio across all ready units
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

  return jobs;
}

async function synthesizeAndEncode(job: AudioJob): Promise<void> {
  const outAbs = path.join(PACK_DIR, job.outRelPath);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const ssml = buildSsml(job.ssmlBody, job.kind === 'term');
  if (DRY_RUN) {
    console.log(`[DRY-RUN] ${job.kind.toUpperCase()} -> ${job.outRelPath}`);
    return;
  }

  if (!AZURE_KEY) {
    throw new Error('Missing AZURE_SPEECH_KEY environment variable. Run with --dry-run to preview jobs.');
  }

  const endpoint = `https://${AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': AZURE_KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'riff-24khz-16bit-mono-pcm',
      'User-Agent': 'ProjectCinderellaAudioCompiler/1.0',
    },
    body: ssml,
  });

  if (!res.ok) {
    throw new Error(`Azure TTS failed (${res.status}) for ${job.id}: ${await res.text()}`);
  }

  const tmpWav = `${outAbs}.tmp.wav`;
  fs.writeFileSync(tmpWav, Buffer.from(await res.arrayBuffer()));

  // Encode single-format HE-AAC v1 (.m4a) @ 24 kbps mono, 24 kHz, -16 LUFS, -1.5 dBTP, faststart
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i', tmpWav,
      '-af', 'silenceremove=start_periods=1:start_silence=0.1:start_threshold=-50dB,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar', '24000',
      '-ac', '1',
      '-c:a', 'libfdk_aac',
      '-profile:a', 'aac_he',
      '-b:a', '24k',
      '-movflags', '+faststart',
      outAbs,
    ],
    { stdio: 'pipe' }
  );

  fs.unlinkSync(tmpWav);
  const kb = (fs.statSync(outAbs).size / 1024).toFixed(1);
  console.log(`[OK] ${job.outRelPath} (${kb} KB)`);
}

async function main() {
  const jobs = collectJobs();
  console.log(`Project Cinderella TTS Compiler — Subject: ${SUBJECT_ID} (${jobs.length} clips)`);
  for (const job of jobs) {
    await synthesizeAndEncode(job);
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
