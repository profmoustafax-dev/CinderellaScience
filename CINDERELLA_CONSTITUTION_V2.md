# CINDERELLA CONSTITUTION V2 — DUAL-DEPLOYMENT, ZERO-HANG AUDIO & 3-TIER AI COACH ARCHITECTURE

> **Authoritative Engineering & Pedagogical Constitution (v2.0)**  
> **Project:** Project Cinderella — Subject-Agnostic, Offline-First Mobile Adaptive Learning Engine  
> **Target Learner:** Cinderella, Prep 1 (Grade 7) Official Language Schools (*رسمية لغات*), Egypt  
> **Deployment Parity Guarantee:** **GitHub Pages + Vercel Hobby (`fra1` Frankfurt)** MUST match **`.ai.studio`** 100% with zero `HTTP 405` errors, zero stuck `"Loading..."` audio, zero `14s` AI Coach aborts, and true `390px` mobile portrait ergonomics.

---

## 1. SACRED IMMUTABLE LOCKS (NON-NEGOTIABLE)

1. **Pre-Recorded Cairo Egyptian Arabic Lesson Audio (`public/subjects/science-prep1/audio/`):**
   - All **43 verified `.m4a` files** (`u1-l1-c1.m4a` .. `u4-l2-c2.m4a`) are permanent verified artifacts. **NEVER** delete, overwrite, rename, or regenerate them during routine updates.
2. **Authentic Cairo Egyptian Arabic Hybrid Voice Engine:**
   - **Static Lesson Cards:** Instant `0ms` playback from bundled `.m4a` files (`assetUrl(...)` + Cache Storage `cinderella-audio-v4`).
   - **Primary Dynamic Egyptian Arabic TTS (AI Coach, UI Guide, fallback):** `gemini-4-live` (`apiVersion: "v1beta"`, `Modality.AUDIO`, `thinkingLevel: ThinkingLevel.MINIMAL`, `voiceName: "ar-eg-training-5"`, `<= 220`-char sentence chunking + PCM concatenation + `200ms` breath gap + minimum PCM byte verification).
   - **Standalone English Science Terms:** `msedge-tts@^2.1.1` (`en-US-JennyNeural`, `rate: "-8%"`).
   - **Emergency Fallback Only:** `msedge-tts` `ar-EG-SalmaNeural` (`rate: "-6%"`) ONLY if `gemini-4-live` fails. **NEVER** use browser `window.speechSynthesis` for Egyptian Arabic.
   - **Science Speech Normalization:** Expand chemical formulas and SI units (`H₂O`, `CO₂`, `NaCl`, `H₂SO₄`, `Ca(OH)₂`, `CaCO₃`, `pH`, `m/s²`) into clear spoken English words before `<read>...</read>`.
3. **Permanent Bilingual & Dialect Lock:**
   - **100% Crisp English:** All UI buttons, navigation tabs, badges, custom keypads (`Clear`, `Space`, `Backspace`), and Official Exam papers/controls.
   - **100% Warm Feminine Cairo Egyptian Arabic (`عامية مصرية قاهرية`):** All lesson explanations, feedback, micro-checks, UI Guide tips, and Nora's AI Coach advice addressed to Cinderella — **NEVER** stiff MSA (*فصحى*) and **NEVER** the word *"غلط"*. All official English Science terms remain verbatim inside `<bdi dir="ltr">`.
4. **Zero Client-Side Secret Exposure:**
   - All provider API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`) stay strictly server-side in `process.env`. `vite.config.ts` NEVER inlines API keys.

---

## 2. SINGLE-CODEBASE DUAL-DEPLOYMENT BRIDGE

- **Client Bridge (`src/lib/apiConfig.ts`):**
  - `apiUrl(path)`: Prepends `VITE_API_BASE_URL` when deployed on GitHub Pages; falls back cleanly to same-origin relative path on `.ai.studio` and local dev.
  - `assetUrl(path)`: Resolves static assets cleanly via `import.meta.env.BASE_URL` (stripping leading `/`) so subpath deployments (`/CinderellaScience/`) resolve `.m4a` and `.svg` files without 404s.
  - `apiHeaders()`: Attaches `Content-Type: application/json` and optional `x-cinderella-token` when `VITE_APP_SESSION_TOKEN` is configured.
- **Shared Framework-Agnostic Handlers (`server/handlers/`):**
  - `server/handlers/ttsHandler.ts` (IPv4-first DNS, `normalizeScienceSpeech`, `gemini-4-live` chunked WAV, `msedge-tts` MP3, SHA-256 LRU cache).
  - `server/handlers/aiRouter.ts` (3-Tier Cardless Free Giant AI Failover Router with soft cooldowns on `429`/`503`/`402`).
  - `server/handlers/coachHandler.ts` (Zod-validated adaptive coaching plan + 2–3 targeted MCQ drills, PII-free `studentAlias: "Cinderella"`, optional `subjectId` default `'science-prep1'`).
- **Dual Runtime Entrypoints:**
  - `.ai.studio` / Express: `server.ts` delegates `/api/health`, `/api/tts`, `/api/coach` to `server/handlers/*`.
  - Vercel Hobby (`fra1` Frankfurt): `vercel.json` (`fluid: true`, `regions: ["fra1"]`, `maxDuration: 120`) + thin serverless wrappers in `api/_cors.ts`, `api/health.ts`, `api/tts.ts`, `api/coach.ts`.

---

## 3. 3-TIER CARDLESS FREE GIANT AI FAILOVER ROUTER (`aiRouter.ts`)

1. **Tier 1A (`fast_nudge`):** `GEMINI_FAST_MODEL` (default `gemini-3.5-flash-lite`) with automatic fallback to verified Gemini Flash alias if unavailable.
2. **Tier 1B (`deep_diagnosis`):** `GEMINI_DEEP_MODEL` (default `gemini-3.8-flash`) → `GEMINI_DEEP_BACKUP_MODEL` (default `gemini-3.6-flash`) → verified Gemini Flash fallback. Uses strict JSON brace extraction + Zod validation (no brittle `responseSchema` lock and no `MINIMAL` thinking on deep reasoning models).
3. **Tier 2 (Groq Free):** `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` (when `GROQ_API_KEY` is configured).
4. **Tier 3A (OpenRouter `:free`):** Configurable free giant model (when `OPENROUTER_API_KEY` is configured).
5. **Tier 3B (Cloudflare Workers AI Free):** `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (when `CF_ACCOUNT_ID` & `CF_API_TOKEN` are configured).
6. **Tier 4 (Local Adaptive Fallback):** Deterministic local plan + calm `Local Adaptive` badge — zero error popups.

---

## 4. ZERO-HANG MOBILE AUDIO & SERVICE WORKER CONTRACT

- **Unmuted First-Gesture Silent-WAV Unlocker:** Registered on `pointerdown` / `keydown` (`audio.muted = false`) for iOS WebKit & Android Chrome compliance.
- **Bounded Timeouts & Readiness Watchdog:** `8s` static `.m4a` fetch timeout, `20s` live `/api/tts` timeout, `res.ok` + `audio/*` MIME validation, `6s` playback readiness watchdog.
- **Autoplay Rejection Recovery:** Catch `NotAllowedError` and expose `readyToTapPlay: true` (`"▶ Tap to Play"`) instead of leaving `isLoading: true`.
- **Service Worker (`public/sw.js`):** Strictly bypasses `/api/*` and never returns `index.html` for `.m4a` audio requests.

---

## 5. MOBILE PORTRAIT ERGONOMICS & EXAM INTEGRITY

- **1-Tap Card Navigation:** `Next Card` in `LessonStage.tsx` advances immediately on 1st tap.
- **Clean Diagram Framing:** `Zoom` pill sits compactly at `top-2 right-2` so bottom-center diagram labels are never occluded.
- **100% English Exam & Keypads:** Custom keypad keys (`Clear`, `Space`, `Backspace`) and Official Exam papers are strictly English.
- **Strict Blank-Exam Grading:** Unanswered questions across all 10 formats always evaluate to `partialCredit: 0, correct: false` (blank exam = `0 / 20 (0%)`).
- **True `390px` Portrait Fit:** Root containers enforce `width: 100%; max-width: 100vw; overflow-x: hidden / clip` while preserving native 2-finger Pinch-to-Zoom (`viewport` never uses `user-scalable=no` or `maximum-scale=1`).
