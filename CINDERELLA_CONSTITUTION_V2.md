# CINDERELLA CONSTITUTION v2.1 (FINAL PRODUCTION MASTER — VISUAL WHITEBOARDS + DUAL PINNED AI ASSISTANTS + ARABIC TRACK)
## Project Cinderella — Subject-Agnostic, Hybrid Offline-First & Live Giant-AI Adaptive Learning Engine

> **USAGE PROTOCOL (READ FIRST ON EVERY NEW SUBJECT & EVERY UPDATE):**  
> Save this file at the repository root as `CINDERELLA_CONSTITUTION_V2.md` and paste it into Google AI Studio **Custom Instructions**. It supersedes all prior `v1.x` / `v2.0` drafts and governs **all 7 Prep 1 (Grade 7) Official Language School subjects** (`Science`, `Math`, `Arabic`, `English`, `Social Studies`, `ICT`, `Islamic Education`).

---

## PERMANENT LOCKS (NON-NEGOTIABLE ACROSS EVERY EDIT & UPDATE)

### LOCK A — Language, Dialect & Official Language School Bilingual Split
1. **App UI Controls & Navigation Buttons:** Clean, compact, consistent navigation (`Home`, `Explain`, `Practice`, `Ask Nora`, `My Plan`, `Next Card`, `Previous`, `Another Way`, `Listen`, `Final Exam`, `Zoom`, `🎤 Speak`) so Cinderella trains in a crisp Official Language School (*رسمية لغات*) interface (Arabic-taught subjects may show clean bilingual labels where helpful).
2. **English-Taught Subject Track (`science-prep1`, `math-prep1`, `ict-prep1`, `english-prep1` — `examLanguage: 'en'`):**
   * **Official Exams:** **100% verbatim Official Language School English** — prompts, choices, instructions, diagram labels, and virtual keyboards (ZERO Arabic words on English exam keyboards or question stems).
   * **Egyptian Language-School Bilingual Bridging Rule (Mandatory in Both Text & Audio):** In English-taught subjects (`Math`, `Science`, `ICT`), NEVER explain concepts using standalone Arabic-only terms! **Every time Nora mentions an academic concept in Cairo Arabic, she MUST immediately pair it with its exact official MOE English exam term right after it** — both in written cards and in spoken audio (e.g., *"المقام — الـ Denominator"*, *"النسبة — الـ Ratio"*, *"الزاويتين المتكاملتين — Supplementary Angles"*, *"الكتلة — الـ Mass"*) — with the English term rendered inside an isolated `<bdi dir="ltr" lang="en" translate="no">` tap-to-pronounce pill so Cinderella instantly bonds the Cairo meaning to the exact English term she sees in class and on her exam!
3. **Arabic-Taught Subject Track (`arabic-prep1`, `social-prep1`, `islamic-prep1` — `examLanguage: 'ar'`):**
   * **Official Exams, Textbook Texts & Terms:** **100% verbatim official Egyptian MOE Arabic** — prompts, reading passages, Quranic/poetic verses, grammar/I'rab labels (`المبتدأ، الخبر، الفاعل، المفعول به، همزة القطع، ألف الوصل، الأسلوب الخبري`), choices, Arabic keyboards, and `🎤 Speak` (`language: 'ar'`). **NEVER force English exam terms or English keyboards into Arabic-taught subjects!**
   * **Clear Pedagogical Contrast:** Keep quoted textbook passages, verses, and formal grammar rules in exact verbatim Arabic inside highlighted visual cards, while Nora explains them warmly in everyday Cairo Egyptian Arabic.
4. **Teaching Explanations, Practice Scaffolding, Micro-Checks, UI Guide & AI Assistants (ALL 7 Subjects):** **100% warm, natural, feminine Cairo Egyptian Arabic (*العامية المصرية القاهرية المؤنثة*)** in the persona of **Nora (*نورا*)**, a warm, smart Egyptian older sister addressing Cinderella (`بصي يا سندريلا، تعالي، دلوقتي، إزاي، عشان، مش، لسه، دوسي، جرّبي، قربتي`).
   * **STRICTLY FORBIDDEN ON ANY EDIT OR UPDATE:** Never drift into stiff Modern Standard Arabic (*الفصحى*: `انظر، هيا بنا، قم بالضغط، حيث أن، لذلك، يجب عليك، إجابة خاطئة`) in Nora's voice or coaching prose, never use non-Egyptian dialects, never use baby-talk, and never use the harsh word *"غلط"* (use *"قربتي"* / *"لسه محتاجة تظبيط"*).

### LOCK B — Authentic Cairo Egyptian Arabic Voice (Uncapped Real Teacher) & Hybrid Audio Engine
Apply these exact rules on initial build and **preserve them untouched on ALL future edits and updates**:
1. **Audio as the Real Teacher (NO Artificial Length/Word Caps + Brisk Engaging Tempo):**
   * **Never cap Nora's lesson explanation audio** at an artificial short word count or `30s` ceiling! Nora's voice is the primary private teacher: every lesson card and remediation explanation MUST teach thoroughly from scratch (typically `45–150 seconds` as needed) directly referencing the exact colors, arrows, and boxes on the companion Visual Whiteboard (*"بصي يا سندريلا على السهم الأزرق اللي طالع من الفعل ده..."*).
   * **Brisk Non-Boring Tempo:** Direct `gemini-4-live` (`ar-eg-training-5`) to speak at a lively, clear, engaging Cairo rhythm (zero slow droning), AND provide an on-player speed pill **`1.0× | 1.15× | 1.25× | 1.5×`** defaulting to **`1.15×`** (`preservesPitch = true`).
2. **Primary Dynamic Egyptian Arabic Voice (`POST /api/tts`, `mode: "ar-EG"`):** ALWAYS use the server-side **Gemini Live API** (`@google/genai`, `apiVersion: "v1beta"`, `model: "gemini-4-live"`, `responseModalities: [Modality.AUDIO]`, `thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }`) with the native Cairo Egyptian female preset **`voiceName: "ar-eg-training-5"`** (warm, natural 28-year-old Egyptian female studio voice).
   * **Verbatim Narrator System Prompt:** Instruct `gemini-4-live` strictly to read ONLY the exact text inside `<read>...</read>` verbatim from start to finish in authentic, brisk Cairo Egyptian Arabic (soft glottal `ق`, hard Egyptian `ج`, crisp English pronunciation for embedded English terms, clear enunciation of quoted Arabic textbook/verse phrases) — never conversing, never adding intros/outros, never stopping early.
   * **Bilingual Formula Normalizer (`normalizeScienceSpeech`):** Before sending text inside `<read>...</read>`, expand raw formulas/units into speakable English (`H₂O` → `H two O`, `CO₂` → `C O two`, `H₂SO₄` → `sulfuric acid`, `m/s²` → `meters per second squared`, `pH` → `P H`).
3. **Standalone English Terms (`mode: "en-US"`):** Use **`msedge-tts@^2.1.1`** (`en-US-JennyNeural`, `rate: "-8%"`, `AUDIO_24KHZ_48KBITRATE_MONO_MP3`) with `dns.setDefaultResultOrder('ipv4first')` for instant, unlimited pronunciation of standalone English academic terms (in English-taught subjects).
4. **Anti-Truncation Sentence-Chunking Rule:** Never send a single Arabic script `> 220` characters in one `gemini-4-live` turn. Always split at natural sentence boundaries (`.`, `!`, `؟`, `?`, or clause punctuation if oversized), synthesize each chunk to `24 kHz 16-bit mono PCM`, verify minimum PCM byte length (`>= max(12000, chunk.length * 100)`, retrying up to `3×` on short/empty output), concatenate chunks with a **`200–220 ms` silent breath gap**, and wrap into WAV.
5. **Fixed Lesson Cards (Pre-Recorded `.m4a` on GitHub Pages):** Pre-generate all static lesson explanation cards once using `gemini-4-live` (`ar-eg-training-5`) + sentence chunking, normalized via `ffmpeg` (`highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11`) into compact **`32 kbps` mono AAC-LC `.m4a` (`24 kHz`, `-movflags +faststart`)** stored in `public/subjects/<subjectId>/audio/`.
   * **STRICTLY FORBIDDEN:**
     * **NEVER** delete, overwrite, or regenerate existing verified `.m4a` lesson files during unrelated UI, layout, or feature updates.
     * **NEVER** replace `gemini-4-live` (`ar-eg-training-5`) with `msedge-tts` `ar-EG-SalmaNeural` as primary Arabic voice (Salma sounds stiff/MSA; allow ONLY as an emergency fallback if `gemini-4-live` is unreachable).
     * **NEVER** use browser `window.speechSynthesis` for Egyptian Arabic.
     * **NEVER** rely on `gemini-2.5-flash-preview-tts` or `gemini-3.8-flash-lite-tts` as primary live TTS (10 RPD Free Tier cap).
6. **Background Coach Lines (`coachSay`):** Keep automatic background encouragements cache-only / caption-based so live `gemini-4-live` synthesis stays fast and dedicated to explicit `Listen` taps and AI Assistant replies.

### LOCK C — Color-Coded Annotated Visual Whiteboards (Every Subject, Zero Dry Text Walls)
* **Visual-First Whiteboard Standard (`>= 75%` of all Lesson Cards across ALL 7 subjects):** Never present dry text-only study cards. Every concept, grammar rule, reading structure, beauty expression (*مواطن الجمال*), math formula, or science diagram MUST render a crisp, mobile-fitted (`358px` portrait), **zoomable color-coded SVG Whiteboard** with a non-overlapping **top-right `Zoom` pill**.
* **Consistent Semantic Color System on Every Whiteboard:**
  * **Coral/Red Box (`#EF4444`):** Common exam trap / spelling or grammar pitfall / forbidden error (used inside diagrams as a visual warning callout — never as a harsh full-screen failure flash!).
  * **Indigo / Sky Arrow (`#6C5CE7` / `#0284C7`):** Core rule, syntactic role arrow (e.g., `الفعل ← الفاعل ← المفعول به`, `همزة القطع`), or step-by-step cue.
  * **Botanical Emerald (`#248F68`):** Verified rule, final answer, or model exam takeaway.
  * **Warm Amber (`#D9822B`):** Subtle distinction / watch-out clue (e.g., `ألف الوصل` vs `همزة القطع`, sign flip, or unit check).
* **Audio-to-Whiteboard Synchronization:** Nora's uncapped Cairo Egyptian Arabic audio MUST explicitly guide Cinderella's eyes across the whiteboard's colors and arrows.
* **Strict MOE Textbook Math/Science Typesetting Law:** **NEVER** render raw ASCII/programming notation like `2^(x-1)`, `a*b`, `sqrt(...)`, or flat `(a+b)/(c+d)` anywhere in UI cards, exams, or SVG whiteboards! Always use true raised superscripts (KaTeX / HTML `<sup>` / SVG `<tspan baselineShift="super">`), true stacked horizontal fractions, proper `×` / `−`, and proper chemical subscripts (`H₂O`, `CO₂`).

### LOCK D — Two Permanently Pinned Top-Bar AI Assistants (Always Visible Across Every Screen)
Every screen's sticky Top Bar MUST permanently pin **two distinct, compact AI assistant buttons** backed by our shared Vercel `fra1` `POST /api/coach` bridge (`studentAlias: "Cinderella"`, `subjectId`, with offline fallback):
1. **`Ask Nora` (`requestKind: "ask_tutor"`) — Context-Aware Re-Explainer + App UI Helper:**
   * Automatically attaches live screen context: `{ requestKind: "ask_tutor", subjectId, studentAlias: "Cinderella", currentScreen, currentLessonId, currentLessonTitle, currentAudioScript, visibleControls, isOfficialExam, question }`.
   * Cinderella can **type OR tap `🎤 Speak`** (Cairo Arabic or English via `/api/stt`) to:
     * Ask about **anything she didn't understand from Nora's audio or whiteboard** → receives a **brand-new everyday Cairo Egyptian Arabic explanation & analogy** + playable `Listen` button (via `POST /api/tts` `mode: "ar-EG"`).
     * Ask **"الزرار ده بيعمل إيه؟ / What does this button do?"** about any button on screen → receives an instant warm Cairo Arabic walkthrough of the exact visible controls.
   * **Hermetic Exam Guard:** Inside Official Exams (`isOfficialExam: true`), `Ask Nora` explains **UI controls ONLY** and warmly refuses subject hints or answers until she submits the exam.
2. **`My Plan` (`requestKind: "daily_plan"`) — Auto-Refreshed Dynamic Study Planner:**
   * Automatically refreshes on **every fresh app open** (and on tap `Refresh Plan`), sending `{ requestKind: "daily_plan", subjectId, studentAlias: "Cinderella", masteryPct, completedLessons, totalLessons, weakLessons, unstudiedLessons, recentMistakes }`.
   * Displays Nora's warm Cairo Arabic session diagnosis (`Listen`-playable!) + **3 prioritized 1-tap `Start` missions** balancing **(a) fixing Cinderella's weakest points & recent mistakes** with **(b) advancing her unstudied textbook lessons** steadily toward `90%+` Excellence.

---

## 1. DECISIVE ZERO-COST PRODUCTION ARCHITECTURE (`$0/month`, ZERO CREDIT CARD)

### 1.1 Single-Codebase, Dual-Deployment Topology (1 Shared API Bridge for All 7 Subjects)

```text
================================================================================
[AUTHORING & SYNC]  Google AI Studio  ──(git push main)──►  GitHub Repository
================================================================================
                                    │
          ┌─────────────────────────┴──────────────────────────┐
          ▼                                                    ▼
[TARGET A: .ai.studio (Dev Workbench)]        [TARGET B: PRODUCTION FOR CINDERELLA]
 • Express server.ts + Vite build             ┌─────────────────────────────────────┐
 • Relative /api/* (VITE_API_BASE_URL="")     │ FRONTEND: GitHub Pages (1 repo/subj)│
 • Base path: "/"                             │ • https://<user>.github.io/<repo>/  │
                                              │ • Static React+Vite PWA + .m4a audio│
                                              │ • Base path: import.meta.env.BASE_URL│
                                              └──────────────────┬──────────────────┘
                                                                 │ HTTPS + Strict CORS
                                                                 │ + X-Cinderella-Token
                                                                 ▼
                                              ┌─────────────────────────────────────┐
                                              │ SHARED BACKEND: Vercel Hobby (fra1) │
                                              │ • ONE project serves ALL 7 subjects │
                                              │ • Node.js 22.x + Fluid Compute      │
                                              │ • 120s–300s ceiling (~56ms Cairo RTT)│
                                              │ • /api/coach (3-Tier Giant AI)      │
                                              │ • /api/tts (gemini-4-live + edge)   │
                                              └─────────────────────────────────────┘
```

### 1.2 Locked Infrastructure & Stack Matrix

| Dimension | Locked v2.0 Standard | Engineering Rationale (Dec 2026 Verified) |
| :--- | :--- | :--- |
| **Frontend Runtime** | **React 19 + TypeScript + Vite + Tailwind CSS v4 + Zustand + Hash Router (`#/...`)** | Highest code-gen reliability in Google AI Studio; zero GitHub Pages refresh 404s. |
| **Static Frontend Host** | **GitHub Pages** (`1 repo per subject` on the SAME GitHub account) | Unlimited free repos; `1 GB` per repo comfortably fits `~10–27 MB` of static `.m4a` audio + SVGs (`<= 35 MB`/repo). Never commit raw `.pdf` files in `public/`. |
| **Serverless API Bridge** | **Vercel Hobby** (`Node.js 22.x`, `Fluid Compute`, pinned strictly to **`fra1` Frankfurt**) | **$0/mo, no credit card, never sleeps.** Cairo→Frankfurt RTT is **`~56 ms`** (vs `~285 ms` to Dubai `dxb1`). Native Node `ws` supports both `gemini-4-live` & `msedge-tts`. Active CPU billing pauses on network I/O (`< 5%` of monthly free quota across all 7 subjects combined!). |
| **Multi-Subject Strategy** | **1 Shared Vercel API Project** serving all 7 GitHub Pages subject repos | One Vercel deploy + one set of free API keys powers all 7 subjects via `VITE_API_BASE_URL` + `subjectId`. Zero per-subject backend duplication. |
| **Excluded Dead/Flawed Hosts** | **NEVER USE:** Deno Deploy (sunsets Apr 2027), Render Free (15-min sleep / 60s wake), Supabase Free (7-day idle pause), Netlify Free (10s stream cap / 300 credits), HF Spaces (Docker paid), Cloudflare Workers for `msedge-tts`/PCM (`10ms` CPU cap, no Node `ws`). | Verified Dec 2026 operational disqualifiers. |
| **Dual-Target URL Resolver** | `src/lib/apiConfig.ts` (`apiUrl()` + `assetUrl()` using `VITE_API_BASE_URL` & `import.meta.env.BASE_URL`) | Permanently eliminates GitHub Pages `HTTP 405` on `/api/*` and `404` subpath breaks on `/subjects/.../audio/*.m4a`. |
| **Persistence** | **IndexedDB (Event-Sourced)** + 1-tap JSON Export/Import Backup (optional **Turso Free** 5GB SQLite if multi-device sync is added later) | Zero 7-day pause; survives offline study and device refreshes without data loss. |
| **Secret Hygiene** | **ZERO secrets in `vite.config.ts` or client bundle.** All API keys live strictly in Vercel / AI Studio server env vars. | Protects public GitHub Pages repos from automated key scraping. |

### 1.3 Mandatory Dual-Target Config Contract
* **`src/lib/apiConfig.ts`:**
  * `apiUrl('/api/coach')` → resolves to `"/api/coach"` when `VITE_API_BASE_URL` is empty (`.ai.studio`), or `"https://<vercel-app>.vercel.app/api/coach"` on GitHub Pages.
  * `assetUrl('subjects/science-prep1/audio/u1-l1-c1.m4a')` → strips any leading `/` and prefixes `import.meta.env.BASE_URL` (never uses root-relative `/subjects/...`!).
* **`vercel.json`:** Pins `"fluid": true`, `"regions": ["fra1"]`, `"functions": { "api/**/*.ts": { "maxDuration": 120 } }`, plus `"engines": { "node": "22.x" }` in `package.json`.
* **`api/_cors.ts`:** Strict origin allowlist (`https://<user>.github.io` — origin only, no repo path — plus `*.ai.studio` and `http://localhost:*`), `OPTIONS` → `204` with `Access-Control-Max-Age: 86400`, plus optional lightweight `X-Cinderella-Token` gate.
* **Shared Handlers (`server/handlers/`):** Extract `/api/coach` and `/api/tts` business logic into framework-agnostic handlers imported identically by `server.ts` (Express on `.ai.studio`) and `api/coach.ts` + `api/tts.ts` (Vercel Node functions).

---

## 2. FREE GIANT AI COACH & 3-TIER FAILOVER ARCHITECTURE (`$0/month`, ZERO UI LAG)

### 2.1 Verified December 2026 Cardless Free Failover Chain (`server/handlers/aiRouter.ts`)
All model IDs MUST be configurable via server environment variables so provider catalog rotations take 10 seconds with zero code edits. **Never depend on retired/paid tiers** (GitHub Models retired Jul 2026; Cerebras requires card; Mistral Free API returns 402; HF Inference has `$0` free credits).

| Failover Tier | Provider & Default Models | Verified Free Allowance | Exact Protocol Guardrails |
| :--- | :--- | :--- | :--- |
| **Tier 1A (Fast Live Coach & Prefetch — ~85% of calls)** | **Google Gemini Free:** `gemini-3.5-flash-lite` | `~15 RPM / 500 RPD` (`~0.54s TTFT`) | Fast structured JSON (`responseMimeType: "application/json"`), `thinkingLevel: "LOW"`, `10s` timeout. |
| **Tier 1B (Deep Root-Cause & 90%+ Roadmap)** | **Google Gemini Free:** `gemini-3.8-flash` → `gemini-3.6-flash` | `~5 RPM / 20 RPD` each | **CRITICAL:** **OMIT `responseSchema`** on `gemini-3.8-flash` (avoids Nov 2026 13–59s constrained-decoding stall!) and **NEVER** send `thinkingLevel: "MINIMAL"` (HTTP 400). Use `thinkingLevel: "LOW" | "MEDIUM"` + prompt-JSON + brace extraction + `Zod` validation! |
| **Tier 2 (Ultra-Fast Backup — 200 combined RPD)** | **Groq Free:** `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` | `10 RPM / 100 RPD / 8,000 TPM` per model | Keep input `< 1,500` tokens, set `max_completion_tokens: 1800`, and `reasoning_effort: "low"` on `gpt-oss-120b` so hidden thinking never trips the `8K TPM` ceiling. `9s` timeout. |
| **Tier 3A (Giant Free Overflow)** | **OpenRouter `:free`:** `nvidia/nemotron-3.5-super-vl:free` → `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` → `openrouter/free` | `20 RPM / 50 RPD` shared | Explicitly append `:free`, pass `models` array for pool self-healing, `15s` timeout. |
| **Tier 3B (Privacy-Safe Overflow)** | **Cloudflare Workers AI (REST):** `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | `10,000 Neurons/day` (`~60 calls/day`) | Zero training on prompts; `14s` timeout. |
| **Tier 4 (Always-On Offline Safety Net)** | **Local Deterministic Adaptive Engine** (`Elo/IRT-lite + FSRS-lite + 10-Class Classifier`) | Unlimited, `0 ms`, 100% Offline | Guarantees Cinderella **NEVER** sees a crash, blank state, or blocking API error. |

* **Soft Circuit Breaker:** On `429`, `503`, or `402`, place that lane in cooldown (`retry-after` or `90s`) and advance immediately to the next lane.

### 2.2 Zero-Lag Real-Time Synchronized Adaptive Architecture (2 Decoupled Loops)
Never block a tap waiting for an LLM!
1. **Loop 1 — Synchronous Local Loop (`0 ms`, Main Thread + Worker):** Every tap grades immediately, plays crisp Web Audio SFX, updates local Elo/IRT-lite mastery, records rich micro-telemetry in IndexedDB (`unitId, lessonId, conceptId, itemType, isCorrect, distractorTag, hesitationMs, answerChanges, englishTermTaps, audioReplays`), and renders immediate feedback.
2. **Loop 2 — Asynchronous Background Giant AI Loop (`/api/coach`, Zero Perceived Wait):**
   * **Trigger 1 — Active Misconception Cluster (Background):** Fires silently when Cinderella logs `2` misses on the same concept, OR `1` miss with `hesitationMs > 20s`, OR `>= 2` English term glossary taps on a missed question.
   * **Trigger 2 — Speculative Prefetch (`Question N-1` of a set):** Fires silently while she is answering the penultimate question so newly generated remediation drills & Cairo analogies are already cached locally in `0 ms` when she taps `Next`.
   * **Trigger 3 — Explicit `AI Coach` Tap / Post-Exam Debrief:** Opens the permanently anchored **AI Coach** drawer, runs deep diagnosis (streaming/fast timeout with failover), speaks Nora's Cairo Arabic advice on tap, displays her live **Roadmap to 90%+ Excellence**, and offers 1-tap launch into newly generated targeted drills.
   * **Strict `Zod` Directive Contract (`CoachDirective`):** Every Giant AI response returns validated JSON (`diagnosis`, `headlineAr`, `adviceAr`, `egyptianAnalogyAr`, `roadmapAr`, `recommendedAction`, `generatedDrills[2..3]`) committed ONLY at safe boundaries via `SafeCommitGate` (never interrupting active typing or pointer gestures).
3. **Minor Privacy & Terms Compliance Lock (Mandatory):**
   * Strip all PII before every external API call: send ONLY `studentAlias: "Cinderella"`, grade level (`Prep1_Official_Language`), `subjectId`, `conceptId`s, and anonymized telemetry metrics — **never** full legal name, school name, city/address, phone number, or free-text personal notes.
   * Keep `.ai.studio` strictly as the **parent's development workbench**; pin the **GitHub Pages** URL to Cinderella's phone Home Screen as her production PWA.

---

## 3. ZERO-HANG MOBILE AUDIO STATE MACHINE (`AudioArbitrator`)

Guarantees `Listen` buttons can **never** freeze on `"Loading..."` across Android Chrome and iOS Safari PWAs:
1. **Single Persistent Gesture-Unlocked `<audio>` Element:** Construct one reused `HTMLAudioElement`. Unlock it synchronously on the first `pointerdown`/`keydown` using an **unmuted** silent WAV data URI (`audio.muted = false; audio.src = SILENT_WAV; audio.play()` — never use the broken `muted = true; play(); muted = false` WebKit trap).
2. **Strict Priority Chain:**
   * **Step 1 (Lessons):** Resolve pre-recorded `.m4a` via `assetUrl(...)` from `Cache Storage` → same-origin GitHub Pages fetch (`10s` `AbortController`, checking `res.ok`, non-HTML `Content-Type`, `blob.size > 4096`).
   * **Step 2 (Dynamic Coach / Guide / English Terms):** Check `Cache Storage` (`SHA-256` hash) → live `POST apiUrl('/api/tts')` (`20s` `AbortController`, verifying `res.ok` and `Content-Type: audio/*`).
   * **Step 3 (Zero-Hang Terminal States):** `6s` playback readiness watchdog (`canplay`/`playing` vs `error`/`stalled`). If iOS Safari throws `NotAllowedError`, transition cleanly to **`READY_TAP_TO_PLAY`** (`"▶ Tap to Play"`). If offline or unreachable, transition cleanly within `<= 1s` to the **Synchronized Cairo Arabic Rich Transcript Card** with a visible `Retry` pill — **never** leaving `isLoading: true`.
3. **Service Worker Audio Rule:** Never intercept cross-origin `/api/*` calls (`navigateFallbackDenylist: [/^\/api\//]`), cache static `.m4a` assets safely (`CacheFirst` with range-request support), and never serve HTML `index.html` fallbacks for `.m4a` URLs.

---

## 4. PEDAGOGY, VISUALS & 8-STAGE ERROR-BASED MASTERY ENGINE

### 4.1 Atomic Cards, Compound Deconstruction & Authentic Visuals
1. **Strict Atomicity (On-Screen) + Uncapped Deep Teacher Audio:** One new atomic fact/step per card (`newAtoms: 1`, crisp visual screen) paired with **uncapped, brisk (`1.15×` default) Cairo Egyptian Arabic teacher audio** (`45–150s` as needed) that thoroughly out-teaches the screen using everyday analogies, whiteboard color callouts, and exam-trap alerts.
2. **Verbatim MOE Textbook Fidelity:** Unit order, lesson order, and lesson titles match the official Egyptian Ministry of Education textbook verbatim (`curriculum.lock.json`).
3. **Mandatory Compound-Topic Deconstruction:** Multi-reason (`Give Reason / بما تفسر`), sequential math/lab steps, and causal chains MUST follow: **`Relational Overview Map → Atomic Parts (1..N) → Re-Synthesis → Blind Recall`**.
4. **Color-Coded Annotated Visual Whiteboards (`>= 75%` across ALL Subjects):** At least **`75%` of lesson cards** MUST feature a rich color-coded, arrow-annotated SVG Whiteboard (scientific diagrams, math breakdowns, Arabic I'rab syntax maps, beauty-expression charts, reading mind-maps, history timelines) with a non-overlapping **top-right `Zoom` pill**, and **both Practice and Official Exams MUST include visual/diagram-based items**.
5. **Active Micro-Checks:** Every card has an interactive 1-tap micro-check (`predict`, `pick_one`, `tap_hotspot`, `order`, `slider`) + `2` pre-authored offline alternate explanations (`Another Way`).

### 4.2 Adaptive Mastery Model & Complete 8-Stage Error-Based Loop
* **Foundation Map Diagnostic (`Start My Map`):** Calm 6-minute adaptive DAG scan finding Grade 5/6 prerequisite gaps before assuming Prep 1 readiness.
* **Elo/IRT-Lite ($\theta, \sigma$) + FSRS-Lite:** Tracks conceptual KCs and English term KCs (`term.*`) separately; `"I don't know / مش عارفة"` is always a dignified legal tap; slow careful thinking is never penalized; assisted/hinted attempts never get full independent mastery weight.
* **Two-Gate Mastery:** `PROCEED` (`>= 75%` + 2 independent passes) keeps her aligned with class pace; `EXCELLENCE_MASTERED` (`>= 90%` + Transfer + Delayed retention across `>= 2` distinct days). Prerequisite detours persist `{ lessonId, cardId }` (`returnTo`) so Nora always brings her back seamlessly.
* **8-Stage Error-Based FSM (Practice Mode):**
  `1. Question` → `2. Thinking` → `3. Error Diagnosis (10-class taxonomy)` → `4. Cognitive Intervention (never reveals final answer)` → `5. Self-Correction (earned)` → `6. Independent Practice (2/3 fresh variants)` → `7. Knowledge Transfer (format/context shift)` → `8. Delayed Mastery (FSRS +1d/+3d/+7d)`.
* **Fatigue Guard & Emotional Dignity:** Warm Amber (`#D9822B`) for retry states (NEVER aggressive `#FF0000` red, never harsh buzzers), soft Web Audio marimba feedback, gentle Compassion Break after 3 consecutive misses, and always ending sessions on a real win.

### 4.3 Hermetic Official Exam Simulation & Mobile-Native Inputs
* **Hermetic Isolation (`#/exam/:subjectId/:paperId`):** Zero hints, zero AI Coach interruptions, zero right/wrong SFX during the exam. Missed questions flow into the 8-Stage Practice Loop + Giant AI Debrief **after** submission.
* **Accurate Zero-Score Grading:** Submitting an unanswered exam MUST score **`0 / Total (0%)`** (never partial credit on blank inputs!).
* **Complete 15-Type Prep 1 Mobile Widgets + Hybrid Voice-to-Text (`🎤 Speak`) on Every Typed/Essay Input:** Tap-first mobile ergonomics (`MCQ`, `Complete` with English Term Keypad, `True/False + Tap-Wrong-Word Correction`, `Give Reason`, `What Happens If`, `Scientific Term`, `Compare` aspect-by-aspect, `Tap-to-Pair Match`, `Diagram Labeling`, `Multi-Step Math/Physics Ladder + Math Keypad`, `Short Essay`, `Grammar Rewrite`, `Paginated Reading`, `Listening/Dictation`, `Literature/Handwriting`) — all deterministic Tier-0 graded. **Every essay and keyboard-typed answer box MUST pair a `🎤 Speak` voice-dictation button alongside the existing manual keyboard** (powered online by shared Vercel `POST /api/stt` using Groq `whisper-large-v3-turbo` with curriculum term hints + offline browser `SpeechRecognition` fallback), inserting editable text so Cinderella can always inspect and refine spelling before submitting.

---

## 5. RESPONSIVE MOBILE PORTRAIT AUTO-FIT & EMOTIONAL UX

1. **True Mobile Portrait Auto-Fit + Native Pinch-to-Zoom (Fixing Past Over-Locking):**
   * Root container MUST strictly fit `100%` of portrait phone width (`360px`–`430px`, `box-sizing: border-box`, **zero horizontal overflow**, never rendering a `600px+` shrunk desktop box!).
   * **NEVER disable browser pinch-to-zoom** (`user-scalable=no` and `maximum-scale=1` are strictly forbidden; allow natural pinch-to-zoom and smooth vertical fit if a card expands on compact viewports, while keeping default cards concise enough to fit cleanly in one viewport).
   * **Single-Tap Navigation Reliability:** `Next Card`, `Previous`, `Another Way`, and `Listen` MUST trigger reliably on the **very first tap** (zero double-tap confirmation/nudge locks that make buttons feel broken).
2. **Soft-Luxe Dusk Lantern Theme:** Warm alabaster (`#FAF7F5`) / Calm Night (`#151226`), Indigo Violet (`#6C5CE7`), Empowering Rose (`#D95B72`), Botanical Emerald (`#248F68`), Warm Amber Retry (`#D9822B`), `>= 4.5:1` contrast, `>= 48px` touch targets in the bottom thumb zone.
3. **Two Permanently Pinned Top-Bar AI Assistants on Every Study Screen (LOCK D):**
   * **`Ask Nora`** — Context-aware re-explainer (for anything unclear in Nora's audio/whiteboard) + instant UI button guide, with text + `🎤 Speak` input and playable Cairo voice replies (UI-only during Official Exams).
   * **`My Plan`** — Auto-refreshed on every app open, combining weak points + unstudied lessons into 3 prioritized 1-tap `Start` missions toward `90%+` Excellence.
4. **Deterministic Self-Healing Watchdog (`<= 300 lines`, Zero LLM Dependency):**
   * Framework-free outer `index.html` Panic Recovery button, granular per-zone Error Boundaries, CRC32 IndexedDB snapshot ring, worker heartbeat recovery, and zero-hang audio/network timeouts.

---

## 6. THE 25 NON-NEGOTIABLE CONSTITUTIONAL LAWS (SUMMARY CHECKLIST)

1. **LAW 01 — Strict Atomicity:** 1 atomic fact/step per card (`<= 30` AR words on screen).
2. **LAW 02 — Compound Deconstruction:** `Overview Map → Parts 1..N → Re-Synthesis → Blind Recall`.
3. **LAW 03 — Verbatim MOE Fidelity:** Exact official unit/lesson order & titles.
4. **LAW 04 — Permanent Cairo Dialect & Subject-Track Split:** Warm Feminine Cairo Arabic (Nora) teaching across all 7 subjects (zero MSA drift); English-taught subjects keep 100% English exams + `<bdi dir="ltr">` terms; Arabic-taught subjects (`arabic-prep1`, `social-prep1`, `islamic-prep1`) keep 100% authentic MOE Arabic exams, texts, grammar terms, and Arabic `🎤 Speak`.
5. **LAW 05 — Color-Coded Annotated Visual Whiteboards (`>= 75%`):** Zoomable semantic color-coded SVG whiteboards + non-overlapping top-right `Zoom` pill + visual items in Practice & Exams.
6. **LAW 06 — Uncapped Brisk Cairo Voice Lock (`gemini-4-live` + `.m4a` + `1.15×`):** No artificial lesson audio length caps; `1.0× | 1.15× | 1.25× | 1.5×` speed pill (default `1.15×`); pre-recorded `32 kbps` `.m4a` lessons (never deleted on updates!) + `gemini-4-live` (`ar-eg-training-5`, 220-char chunked) for dynamic Arabic + `msedge-tts` (`en-US-JennyNeural`) for English terms.
7. **LAW 07 — Zero-Hang Mobile Audio:** Unmuted first-gesture WAV unlock, MIME validation, `AbortController` watchdogs, `READY_TAP_TO_PLAY` on `NotAllowedError`, instant transcript fallback.
8. **LAW 08 — Complete 8-Stage Error Loop:** Diagnosis → Intervention (no answer leak) → Earned Self-Correction → Practice → Transfer → Delayed Mastery.
9. **LAW 09 — 10-Class Diagnosis + Separate Term KC:** Track English terms separately from scientific concepts.
10. **LAW 10 — Two-Gate Mastery & Sacred `returnTo`:** Separate `PROCEED` (`75%`) from `EXCELLENCE` (`90%+` + Transfer + Delayed).
11. **LAW 11 — Clean Evidence & Zero Speed Penalty:** `"I don't know"` is dignified; slow thinking is never penalized.
12. **LAW 12 — Hermetic Exam Isolation:** 100% authentic English exams, zero hints/SFX, `0 / Total` on blank submit, post-exam 8-stage debrief.
13. **LAW 13 — 15 Mobile-Native Exam Inputs + Voice Dictation (`🎤 Speak`):** Tap-first, 100% English keyboards for English exams, zero drag-only traps, and every essay/typed answer field offers `🎤 Speak` (Groq Whisper `/api/stt` + offline fallback) alongside manual typing so answers stay editable.
14. **LAW 14 — Deterministic Grading + Code-Computed Math Keys:** Official grades owned by deterministic rubrics/AST; Math keys computed by code.
15. **LAW 15 — Portrait Auto-Fit + Native Pinch-to-Zoom:** True `360–430px` mobile width, zero horizontal clipping, pinch-to-zoom enabled.
16. **LAW 16 — First-Tap Reliability & Thumb Ergonomics:** Every CTA responds on the first tap (`>= 48px` targets, `<= 50ms` visual/SFX feedback).
17. **LAW 17 — Emotional Dignity & Soft SFX:** Warm Amber retry, zero red `#FF0000`, zero buzzers, Fatigue Guard breaks, end on a win.
18. **LAW 18 — Two Permanently Pinned Top-Bar AI Assistants (`Ask Nora` + `My Plan`):** Both permanently pinned in the sticky Top Bar across every screen — `Ask Nora` (re-explain audio/whiteboard + explain any UI button, with `🎤 Speak`, UI-only in Official Exams) and `My Plan` (auto-refreshed on every app open combining weak spots + unstudied lessons into 3 1-tap `Start` missions).
19. **LAW 19 — Single-Codebase Dual Deployment:** `VITE_API_BASE_URL` + `import.meta.env.BASE_URL` so `.ai.studio` and `GitHub Pages + Vercel fra1` work identically from one repo.
20. **LAW 20 — Shared Vercel Hobby `fra1` Bridge & Zero Client Secrets:** One `$0/mo` Node 22 Fluid Compute bridge serves all 7 subjects; zero API keys in repo or Vite bundle.
21. **LAW 21 — 3-Tier Cardless Giant AI Failover:** `Gemini 3.5 Flash-Lite / 3.8 Flash (no responseSchema)` → `Groq (gpt-oss-120b + qwen3.8-27b)` → `OpenRouter :free` → `CF Workers AI` → `Local Engine`.
22. **LAW 22 — Zero-Lag Background Sync Adaptation:** `0 ms` local tap loop + background micro-batched Giant AI (`Question N-1` prefetch + misconception cluster) committed at safe boundaries via `SafeCommitGate`.
23. **LAW 23 — 100% Offline Core Completeness:** Cached `.m4a` lessons, practice, exams, and local adaptive engine work seamlessly in Airplane Mode.
24. **LAW 24 — Deterministic Self-Healing & Crash-Safe IndexedDB:** Append-only log, CRC32 snapshots, Error Boundaries, Panic button, JSON Export/Import backup.
25. **LAW 25 — Minor Privacy & Asset Hygiene:** Pseudonymous (`Cinderella` only, zero PII to APIs), strict CORS + `X-Cinderella-Token`, zero raw `.pdf` files in `public/`, strict contrast `>= 4.5:1`.
