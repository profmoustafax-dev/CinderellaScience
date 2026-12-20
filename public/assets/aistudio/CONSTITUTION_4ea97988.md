# MASTER ENGINEERING & PEDAGOGICAL CONSTITUTION (v1.1 — PERFORMANCE-LOCKED)
## Project Cinderella — Subject-Agnostic, Offline-First Mobile Adaptive Learning Engine

> **Document Purpose:** This is the single authoritative, enforceable, zero-ambiguity engineering and pedagogical constitution for **Project Cinderella** — a reusable, mobile-first Progressive Web Application (PWA) authored via **Google AI Studio** and deployed statically on **GitHub Pages**.  
> **Target Learner:** **Cinderella**, a 13-year-old Egyptian girl in **Prep 1 (Grade 7) – Official Language Schools (*رسمية لغات*)**, transitioning from foundational academic gaps to independent **Excellence**.  
> **Usage Protocol:** Commit this file as `CONSTITUTION.md` at the root of the repository and supply it as immutable system context whenever building the Core Engine or onboarding a new Subject Pack. All architectural ambiguities have been resolved and locked to maximum-performance defaults below.

---

## LOCKED PERFORMANCE BASELINE (ZERO-AMBIGUITY DEFAULTS)

| Decision Dimension | Locked Default (Max Performance) | Why This Default Wins |
| :--- | :--- | :--- |
| **Reference Target Device** | Mid-range Android (`2–4 GB RAM`, `360×640` to `412×915` viewport, flaky Egyptian 3G/4G) + 100% iOS Safari compatibility | Optimizing for a constrained Android guarantees instant `60fps` performance on every flagship Android & iOS phone. |
| **Deployment Topology** | **1 Dedicated GitHub Pages Repo per Subject** (cloning the identical immutable `src/engine/` Core Engine) | Mirrors `profmoustafaiesa-ui.github.io/<app-name>/`, stays `<= 30 MB` per repo (far below GitHub's 1 GB soft limit), zero external CDN/CORS overhead, cleanest Google AI Studio workflow. |
| **Runtime AI Mode (v1.0)** | **100% Pure Offline Core (Tier 0 + Tier 1 only)** · `ENABLE_TIER2_PROXY = false` | Zero network latency, zero API key exposure, zero server ops, zero cost, 100% deterministic reliability. (Tier-2 Cloudflare Worker proxy remains cleanly architected behind a `v1.1` feature flag.) |
| **Audio Codec & Bitrate** | **Single-Format `HE-AAC v1 (.m4a)` @ `24 kbps` mono, 24 kHz**, `-16 LUFS`, `-movflags +faststart` (`3.0 KB/sec`) | Hardware-decoded natively on **100% of Android & iOS** with zero WASM, zero dual-codec duplication, and warm speech clarity (`~180 KB/min`, `<= 1.0 MB/lesson`). |
| **Default Neural Voice** | **Azure Neural `ar-EG-SalmaNeural`** (SSML `<prosody rate="-6%">` + `<lang xml:lang="en-US">` for English terms) | Consistent affectionate Cairo Egyptian female cadence, deterministic SSML control for exact English term pronunciation, zero runtime TTS dependency. |
| **Core Stack** | **React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Zustand + Hash Routing (`#/...`)** | Highest code-gen accuracy in Google AI Studio, zero Node.js server dependency, zero GitHub Pages 404s, aggressive code-splitting (`<= 140 KB` initial gzipped JS). |
| **Math Rendering** | **Lazy-Loaded Subsetted KaTeX** (loaded strictly when `subjectProfile.needsMath === true`) | `0 KB` overhead on Arabic/Social/English packs; pixel-identical rendering across all Android WebViews & Safari on Math/Science packs. |

---

## THE GOVERNING AXIOM

> **The application must function as a complete, fast, emotionally safe, mastery-producing learning system with the internet completely disconnected. Online LLMs and cloud services are build-time content factories and optional runtime accelerators—never runtime dependencies for teaching, adaptation, voice coaching, exam grading, progress persistence, or self-healing.**

The product strictly consists of **two decoupled artifacts that never mix**:
1. **Core Engine (`src/engine/`):** Subject-agnostic runtime code (UI shell, BiDi renderer, parametric visual primitives, Elo/FSRS adaptive engine, 8-stage loop, 15 exam input widgets, audio/SFX engine, Service Worker, deterministic watchdog). Contains **zero** subject-specific facts or lesson strings.
2. **Subject Content Packs (`public/subjects/{subjectId}/{version}/`):** Declarative, schema-validated, hash-locked data bundles (verbatim MOE textbook manifest, atomic cards, prerequisite DAG, tagged question bank, exam blueprints, sanitized SVGs, pre-generated Egyptian Arabic audio). Onboarding a new subject is **100% data-only**.

---

## 1. EXECUTIVE ARCHITECTURE & HARD-CONSTRAINT SOLUTIONS

### 1.1 End-to-End System Topology

```text
================================================================================
[BUILD TIME — Google AI Studio + Local/CI Content Pipeline (Online, Author Machine)]
================================================================================
  Official MOE Textbook + Model Exam Papers (Subject X, Verified Edition)
        │
        ▼ (CONSTITUTION.md as System Context + Human Review + Zod/AJV Gates)
  [Authoring & Verification Pipeline]
    ├── curriculum.lock.json   (Verbatim MOE units, lessons, pages, SHA-256)
    ├── Atomic Card Decks      (<= 30 AR words, RichSpan AST, 2 alt explanations)
    ├── Parametric Math Gen    (Code-computed answer keys — NEVER LLM-computed)
    ├── Diagnostic Item Bank   (Misconception-tagged distractors + rubrics)
    └── Neural TTS Compiler    (speech_ar -> Azure ar-EG-SalmaNeural -> -16 LUFS
                                -> Single-Format HE-AAC v1 .m4a @ 24 kbps mono)
        │
        ▼ (CI Gates: Schema · BiDi · Atomicity · Contrast · 4-Viewport Zero-Scroll)
  [Static Build Output (Vite)] ──► GitHub Pages (https://<user>.github.io/<repo>/)
                                   * Pure Static SPA (NO Node.js server runtime!)
                                   * Repo-subpath base: '/<repo>/' & SW scope

================================================================================
[RUNTIME — Cinderella's Mobile Browser / Installed PWA (100% Offline-Capable)]
================================================================================
  ┌──────────────────────────────────────────────────────────────────────────┐
  │ index.html (Framework-Free Outer Safety Shell)                           │
  │  • Inline boot.js (<= 2 KB): Safe-Mode crash counter + Panic "رجّعيني"   │
  └───────────────────────────────────┬──────────────────────────────────────┘
                                      ▼
  ┌──────────────────────────────────────────────────────────────────────────┐
  │ MAIN UI THREAD (Render + Touch Input Only · 100dvh · Zero Tasks > 50ms)  │
  │  ┌──────────────┐ ┌──────────────────┐ ┌──────────────┐ ┌──────────────┐ │
  │  │ Atomic Stage │ │ Isolated Exam    │ │ Persistent   │ │ AudioHost +  │ │
  │  │ (BiDi + SVG) │ │ (15 Mobile UIs)  │ │ "؟" UI Guide │ │ WebAudio SFX │ │
  │  └──────┬───────┘ └────────┬─────────┘ └──────┬───────┘ └──────┬───────┘ │
  │         └──────────────────┴─────────┬────────┴────────────────┘         │
  │             Sync Item Feedback (0ms) │  DirectiveApplier / SafeCommitGate│
  └──────────────────────────┬───────────┴──────────────────┬────────────────┘
            Telemetry (<=4KB)│ (Typed 3-Lane Command Bus)   │ Directives
                             ▼                              ▲
  ┌──────────────────────────────────┐   ┌───────────────────────────────────┐
  │ STORE WORKER (Single IDB Writer) │   │ BRAIN WORKER (Disposable Compute) │
  │ • Event-Sourced Append-Only Log  │◄─►│ • Elo/IRT-lite (theta, sigma)     │
  │ • Ring of 5 CRC32 Snapshots      │   │ • FSRS-lite Retention Scheduler   │
  │ • navigator.locks + WAL Journal  │   │ • 10-Class Error Classifier       │
  │ • Main-Thread Silence Observer   │   │ • 8-Stage FSM + Sprint Composer   │
  └────────────────┬─────────────────┘   │ • Inline engine/core.ts Fallback  │
                   │                     └───────────────────────────────────┘
                   ▼
  ┌──────────────────────────────────────────────────────────────────────────┐
  │ SERVICE WORKER (Scoped to /<repo>/) + CACHE STORAGE                      │
  │  • Precache: App Shell + Fonts + Pinned Coach Audio Sprites              │
  │  • Runtime: Atomic Staged Packs (N & N-1) + Predictive Lesson Audio LRU  │
  └───────────────────────────────────┬──────────────────────────────────────┘
                                      │ (Optional Online + Idle Only)
                                      ▼
  ┌──────────────────────────────────────────────────────────────────────────┐
  │ [OPTIONAL] ZERO-COST CLOUDFLARE WORKER EDGE PROXY ──► Gemini API         │
  │  • Accepts ONLY { templateId, params, deviceToken } (HMAC + Rate Limit)  │
  │  • Zero API keys in client/repo · 2.5s timeout · Never blocks/grades     │
  └──────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Definitive Technology Stack (Google AI Studio + GitHub Pages Optimized)

| Layer | Mandated Choice | Rationale & Google AI Studio Alignment |
| :--- | :--- | :--- |
| **UI Runtime** | **React 19 + TypeScript + Vite 6** (with manual route/vendor chunk splitting) | Highest generation fidelity and lowest refactoring bug rate in Google AI Studio; code-splitting keeps initial critical shell `<= 140 KB` gzipped with zero compatibility-layer edge cases. |
| **Deployment Mode** | **Pure Static SPA** (`base: '/<repo>/'`, Hash Router `#/...`) | Explicitly forbids Google AI Studio from emitting a Node.js backend. Hash routes eliminate GitHub Pages refresh 404s. |
| **Styling** | **Tailwind CSS v4 (build-time only) + CSS Custom Properties + Logical Properties** (`ms-*`, `pe-*`, `inset-inline-*`) | Zero runtime CSS-in-JS cost; automatic RTL/LTR mirroring; no external CDNs. |
| **State & Persistence** | **Zustand** (UI view state) + **Event-Sourced IndexedDB** owned exclusively by `StoreWorker` (wrapped with `idb` + `navigator.locks`) | `localStorage` is reserved solely for 2 tiny sync boot keys (`lastGoodHash`, `bootCrashRing`). IndexedDB is the durable source of truth. |
| **Concurrency** | **2 Module Web Workers** (`StoreWorker` + `BrainWorker`) using `postMessage` only | Zero main-thread blocking; **no `SharedArrayBuffer` / COOP-COEP hacks** (unsupported natively on GitHub Pages). Workers fetch large pack JSON directly from Cache Storage. |
| **PWA & Caching** | **`vite-plugin-pwa` (`injectManifest`)** or lean audited Workbox SW scoped to `/<repo>/` | Atomic precaching, versioned cache cleanup, clean session-boundary updates. |
| **Math & Science** | **Lazy-Loaded Subsetted KaTeX** (loaded only for Math/Science packs) + **Parameterized Visual Primitives & Sanitized Inline SVGs (`<= 8 KB`)** | Pixel-identical math across budget Egyptian Android WebViews (avoids inconsistent MathML Core support on older Samsung/Android devices); zero Lottie/PNG bloat. |
| **Typography** | Self-hosted subset WOFF2: **`IBM Plex Sans Arabic`** + metric-matched **`Plus Jakarta Sans`** (`size-adjust` / `ascent-override`) `<= 75 KB` total | Eliminates cramped system Arabic fonts and guarantees exact pixel baseline alignment between Arabic prose and embedded English terms. |
| **Audio & SFX** | **Web Audio API Synthesizer (`0 KB` assets)** for SFX + **Pre-generated `HE-AAC v1 (.m4a)` @ `24 kbps` mono** for voice | Universal 100% hardware-accelerated Android + iOS playback at `3.0 KB/sec` without duplicate codec trees or WASM decoders. |
| **Schema Validation** | **Zod** (or AJV) at both CI build time and pack-install time | Guarantees malformed subject JSON never reaches Cinderella's device. |
| **Security** | Strict `Content-Security-Policy` meta tag; **zero third-party scripts or analytics** | Protects a 13-year-old minor's privacy and eliminates XSS/tracking overhead. |

### 1.3 Solutions to the 4 Hard Real-World Constraints

#### Constraint 1: Static GitHub Pages + Client-Side AI vs. 100% Offline Operation
* **Three-Tier Intelligence Model:**
  * **Tier 0 (Deterministic Runtime — Always On, `< 10ms`, 100% Offline):** `BrainWorker` executes Elo/IRT-lite updates, FSRS-lite scheduling, 10-class Error Classification, 8-Stage FSM transitions, and deterministic Arabic/English rubric grading locally.
  * **Tier 1 (Build-Time Frozen LLM Intelligence — 100% Offline):** During authoring in Google AI Studio, the LLM generates structured misconception tags per distractor, 3-level hint ladders, 2 alternate explanations (`alt: [id1, id2]`) per card, and non-math question variants—all validated and frozen into static JSON before deployment. **Math & Physics answer keys are computed strictly by parametric TypeScript code, never by an LLM.**
  * **Tier 2 (Optional Online Enrichment — Secure Edge Proxy):** If online and idle, an optional free-tier **Cloudflare Worker** holds the Gemini API key server-side and accepts **only** `{ templateId, params, deviceToken }` (HMAC-signed, daily per-device quota, strict JSON schema output, `2.5s` timeout). Raw client prompts are rejected. Tier 2 is used strictly for optional second-opinion essay feedback or exhausting pre-authored restatements—**never for final official scores, never awaited by the UI, and never visible as an error when offline.**
* **Repo Size Scaling Rule (Locked):** Deploy **1 dedicated GitHub Pages repository per subject** (e.g., `cinderella-science-p1`, `cinderella-math-p1`) cloning the identical immutable `src/engine/` Core Engine. Each subject repo stays strictly under `<= 30 MB` total (even with full term audio), eliminating GitHub Pages' 1 GB ceiling, external CDN/CORS setup, and cross-subject cache bloat.

#### Constraint 2: Affectionate Female Egyptian Arabic Voice vs. Bandwidth & Offline Support
* **Browser `speechSynthesis` Rejected as Primary:** Mobile Web Speech API lacks reliable affectionate Egyptian female voices (often male/MSA, missing on Edge Android, randomly dropped on iOS, 14s truncation bug, mangles English terms). Disabled by default; permitted only as a parent-toggled last resort if a verified `ar-EG` voice is detected. On-device neural TTS models (`30–327 MB`) are rejected for mobile phones (authoring machine only).
* **Locked Authoring Pipeline:**
  1. Synthesize all Egyptian Arabic narration at build time using **Microsoft Azure Neural `ar-EG-SalmaNeural`** with SSML `<prosody rate="-6%">` and `<lang xml:lang="en-US">` around embedded English exam terms (replaceable cleanly via config if a parent later records custom human clips for the ~70 core coach phrases).
  2. Normalize loudness (`-16 LUFS`, true peak `-1.5 dBTP`), trim silence, and encode single-format **`HE-AAC v1 (.m4a) @ 24 kbps mono, 24 kHz`** (`3.0 KB/sec` = `180 KB/min`) with `-movflags +faststart`. Hardware-decoded natively on **100% of Android and iOS browsers** with zero dual-codec repo duplication.
* **Audio Budget & Just-In-Time Caching:**
  * Core Coach Phrase Bank (~65–70 clips as **Audio Sprites / Keyed Clips**, `2–4s` each): **`<= 420 KB`** (pinned permanently on install).
  * Subject English Term Pronunciation Clips (`~1s` × 150–200 terms): **`<= 550 KB`** (pinned with subject text pack).
  * Deep Explanation Audio (`25–40s` per card, ~10 cards/lesson): **`~0.8–1.1 MB / lesson`** (cached lazily on lesson open + **predictive background prefetch of next lesson at Card 3**; LRU eviction caps total cached audio at `60 MB`, evicting Mastered units first).
  * **3-Step Fallback Chain (Zero Blocking):** `1) Cached .m4a (Blob URL)` → `2) Online fetch (2s timeout) & cache` → `3) Synchronized Rich Transcript Card` (already bundled in JSON, guaranteed offline).

#### Constraint 3: Honest "Built-In Self-Healing" Architecture (Zero LLM in Runtime Loop)
* **99% Deterministic Runtime Protection (`<= 300 lines`, `< 1ms`, 100% Offline):** Framework-free Panic Button in `index.html` + `boot.js` Safe Mode + Granular Error Boundaries + Event-Sourced CRC32 Snapshots + Dual-Worker Heartbeats + Visibility-Aware Freeze Detection + Dead-End Screen Recovery + Runtime Fit-Guard.
* **1% Async Developer Diagnostics (Never on Cinderella's Path):** Watchdog stores a local ring buffer of the last 30 PII-free crash breadcrumbs (`< 2 KB` each) in IndexedDB. A parent can export them (or opt-in sync when idle) to paste into Google AI Studio for fixing bugs in the next release. **An LLM never repairs or mutates the running app.**

#### Constraint 4: Arabic RTL + Embedded English LTR BiDi Isolation
* Root document is always `<html lang="ar" dir="rtl">`.
* Raw mixed Arabic/English strings are **forbidden** in content JSON. Every text block is a typed **RichSpan AST** compiled into isolated `<bdi dir="ltr" lang="en" translate="no">` elements with `unicode-bidi: isolate; display: inline-block;`.
* Numbers + units (`5 cm`), negative signs (`-5`), chemical formulas (`H₂O`, `CO₂ → H₂CO₃` using `U+2192`), and KaTeX expressions always render inside isolated `dir="ltr"` containers. Trailing Arabic punctuation stays strictly outside `<bdi>`.
* **CI BiDi Lint:** Any bare Latin token inside an Arabic text span fails the build.

---

## 2. PEDAGOGICAL & CONTENT SCHEMA BLUEPRINT

### 2.1 Linguistic Persona & Bilingual Terminology Contract
1. **Voice & Register (*أخت كبيرة شاطرة* — "Noor / نورا"):** Warm, confident, respectful, natural **Cairo Egyptian Arabic (*العامية المصرية*)** addressed explicitly in **feminine singular** (authored directly—never runtime-conjugated).
   * *DO:* `"بصي يا سندريلا، الـ {{en|Density}} ببساطة معناها الحاجة دي تقيلة ولا خفيفة مقارنة بحجمها."`
   * *DON'T:* Stiff Modern Standard Arabic (*فصحى ثقيلة*), patronizing baby-talk (*"شطورة يا أمورة"*), sarcasm, or the word *"غلط"* (use *"قربتي"* / *"النقطة دي لسه مش ثابتة"*).
2. **100% Verbatim Exam-Term Integrity (English-Taught Subjects):**
   * Every technical, scientific, mathematical, or command word (`Give Reason`, `Compare`, `Evaporation`, `Numerator`) MUST remain in its **exact official textbook English spelling** inside a tappable `<bdi dir="ltr">` pill.
   * **Visual Anchor Law:** Do **not** place a parenthetical Arabic translation right beside the English term on every card (which trains the eye to read only Arabic and ignore the English word). Weave the explanation naturally in Egyptian Arabic around the English term, and provide the Arabic gloss on tap (plus crisp `1s` English pronunciation audio). Every term check quizzes the **exact English form**.
3. **Arabic-Taught Subjects (Arabic, Social Studies, Religion):**
   * Explanations remain warm conversational Egyptian Arabic; official textbook terminology and exam phrasing are preserved verbatim in highlighted `{{term}}` spans.
4. **Strict On-Screen Micro-Text vs. Deep Audio Separation:**
   * **On-Screen Card Text:** Title `<= 6 words`; Body **`<= 30 Arabic words`** (`<= 12 words/sentence`), strictly **ONE atomic concept/step**.
   * **Deep Audio Script (`speech_ar`):** **`75–140 words` (`25–45 seconds`)**. Must *out-teach* the screen—adding an everyday Egyptian analogy, the "why," pronunciation emphasis, and a common exam-trap alert. **Never** merely read the on-screen text aloud.

### 2.2 Strict Atomic Card & Visual Primitive Contract
Every explanation card fits `100dvh` and enforces **4 mandatory elements**:
1. **Purposeful Visual Anchor (`<= 8 KB`):** Must explain the conceptual relationship—**never decorative clip-art**. To prevent malformed AI-generated SVGs, prefer the Core Engine's **Parameterized Visual Primitives** (`HubMap`, `StepPipeline`, `CausalChain`, `NumberLine`, `CoordinateGrid`, `FractionBar`, `ComparisonMini`, `LabeledDiagram`) fed purely by JSON data, falling back to sanitized inline SVG (`<= 8 KB`) only when custom art is required.
2. **One Atomic Concept (`newAtoms: 1`):** Enforced as a literal TypeScript type and CI lint.
3. **Mandatory Interactive Micro-Check:** Retrieval-first engagement (`predict-before-reveal`, `pick-one`, `tap-hotspot`, `order-steps`, `slider-target`, or `confidence-check`). **Zero passive slides** (two consecutive bare "Continue" cards fail CI).
4. **Deep Audio Trigger + 2 Pre-Authored Alternates (`alt: [id1, id2]`):** Guarantees *"اشرحيها بطريقة تانية"* works 100% offline.

### 2.3 Mandatory Compound-Topic Deconstruction Templates
Compound textbook topics are **forbidden** from appearing as dense single cards and MUST follow one of three validated topologies:

| Topology | Examples | 1. Relational Overview (`OVERVIEW`) | 2. Atomic Parts (`1..N`) | 3. Re-Synthesis (`SYNTHESIS`) | 4. Blind Recall |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`AGGREGATED_HUB`** | "Give Reason / بما تفسر" (5 causes), Properties of Metals | Hub-and-spoke `HubMap` showing the effect at center & `N` faint radiating nodes explaining *how* the causes combine. | One cause per card (`Cause k of N`) with node `k` illuminated + 1-tap micro-check. | Assemble the `N` cause chips into the full model relationship. | Map hidden: recall/select the `N` true causes from `2N` distractors + exam frame. |
| **`SEQUENTIAL_PIPELINE`** | Multi-step Algebra, Geometry Proof, Lab Procedure | Horizontal `StepPipeline` (`Given → Rule → Substitute → Solve → Unit`) showing dependency order before touching Step 1. | Faded Worked Examples: Ex 1 full → Ex 2 hides last step → Ex 3 hides last 2 steps. Each card states *why*, not just *how*. | Replay full animated solution, then rebuild the step sequence in order. | Solve an isomorphic problem independently without faded cues. |
| **`CAUSAL_CHAIN`** | Science Cause-Effect Sequences, Historical Chains | `CausalChain` (`A → B → C`) showing the full linked mechanism. | One link per card (`A causes B because...`) + prediction micro-check. | *"What happens if link `k` breaks?"* prediction check. | Reconstruct full chain from trigger to outcome with map hidden. |

*Compound Mastery Rule:* Passing individual parts alone never grants mastery; Cinderella must pass `allParts` AND `synthesis` AND `recallWithoutMap`.

### 2.4 Exact MOE Textbook Fidelity & Subject Pack Schema

```typescript
export type RichSpan =
  | { t: 'ar'; v: string }                                         // Feminine Cairo Egyptian Arabic
  | { t: 'en'; v: string; arGloss: string; termKcId: string }      // Exact verbatim English exam term
  | { t: 'term'; v: string; arGloss: string }                      // Exact verbatim Arabic textbook term
  | { t: 'math'; latex: string; spokenAr: string }                 // Isolated LTR KaTeX
  | { t: 'chem'; formula: string; spokenAr: string }               // Isolated LTR chemical notation
  | { t: 'num'; v: string; unit?: string };                        // Isolated LTR number+nbsp+unit

export interface SubjectPackManifest {
  schemaVersion: '1.0.0';
  engineRange: '>=1.0.0 <2.0.0';
  packId: string;                     // e.g., "science-prep1-lang-t1"
  packVersion: number;
  sha256: string;                     // Verified atomically before staging swap
  subjectId: string;
  grade: 'prep1';
  schoolTrack: 'official-language';   // رسمية لغات
  term: 1 | 2;
  instructionLanguage: 'ar-EG';
  examLanguage: 'en' | 'ar';
  numerals: 'latn' | 'arab';
  textbookAuthority: {
    officialTitleVerbatim: string;    // Copied verbatim from MOE book cover
    editionYear: string;              // e.g., "2026-2027"
    sourceFiles: string[];
    tocHash: string;                  // Verified against human-signed curriculum.lock.json
    verificationStatus: 'verified' | 'pending';
  };
  units: Array<{
    unitId: string;
    officialOrder: number;            // Never sorted alphabetically
    officialTitleVerbatim: string;
    dataFile: string;
    lessons: Array<{
      lessonId: string;
      officialOrder: number;
      officialTitleVerbatim: string;
      textbookPages: [number, number];
      kcIds: string[];
      audioFiles: string[];
    }>;
  }>;
  kcGraph: Record<string, {
    kind: 'concept' | 'procedure' | 'term';  // Separate Concept KC vs. English Term KC!
    prereqs: string[];                       // Includes Grade 5/6 foundation skills
    confusableWith: string[];
    examWeight: number;
  }>;
}

export interface AtomicCard {
  cardId: string;
  lessonId: string;
  kcId: string;
  newAtoms: 1;                               // Literal type enforced by TS + CI
  kind: 'hook' | 'overview' | 'concept' | 'worked_step' | 'faded_step' | 'synthesis' | 'recap';
  sourcePage: number;
  estLines: number;                          // CI zero-scroll lint
  compound?: {
    groupId: string;
    topology: 'AGGREGATED_HUB' | 'SEQUENTIAL_PIPELINE' | 'CAUSAL_CHAIN';
    role: 'OVERVIEW' | 'PART' | 'SYNTHESIS' | 'BLIND_RECALL';
    index?: number;
    total: number;
  };
  title: RichSpan[];                         // <= 6 words
  body: RichSpan[];                          // <= 30 AR words
  visual: {
    primitive?: 'HubMap' | 'StepPipeline' | 'CausalChain' | 'NumberLine' | 'CoordinateGrid' | 'ComparisonMini' | 'LabeledDiagram';
    params?: Record<string, unknown>;
    svgAsset?: string;                       // Sanitized, <= 8 KB
    altAr: string;
  };
  microCheck: {
    kind: 'predict' | 'pick_one' | 'tap_hotspot' | 'order' | 'slider' | 'confidence_wrap';
    prompt: RichSpan[];
    choices?: Array<{ id: string; label: RichSpan[]; isCorrect?: boolean; errorTag?: string }>;
  };
  deepAudio: {
    src: string;                             // HE-AAC v1 .m4a @ 24 kbps
    durationSec: number;                     // 20..50s
    speechAr: string;                        // Separate TTS script (hard ج, spelled numbers, <lang> tags)
    transcript: RichSpan[];                  // Richer than screen text (>= 2.2x microText length)
  };
  altCardIds: [string, string];              // 2 pre-authored offline alternate explanations
}
```

---

## 3. ADAPTIVE PRACTICE & 8-STAGE ERROR-BASED LEARNING ENGINE

### 3.1 Evidence-Based Pedagogy for Cinderella (13yo, Weak $\rightarrow$ Excellence)
1. **Foundation Map Diagnostic (*خريطتك*):** Before assuming Prep 1 readiness in any subject, run a calm 6-minute adaptive DAG descent (8–12 items). Start at grade-level hub skills; drop one prerequisite level after 2 misses; stop after 2 consecutive passes. Framed as *"خريطتك الذكية"* (never a remedial placement test).
2. **Faded Worked Examples (Sweller):** Novices (`P(know) < 0.70`) receive full worked examples → partial completion → independent solving. Scaffolds fade automatically as competence rises (respecting the Expertise-Reversal Effect).
3. **Separate Concept vs. English Term Tracking:** `sci.velocity` and `term.velocity` are **independent KCs**. If she understands velocity in Arabic but confuses the English word, the engine drills only `term.velocity` without re-lecturing the physics.
4. **Calibrated Challenge (~80–85% Success) + Dignity:** `"مش عارفة"` (I don't know) is always an honorable, legal tap (recorded as clean diagnostic signal, never penalized as a wild guess). **Never punish slow careful thinking**—latency is never scored as ability; it is used solely to detect impulsive guessing (`< 1500ms`) and monitor fatigue.
5. **Hypercorrection & Self-Explanation:** On ~1 in 4 items, show an optional 1-tap `"متأكدة؟"` (Sure / Guessing) chip. High-confidence errors trigger top-priority cognitive intervention. Worked examples include 1-tap `"ليه الخطوة دي؟"` self-explanation chips.
6. **12-Minute Sprint Composer + Fatigue Guard (Compassion Break) + Peak-End Rule:**
   * **Sprint Structure:** `2 min` easy due warm-up → `6 min` active remediation OR new lesson (never both) → `3 min` late-interleaved mixed check (only `Familiar+` skills) → `1 min` guaranteed winnable item + tomorrow's 1-line plan.
   * **Fatigue Guard:** 3 consecutive misses or latency `> 1.6×` her baseline triggers a gentle Compassion Break (*"خدي نفس… كفاية كده النهاردة"*), drops immediately to a winnable confidence item, and defers remediation to tomorrow. Cap at 3 sprints/day.

### 3.2 Cold-Start Friendly Mastery Model: Elo/IRT-Lite ($\theta, \sigma$) + FSRS-Lite
Traditional BKT requires 4 calibrated per-skill parameters unavailable on Day 1 for a single student. We use **Elo/IRT-lite with Uncertainty ($\sigma$)** paired with **FSRS-lite forgetting curves**—cold-start accurate, deterministic (`< 0.1ms`), and 100% explainable:

```typescript
export type ErrorCode =
  | 'CONCEPT'        // Systematic wrong mental model
  | 'PREREQ'         // Weak Grade 5/6 or earlier-unit prerequisite in DAG
  | 'PROC'           // Right concept, wrong step order / omitted step / missing unit
  | 'CALC'           // Arithmetic or sign slip inside valid method
  | 'TERM'           // Knows idea, confused/misspelled English or official term
  | 'LANG_READ'      // Misread command verb, NOT/EXCEPT negation, or stem wording
  | 'REPRESENTATION' // Misread diagram, hotspot, table, graph, or symbol
  | 'INCOMPLETE'     // Partial multi-factor answer (e.g., 2 of 5 Give-Reason causes)
  | 'IMPULSIVE_SLIP' // Wrong answer faster than minReadTime (< 1500ms or < 0.35x median)
  | 'AMBIGUOUS';     // Low-confidence signal -> triggers exactly 1 diagnostic probe

export interface KcState {
  kcId: string;
  theta: number;              // Ability on logit scale [-4, +4], prior -0.5
  sigma: number;              // Uncertainty [0.25, 1.5], starts at 1.0
  stabilityDays: number;      // FSRS-lite S (days until retrievability R drops to 90%)
  lastReviewAt: number;       // Wall clock ms (scheduling only)
  dueAt: number;              // Epoch ms
  independentSuccesses: number;
  distinctDaysCorrect: string[]; // ISO dates (YYYY-MM-DD)
  transferPassed: boolean;
  delayedPassed: boolean;
  gate: 'UNSEEN' | 'GAP' | 'LEARNING' | 'PROCEED' | 'EXCELLENCE_MASTERED';
  errorHist: Partial<Record<ErrorCode, number>>;
  medianMs: number;           // EWMA baseline latency (for impulsive/fatigue detection only)
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export const retrievability = (tDays: number, S: number) => 1 / (1 + tDays / (9 * Math.max(0.5, S)));

// CRITICAL RULE: Assisted/hinted/self-corrected attempts NEVER get full mastery weight.
// Slow careful thinking is NEVER penalized.
export function updateKcMastery(s: KcState, attempt: {
  correct: boolean;
  assisted: boolean;          // true during SELF_CORRECTION or hintsUsed > 0
  idk: boolean;               // clicked "مش عارفة"
  itemDifficulty: number;
  guessProb: number;          // format-specific: 0.25 for 4-MCQ, 0.02 for Keypad/Clause
  latencyMs: number;
  todayIso: string;
}): KcState {
  const slip = 0.06;
  const expected = attempt.guessProb + (1 - attempt.guessProb - slip) * sigmoid(s.theta - attempt.itemDifficulty);
  const evidenceWeight = attempt.idk ? 0.5 : attempt.assisted ? 0.25 : 1.0;
  const outcome = attempt.correct ? 1.0 : 0.0;
  const K = 0.6 * s.sigma * evidenceWeight;

  const nextTheta = Math.max(-4, Math.min(4, s.theta + K * (outcome - expected)));
  const nextSigma = Math.max(0.25, s.sigma * (attempt.assisted ? 0.98 : 0.92));
  const nextDays = (!attempt.assisted && attempt.correct && !s.distinctDaysCorrect.includes(attempt.todayIso))
    ? [...s.distinctDaysCorrect.slice(-4), attempt.todayIso]
    : s.distinctDaysCorrect;

  return {
    ...s,
    theta: nextTheta,
    sigma: nextSigma,
    independentSuccesses: (!attempt.assisted && attempt.correct) ? s.independentSuccesses + 1 : s.independentSuccesses,
    distinctDaysCorrect: nextDays,
    medianMs: (attempt.correct && attempt.latencyMs > 1500) ? 0.8 * s.medianMs + 0.2 * attempt.latencyMs : s.medianMs,
  };
}
```

### 3.3 Two-Gate Mastery Progression & Sacred `returnTo` Pointer
* **Gate 1 — `PROCEED` (`sigmoid(theta) >= 0.75` AND `independentSuccesses >= 2`):** Unlocks moving forward to the next official textbook lesson so Cinderella never falls behind her class schedule, while keeping the skill on the spaced review/repair queue.
* **Gate 2 — `EXCELLENCE_MASTERED`:** Awarded **only** when `sigmoid(theta) >= 0.90`, `sigma <= 0.50`, `transferPassed === true`, `delayedPassed === true` on `>= 2` distinct calendar days spanning `>= 3–7 days`, and zero `CONCEPT` errors in the last 5 attempts. A lapse gently steps down to `PROCEED` (never a catastrophic reset).
* **Sacred `returnTo` Pointer:** Whenever a `PREREQ` error pushes a prerequisite detour onto `repairStack`, `{ lessonId, cardId }` is persisted in the **exact same IndexedDB transaction**, and the Voice Coach reassures her: *"هرجعكِ لدرسِك بعد الكارتين دول."*

### 3.4 Complete 8-Stage Error-Based Learning Loop (Finite State Machine)

```text
[1. QUESTION] ──► [2. THINKING] (Autonomy: answer live immediately · optional "متأكدة؟" & "مش عارفة")
                       │
            ┌──────────┴──────────┐
       (Clean Correct)       (Wrong / IDK / Low-Confidence Guess)
            │                     ▼
            │          [3. ERROR_DIAGNOSIS] (< 8ms deterministic 10-class classifier;
            │                               if confidence < 0.6 -> max 1 diagnostic probe)
            │                     │
            │                     ▼
            │          [4. COGNITIVE_INTERVENTION] (1-3 error-specific atomic cards <= 90s;
            │                                       NEVER reveals the final answer!)
            │                     │
            │                     ▼
            │          [5. SELF_CORRECTION] (Re-attempts ORIGINAL item w/ targeted spotlight;
            │                                max 2 tries; fail 2x -> worked example + Compassion Exit)
            │                     │ (Earned Self-Correction!)
            ▼                     ▼
          [6. INDEPENDENT_PRACTICE] (3 fresh isomorphic variants, zero hints; pass >= 2/3;
                                     max 2 remediation loops per session)
                       │ (Pass)
                       ▼
          [7. KNOWLEDGE_TRANSFER] (1-2 items changing surface: format shift MCQ->Give Reason /
                                   new context / English-term swap)
                       │ (Pass)
                       ▼
          [8. DELAYED_MASTERY] (FSRS-lite queue: +1d -> +3d -> +7d -> +21d unseen variants;
                                fail any probe -> re-enter cleanly at Stage 3 ERROR_DIAGNOSIS)
```

* **Synchronous Instant Feedback vs. Asynchronous Worker Planning:** Correctness, error code, and pre-authored `interventionCardIds` live directly on the item payload so immediate feedback paints on the **next animation frame (`0ms`)**. Simultaneously, `BrainWorker` asynchronously updates Elo/FSRS and prepares the next optimal item before she finishes reading feedback.

---

## 4. OFFICIAL EXAM SIMULATION & MOBILE INPUT MATRIX

### 4.1 Hermetic Exam Isolation & Post-Exam Handoff
* **Separate Route & Environment (`#/exam/:subjectId/:paperId`):** Distinct calm paper-style header (*"امتحان رسمي"*), **30-second Pre-Exam Reappraisal Card** (*"التوتر طاقة، مش عدو"*), **zero hints**, **zero Voice Coach**, **zero adaptive rerouting**, **zero right/wrong SFX**.
* **Dynamic Verified Blueprints:** Marks, section weights, question counts, and timings are never hardcoded in engine code—they load from `exam/{examId}.json` with a mandatory `blueprint.source` citation matching the current MOE specification.
* **Anxiety-Smart Timer:** Optional timer defaults to **OFF** for Cinderella's first 2–3 mock papers, then offered gently (never forced). Quiet progress ring turns soft amber only in the final 5 minutes; pauses if the app is backgrounded (logged honestly).
* **Two Input Rigor Levels:**
  * **`EXAM_LEVEL` (Official Simulation):** Authentic recall (custom Term/Math Keypads, structured frames, blind recall—**never reveals the count of required causes in "Give Reason" unless the official paper states it**).
  * **`SUPPORT_LEVEL` (Practice Mode):** Word banks, clause chips, and scaffolding tiles—clearly labelled *"تدريب"* and never counted as official exam scores.
* **Post-Exam Debrief Handoff:** Results screen shows **(1) What went well** → **(2) Where to grow** → **(3) Official mark** → **1-tap *"عالج أخطاء الامتحان"*** that queues every missed exam item directly into the 8-Stage Practice Loop.

### 4.2 Complete 15-Type Egyptian Prep 1 Mobile Input & Grading Matrix
All inputs are **tap-first (zero drag-only)**, fit `100dvh` with **zero long scroll**, and suppress the intrusive OS keyboard (`inputmode="none"`) wherever a custom keypad or structured builder applies:

| # | Official Prep 1 Question Type | `EXAM_LEVEL` Mobile Input | `SUPPORT_LEVEL` (Practice) | Deterministic Tier-0 Grading Strategy |
| :- | :--- | :--- | :--- | :--- |
| **1** | **MCQ** *(اختر)* | 4 full-width option cards (`>= 56px`) + bottom Lock-In confirm. | Cross-out eliminator button. | Exact option ID; distractor maps directly to ErrorCode. |
| **2** | **Complete** *(أكمل)* | Tap blank → docked custom **Term Keyboard** (`autocomplete="off"`, no OS autocorrect) or **Math Keypad**. | Word-bank chips. | Normalized exact match + approved aliases; Levenshtein `<= 1` on `7+` char English words flagged `TERM` spelling partial. |
| **3** | **True / False + Correction** *(صح أم خطأ مع التصويب)* | Big T/F toggle. If False, sentence words morph into **tappable tokens**: tap the wrong word → enter/select correction. | Correction chips. | 3-part partial credit (Truth value + Wrong-word identification + Exact correction), matching MOE rubrics. |
| **4** | **Give Reason** *(بما تفسر)* | **Recall-First Frame** (`Because ...` / `لأن ...`) + docked input sheet (question stays visible above) + optional Recall-Before-Chips self-check. | Causal Clause Builder (tap & order cause chips with decoys). | **Tier-0 Key-Idea Rubric Engine** (`any` required tokens + `not` contradiction guard); optional Tier-2 second opinion later. |
| **5** | **What Happens If** *(ماذا يحدث إذا)* | Direction/Change picker (*increases / decreases / no change*) + concise consequence clause. | Consequence chips. | Two-part scoring: exact direction + key-idea mechanism rubric. |
| **6** | **Scientific Term** *(المصطلح العلمي)* | Definition card + single-line LTR **Term Keyboard** (English terms verbatim). | Letter/syllable tile tray (`[Photo]+[syn]+[thesis]`) with decoys. | Normalized exact + vetted synonyms; spelling distance-1 separated from conceptual mastery. |
| **7** | **Compare** *(قارن بين)* | **Aspect-by-Aspect Mini-Table** (1 comparison aspect per viewport step—zero horizontal scroll!). | Per-cell selectable chips. | Cell-by-cell rubric credit (`0.5` mark per cell). |
| **8** | **Match** *(وصل)* | **Tap-to-Pair** (tap Col A → tap Col B → clean SVG line + numbered badge; undo supported; max 4–5 pairs/batch). | Same. | Exact pair-set match. |
| **9** | **Diagram Labeling** *(اكتب ما تشير إليه الأرقام)* | Zoomable vector SVG with numbered hotspots (`>= 44px`) + tap-to-label dock + accessible list fallback. | Label chip bank. | Exact hotspot-to-label alias map (`DIAGRAM` error tag on miss). |
| **10** | **Multi-Step Math / Physics** *(مسائل)* | **Step Ladder** (`Given → Rule → Steps → Result + Unit`) + custom LTR **Math Keypad** (`0–9, . - + × ÷ = ( ) / x² √ π` + unit pills, `inputmode="none"`) + ungraded finger scratchpad overlay. | Faded step slots with hints. | **Math AST Equivalence Evaluator** (`0.5 === 1/2`), per-step method marks + separate unit check (`PROC` if unit missing). |
| **11** | **Short Essay / Paragraph** *(تعبير / Email)* | Docked 5-line clean editor (`visualViewport` aware) + structure rail (Opening/Body/Closing) + live word counter. | Outline chips + sentence starters. | Tier-0 checklist (word count, required terms/connectors, model self-check); optional Tier-2 provisional feedback (never final auto-grade). |
| **12** | **Rewrite / Correct Underlined** *(English Grammar)* | Tap underlined target or assemble transformed clause tokens + short entry. | Word-order chips. | Accepted canonical transformation patterns + punctuation check. |
| **13** | **Reading Comprehension** *(قطعة فهم)* | **Paginated Passage** (60–90 words per swipeable page—zero long scroll!) + one question per card with 1-tap passage peek sheet. | Highlighted clue locator. | Exact (MCQ) + Key-Idea Rubric (open-ended). |
| **14** | **English Listening & Arabic Dictation** *(استماع / إملاء)* | Cached offline audio player locked to **2 replays** → MCQ/Complete (Listening) or normalized typing (Dictation). | Unlimited replays in Practice. | Exact / Arabic orthographic normalized spelling. |
| **15** | **Literature Quotation & Arabic Handwriting** *(قصة / خط)* | Literature: structured frame (`Speaker / Situation / Significance`). **Handwriting (*الخط*):** Honest paper-model trace card + parent/self-check tick (never faked OCR!). | Guided speaker chips. | Literature: frame rubric. Handwriting: excluded from auto-grade & adaptive loop. |

* **Mandatory Normalization Rules:**
  * *Arabic:* Strip diacritics (*تشكيل*) and *tatweel*, unify `أ إ آ → ا`, `ى → ي`, `ة → ه` (for matching only), Arabic-Indic → Western digits, light prefix/suffix stemming (`ال، و، ب، ف، ات، ون، ين`).
  * *English:* Casefold, trim punctuation, regular plural folding, Levenshtein `<= 1` for words `>= 7` letters (flagged as `TERM` spelling alert).
* **Deterministic Grading Authority:** Tier-0 deterministic rules and rubrics are the **sole grading authority**. Live LLMs may offer optional post-submission explanations, never assign official marks.

---

## 5. ZERO-SCROLL MOBILE-FIRST UI/UX & EMOTIONAL DESIGN SYSTEM

### 5.1 Three-Layer Zero-Scroll Enforcement (`100dvh`)
Long vertical scrolling is **architecturally forbidden**.
1. **Layer 1 (Authoring Lint):** Strict `<= 30 AR words` and `estLines` check per card; reading passages paginate into 60–90 word chunks; lists `> 4` items paginate with dots.
2. **Layer 2 (CI 4-Viewport Gate):** Automated Playwright test captures every card & exam widget at `320×568`, `360×640`, `390×844`, and `412×915` (including Android `font-scale: 1.3`) and fails if `scrollHeight > innerHeight`.
3. **Layer 3 (Runtime Fit-Guard):** A `ResizeObserver` on the central stage automatically steps down spacing/density (max 10% scale or hides purely decorative accents) on extreme screens—**never shrinking text to illegibility and never disabling browser pinch-zoom (`user-scalable=no` is forbidden)**. When an OS keyboard opens (`visualViewport` resize), the visual collapses cleanly so stem + input remain pinned above the keyboard.

```css
html, body, #root { height: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }
.cinderella-shell {
  position: fixed; inset: 0; height: 100dvh;
  display: grid;
  grid-template-rows: minmax(48px, 8dvh) minmax(0, 1fr) minmax(88px, 18dvh);
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  container-type: size;
  touch-action: manipulation;
}
```
* **Touch Ergonomics:** All primary CTAs live in the bottom `40%` thumb zone; touch targets `>= 48–56px` with `>= 8px` gaps; visual + SFX feedback fires on `pointerdown` (`<= 50ms`), commits on `pointerup`.

### 5.2 Aesthetic System: *"Soft-Luxe Dusk Lantern"* (13-Year-Old Empowering Tone)
Mature, calm, editorial, and warm—like a refined study studio, **never** childish cartoons or harsh clinical portals. Subtle lantern-glow motif (*نور / Noor*) with gentle glass-sparkle micro-confetti reserved strictly for true Mastery (not every tap).

| Token | Light Studio | Calm Night Mode | Semantic Role & Contrast (`>= 4.5:1` CI-Checked) |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#FAF7F5` | `#151226` | Warm alabaster / deep velvet night (zero blue-light glare) |
| `--bg-surface` | `#FFFFFF` | `#211D38` | Elevated rounded cards (`radius: 20–24px`, soft diffused shadow) |
| `--ink-primary` | `#251F3B` | `#F4EFFA` | Deep plum ink / soft ivory (WCAG AAA legibility) |
| `--brand-primary` | `#6C5CE7` | `#9A8CFF` | Primary CTA, Deep Audio pill, English verbatim term chips |
| `--brand-rose` | `#D95B72` | `#EB7388` | Empowering warm accent & active selection highlights |
| `--state-mastery` | `#248F68` | `#43C697` | Botanical sage / mint emerald for mastery & self-correction |
| `--state-retry` | `#D9822B` | `#F2A74B` | **Warm Amber for mistakes — NEVER aggressive `#FF0000` red!** |

* **Emotional Dignity Rules:** Weekly study rhythm (never loss-punishing daily streaks), private **Mastery Constellation** (zero public leaderboards), *"لسه"* ("not yet") instead of *"لا"* / *"غلط"*, always ending sessions on a real win.

### 5.3 Persistent On-Demand `؟` UI Guide (100% Offline, CI-Verified)
* Permanently anchored `44px` subtle `؟` orb in the top-end corner of Zone 1 on every screen (quiet until tapped; never auto-opens).
* Every interactive button/input MUST carry `data-guide` or `data-guide-skip="decorative"` (enforced by CI lint so the guide never drifts out of date).
* Tapping `؟` dims the backdrop, spotlights each visible control on the **current page only**, displays 2–3 ultra-short Egyptian Arabic tips, and offers a 1-tap offline voice walkthrough. In Exam Mode, explains UI controls only—never content.

### 5.4 Procedural Web Audio SFX Engine (`0 KB` Assets, Zero Speaker Pops)
* Synthesized locally via a single reused `AudioContext` (unlocked on the first session tap `"ابدئي المذاكرة"` for iOS/Android autoplay compliance) with smooth `linearRamp` / `exponentialRamp` envelopes (`8ms` attack) so mobile speakers never click or pop:
  * **Tap:** Soft warm wood/glass tick (`25ms`).
  * **Correct / Self-Correction:** Ascending major triad chime (`C5 → E5 → G5`).
  * **Try Again (Error Alert):** Distinct, supportive, warm muted two-tone descending marimba (`392 → 330 Hz`, soft triangle wave)—**never a harsh buzzer, never punitive vibration** (subtle `navigator.vibrate(8)` reserved only for mastery/commit if enabled).
  * **Exam Mode:** Correct/retry SFX strictly disabled to prevent feedback leakage.
  * **Auto-Ducking:** All SFX duck `-10 dB` automatically whenever voice plays.

### 5.5 Proactive Automated Egyptian Arabic Voice Coach (`CoachPolicy`)
Managed by a single `AudioArbitrator` singleton across 3 channels (`Deep Audio > UI Guide > Proactive Voice Coach`):
* **Autoplay Compliance:** Unlocked seamlessly on Cinderella's first tap (`"ابدئي المذاكرة"`).
* **No Mid-Sentence Stitching:** Coach lines use pre-recorded **Keyed Templates** (`3` natural phrasings per key to prevent repetition, never repeating the last 3 used). Only clean pause-separated 2-part playback (`[Arabic Template Ending in Pause]` + `[Pinned English Term Clip]`) is permitted.
* **Anti-Annoyance & Smart Tapering Policy (Enforced in Code):**
  1. **Sessions 1–3:** Speaks on stage entry and error guidance to establish warmth and familiarity.
  2. **Sessions 4+:** Speaks only when the **error class changes**, on a **prerequisite detour**, upon **returning to `returnTo`**, or at **sprint boundaries**.
  3. **Hard Rate Limits:** Cooldown `>= 30s` between proactive lines; max `6` utterances per 12-min sprint; never speaks in the first `3s` of a card; silent during Exam Mode, active typing, or Deep Audio playback.
  4. **Instant Barge-In (`< 50ms`):** Any tap fades out and stops the Voice Coach immediately.
  5. **Universal Captioning & Control:** Every spoken line displays a 2–3s non-blocking Egyptian Arabic caption; persistent Quiet/Mute toggle saved in IndexedDB; respects `navigator.connection.saveData`.

---

## 6. AUTONOMOUS NON-BLOCKING ADAPTATION ARCHITECTURE

### 6.1 Three-Lane Command Bus & Safe Commit Gate
The `BrainWorker` never touches the DOM. It emits typed, idempotent, versioned `Directive` patches onto a 3-lane bus (`INPUT` coalesced `150ms` | `ADAPT` `<= 30ms` p95 | `BG` idle-only), committed exclusively by the Main Thread's **`SafeCommitGate` / `DirectiveApplier`**.

### 6.2 Autonomous Permission Tiers (Zero Confirmation Modals)

| Tier | Execution Authority | Permitted Directives | Guardrails |
| :--- | :--- | :--- | :--- |
| **`T0` Assist** | Automatic at `now-safe` | `COACH_SAY`, `PREFETCH`, `SET_PACE` | Rate-limited; never mutates layout. |
| **`T1` Flow** | Automatic at `card-boundary` | `INSERT_REMEDIAL`, `PUSH_PREREQ_DETOUR`, `SET_SCAFFOLD`, `REORDER_QUEUE`, `FATIGUE_BREAK` | Max `1` per `30s`; shows subtle 2s non-blocking *"ليه؟"* toast with optional 5s non-modal Undo. **Zero confirmation popups.** |
| **`T2` Structural** | Automatic at `session-boundary` | `SET_TOMORROW_PLAN`, `UPDATE_MASTERY_GATE` | Logged transparently in the Progress tab; reversible. |
| **`T3` Forbidden** | **HARD BLOCKED** | Mutating/deleting attempts or exam answers, changing UI during Exam Mode, hijacking focused inputs, modal dialogs, raw network calls | Enforced by strict `WHITELIST` inside `DirectiveApplier`. In Exam Mode, `BrainWorker` is strictly **observe-only**. |

### 6.3 Conflict Resolution & Anti-Thrash Circuit Breaker
1. **User Input Always Wins (`inputEpoch`):** Every `pointerdown` or keystroke increments `inputEpoch`. Any directive computed against an older `inputEpoch` touching an active element is **dropped silently** (never overwrites her finger or active typing).
2. **Interaction Locks:** `SafeCommitGate` holds `TRANSITION_BOUNDARY` directives while `POINTER_DOWN`, `INPUT_FOCUSED`, `ANIMATING`, or `DEEP_AUDIO_ACTIVE` locks are held, flushing on the next `requestAnimationFrame` once clear.
3. **Latest-Wins per Slot & Expiry (`ttlMs`):** Stale directives expire automatically; duplicate `idem` keys are ignored.
4. **Circuit Breaker (`ADAPT_THRASH`):** If `> 5` structural directives fire within `60s` or a slot flip-flops `3×` in `30s`, adaptation pauses cleanly for `60s` on the static lesson plan and logs a diagnostic breadcrumb.
5. **Inline Fallback:** If `BrainWorker` crashes or is unavailable, the UI invokes the identical pure TypeScript module (`engine/core.ts`) inside `try/catch` at card yield points—zero visible disruption.

---

## 7. SELF-HEALING RUNTIME WATCHDOG & OFFLINE-FIRST PWA ARCHITECTURE

### 7.1 Bulletproof Offline-First Caching & Storage Governance
* **Observed Connectivity (EWMA):** Never trust `navigator.onLine` alone. Compute an EWMA of actual fetch outcomes and RTT (`RTT > 1500ms` or `saveData === true` is treated as offline for prefetching and Tier-2 calls).
* **Atomic Pack Staging & Rollback:** Updates download to a staging cache → validate Zod schema + `sha256` + asset completeness → swap atomically at a **session boundary**, retaining version `N-1` for instant rollback. Never replace files mid-lesson.
* **Honest Offline UX & Storage Control:**
  * Show an explicit **"جاهز أوفلاين ✓"** badge per unit/lesson only after verification completes.
  * Provide a 1-tap **"حمّلي الوحدة للأوفلاين"** button (~`5–8 MB` per unit) and a **"حذف الصوتيات فقط"** option that frees space while **preserving 100% of learner progress**.
  * Call `navigator.storage.persist()` after Session 1 and display a guided **iOS "Share → Add to Home Screen"** card (mitigating Safari's 7-day storage eviction on non-installed sites).
  * Provide 1-tap **Export / Import JSON Progress Backup** so Cinderella's mastery record can never be permanently lost on device wipe.

### 7.2 Bandwidth & Performance Budgets (CI-Enforced)

| Asset / Metric | Hard Budget | Notes |
| :--- | :---: | :--- |
| **Core App Shell** (HTML + JS + CSS + Fonts + Icons) | `<= 230 KB` gzipped | Precached once; repeat offline launch `< 0.8s`. |
| **Core Coach Audio Sprites** (Global ~70 clips) | `<= 420 KB` | Pinned permanently on install. |
| **Subject Metadata + 1 Unit JSON + Inline SVGs** | `<= 300 KB` gzipped | Text + diagrams + full practice/exams work 100% offline. |
| **1 Lesson Deep Audio Pack** (~10 cards @ 24kbps HE-AAC) | `<= 1.1 MB` | Cached lazily on open + next-lesson predictive prefetch. |
| **Tap → Visual/SFX Feedback Latency** | `<= 50 ms` | Measured on `pointerdown`. |
| **Main-Thread Long Tasks in Lesson Flow** | `0` tasks `> 50 ms` | All adaptive & DB work offloaded to workers. |

### 7.3 13-Fault Deterministic Self-Healing Watchdog Matrix
Zero network dependency, zero LLM overhead, `<= 300 lines` of audited TypeScript:

| # | Runtime Fault | Deterministic Detector | Automated Self-Healing Recovery (Zero Data Loss) |
| :- | :--- | :--- | :--- |
| **1** | **Full React Boot Failure** | Outer `index.html` framework-free shell | Permanent lightweight **"رجّعيني"** Panic Button reads `localStorage.lastGoodHash` and remounts cleanly even if React is dead. |
| **2** | **Crash Loop** | Inline `boot.js` (`<= 2 KB`) crash ring | `>= 2` crash-reloads within `60s` enters **Safe Mode** (static plan, animations/SFX off, SW update paused) until 5 clean minutes pass. |
| **3** | **Component Render Crash** | Granular per-zone Error Boundaries (`Visual`, `Math`, `Audio`, `ExamInput`) | Degrades only the broken zone (e.g., malformed SVG → clean concept card; KaTeX error → styled Unicode); session continues uninterrupted. |
| **4** | **Main-Thread Freeze** | **Visibility-aware** (`document.visibilityState === 'visible'`) heartbeat from `StoreWorker` (`3` missed `1.5s` pings = `4.5s`) + `longtask` observer | Worker writes `FREEZE_DETECTED` directly to IndexedDB (even while Main Thread is hung!); activates Lite Mode on yield or restores exact card checkpoint on reload. **Zero false alarms when phone locks!** |
| **5** | **`BrainWorker` Hang/Crash** | `1s` heartbeat (`3s` timeout) / `onerror` | Terminate & respawn from latest snapshot; inline `engine/core.ts` fallback serves immediately. |
| **6** | **`StoreWorker` Hang/Crash** | `1s` heartbeat (`4s` timeout) | Respawn, reopen IndexedDB under `navigator.locks`, replay write-ahead journal. |
| **7** | **IndexedDB State Corruption** | FNV-1a / CRC32 checksum on 5-slot snapshot ring + state invariants | Silently roll back to newest verified snapshot and replay valid tail events (`< 10ms`); **never wipes learner progress**. |
| **8** | **Storage Quota / Private Mode** | `QuotaExceededError` / `navigator.storage.estimate()` (`> 70%`) | Silently evict LRU audio of Mastered units first; if IDB blocked, operate in-memory + compact `localStorage` fallback with quiet status dot. |
| **9** | **Corrupt / Partial Audio File** | `AudioHost` decode error or `currentTime` flat `> 1.5s` | Purge corrupt URL from Cache API, reset `<audio>`, seamlessly display synced rich transcript. |
| **10** | **Bad Subject Pack Deploy** | Zod schema + `sha256` validation at install/boot | Reject staged pack; continue serving verified pack `N-1` without crashing. |
| **11** | **Viewport Overflow** | `ResizeObserver` Fit-Guard on Stage | Steps down compact density tier (`<= 10%`), hides non-essential accent, logs `FIT_FAIL(cardId)` for developer. |
| **12** | **Dead-End Screen** | No enabled interactive control & no active audio/transition for `3s` | Automatically injects safe Back/Home control and recovers prior valid card. |
| **13** | **Device Clock Jump & Thrash** | Monotonic `performance.now()` for durations + `ADAPT_THRASH` counter | Clamps anomalous wall-clock review intervals; circuit-breaks rapid adaptive oscillations onto static plan. |

---

## 8. THE 25 NON-NEGOTIABLE CONSTITUTIONAL LAWS

Every Core Engine commit and Subject Pack release MUST satisfy all 25 laws. Violations are build-blocking CI defects.

### A. Pedagogy & Content Integrity (Laws 01–07)
1. **LAW 01 — Strict Atomicity:** One new atomic fact/step per card (`newAtoms: 1`, `<= 30 AR words`). Dense multi-paragraph screens are forbidden. *(Gate: Zod + CI word-count lint)*
2. **LAW 02 — Mandatory Compound Deconstruction:** Every aggregated, sequential, or causal compound topic MUST follow `Relational Overview Map → Parts 1..N (one-by-one) → Re-Synthesis → Blind Recall`. *(Gate: Compound-schema validator)*
3. **LAW 03 — Verbatim MOE Textbook Fidelity:** Unit ordering, lesson ordering, and titles MUST match the verified official textbook verbatim via `curriculum.lock.json` (`sha256`). Never rename, translate, or reorder alphabetically. *(Gate: CI hash diff + human sign-off)*
4. **LAW 04 — Warm Egyptian Arabic + 100% Exact English Terms:** All explanations use warm, respectful feminine Cairo Egyptian Arabic; 100% of English technical/exam terms stay exact inside `<bdi dir="ltr">` pills with zero parenthetical Arabic crutches on teaching cards. *(Gate: BiDi AST lint + glossary check)*
5. **LAW 05 — Purposeful Visuals & Active Micro-Checks:** Every card pairs 1 explanatory visual (`<= 8 KB` primitive/SVG, never decorative) with 1 mandatory interactive micro-check. No two bare "Continue" cards in a row. *(Gate: Schema + size lint)*
6. **LAW 06 — Deep Audio Out-Teaches the Screen:** Every lesson card ships a warm Egyptian female `HE-AAC v1 (.m4a)` Deep Audio track (`25–45s`) with analogies and exam-trap alerts (`transcript >= 2.2× screen text`), never a robotic read-aloud. *(Gate: Audio pipeline QA)*
7. **LAW 07 — Code-Computed Math Keys Only:** Math/Physics practice variants MUST be generated parametrically with answer keys computed strictly by TypeScript code—never by an LLM. *(Gate: Unit tests on generator suite)*

### B. Adaptive Learning & Assessment (Laws 08–14)
8. **LAW 08 — Complete 8-Stage Error Loop:** Every practice mistake routes through all 8 stages (`Question → Thinking → Diagnosis → Intervention → Self-Correction → Independent Practice → Transfer → Delayed Mastery`). Stage 4 NEVER reveals the final answer; Stage 5 must be earned. *(Gate: FSM unit tests)*
9. **LAW 09 — Diagnose Before Drilling + Separate Term KC:** Classify every error into the 10-class taxonomy before intervening; track English term KCs (`term.*`) independently from conceptual KCs. *(Gate: Classifier unit tests)*
10. **LAW 10 — Two-Gate Mastery & Sacred `returnTo`:** Separate `PROCEED` (`0.75`) from `EXCELLENCE_MASTERED` (`0.90` + Transfer + Delayed on `>= 2` days). Every prerequisite detour saves `{ lessonId, cardId }` transactionally and returns seamlessly. *(Gate: Mastery promotion tests)*
11. **LAW 11 — Clean Evidence & Zero Speed Penalty:** Assisted/hinted answers never receive full independent mastery weight; slow thoughtful solving is NEVER penalized; `"مش عارفة"` is always a legal, honorable option. *(Gate: `updateKcMastery` tests)*
12. **LAW 12 — Hermetic Exam Isolation:** Official Exam Mode disables hints, Voice Coach, adaptive rerouting, and right/wrong SFX; uses verified dynamic subject blueprints; and hands missed items to the 8-Stage Loop only **after** submission. *(Gate: Route guard + `ExamSessionGuard` E2E)*
13. **LAW 13 — Authentic Exam Recall & Mobile-Native Inputs:** Support all 15 Prep 1 input types via tap-first mobile widgets (zero drag-only, zero faked handwriting OCR); keep Exam Mode authentic (no cause-count leaks, no free answer banks) while offering chip scaffolds in Practice Mode. *(Gate: Widget E2E suite)*
14. **LAW 14 — Deterministic Grading Authority:** Deterministic normalizers, Math AST equivalence evaluators, and Key-Idea Rubrics own all official scores; online LLMs may never assign final exam grades. *(Gate: Grader unit suite)*

### C. Zero-Scroll UI, Voice & Dignity (Laws 15–19)
15. **LAW 15 — Absolute Zero-Long-Scroll:** Every route fits `100dvh` across 4 mobile viewports + `1.3×` font scale via pagination and compact layouts—never disabling pinch-zoom and never shrinking fonts to illegibility. *(Gate: 4-viewport Playwright screenshot gate)*
16. **LAW 16 — Thumb-Zone Speed & Flawless BiDi:** Primary actions in bottom `40%`, touch targets `>= 48–56px`, `pointerdown` feedback `<= 50ms`, logical CSS only, zero raw mixed RTL/LTR strings. *(Gate: Latency trace + CSS/BiDi lint)*
17. **LAW 17 — Emotional Dignity & Supportive SFX:** Warm Amber retry states, soft Web Audio two-tone error alert (zero red `#FF0000`, zero buzzers, zero punitive streaks, zero leaderboards), Fatigue Guard Compassion Breaks, always end sessions on a win. *(Gate: Design token + copy lint)*
18. **LAW 18 — Permanent Offline-Ready `؟` UI Guide:** Anchored on every screen, powered by CI-enforced `data-guide` metadata, explaining only the current page's controls on demand. *(Gate: CI `data-guide` coverage lint)*
19. **LAW 19 — Disciplined Proactive Voice Coach:** Pre-generated warm Egyptian female audio unlocked on first session tap; governed by `CoachPolicy` cooldowns (`>= 30s`, smart tapering, `< 50ms` barge-in, `-10 dB` SFX ducking, captions, persistent mute); never stitched mid-sentence and never primary Web Speech API. *(Gate: Policy & AudioHost tests)*

### D. Architecture, Privacy & Resilience (Laws 20–25)
20. **LAW 20 — Pure Static Separation & Zero Client Secrets:** `src/engine/` holds zero subject data; Vite builds a pure static SPA (no Node.js server); zero API keys in repo/client bundle; optional Tier-2 proxy accepts Template-ID requests only. *(Gate: Secret scan + repo structure lint)*
21. **LAW 21 — 100% Offline Core Completeness:** All lessons, practice, 8-stage loops, SFX, Voice Coach, cached audio, and exam grading run seamlessly in Airplane Mode with honest `"جاهز أوفلاين"` indicators and atomic `N / N-1` pack staging. *(Gate: 30-min Airplane-Mode & flaky-3G Playwright E2E)*
22. **LAW 22 — Autonomous Non-Blocking Adaptation:** All heavy compute runs off-thread in `BrainWorker`; directives commit autonomously through `SafeCommitGate` at safe boundaries only (`inputEpoch` guarantees user input always wins; `ADAPT_THRASH` circuit-breaks loops; zero confirmation popups). *(Gate: Worker-kill chaos test + 50ms task budget)*
23. **LAW 23 — Event-Sourced Crash-Safe Persistence:** `StoreWorker` is the sole IndexedDB writer using `navigator.locks`, append-only event log, CRC32 5-snapshot ring, idempotent `eventId`s, and 1-tap Export/Import backup. *(Gate: Corruption fuzz test)*
24. **LAW 24 — Deterministic Visibility-Aware Self-Healing:** All 13 fault layers (including outer `index.html` Panic Button & `boot.js` Safe Mode) run deterministically offline with `visibilityState` freeze gating and zero LLM dependency. *(Gate: Fault-injection chaos suite)*
25. **LAW 25 — Minor Privacy & Performance Budgets:** Zero PII, zero third-party scripts/analytics, strict CSP, no unconsented free-text LLM transmission; CI blocks builds exceeding `230 KB` shell gzip, `8 KB` SVG, `1.1 MB` lesson audio, or `< 4.5:1` contrast. *(Gate: CI budget & security job)*

---

## APPENDIX A: 7-STAGE IMPLEMENTATION ROADMAP (NEVER ONE MEGA-PROMPT)

Build and verify the **Core Engine** strictly in staged milestones before onboarding all subjects:
1. **Stage 1 — Foundation & Guardrails:** Repo scaffold (`Vite + React 19 + TS + Tailwind v4`, `base: '/<repo>/'`, Hash Router), Zod schemas, `index.html` Panic Button + `boot.js` Safe Mode, `RichSpan` BiDi renderer, CI lints.
2. **Stage 2 — Store & Self-Healing Spine:** `StoreWorker` (Event-Sourced IndexedDB + CRC32 5-snapshot ring + `navigator.locks`), Watchdog heartbeats, granular Error Boundaries, Export/Import backup.
3. **Stage 3 — Zero-Scroll UI Shell & Visual Primitives:** `100dvh` 3-zone grid, Dusk Lantern design tokens, `ResizeObserver` Fit-Guard, `؟` UI Guide registry, Web Audio SFX engine, Parametric Visual Primitives (`HubMap`, `StepPipeline`, etc.).
4. **Stage 4 — Pedagogical & Adaptive Brain:** `BrainWorker` + inline fallback (`Elo/IRT-lite`, `FSRS-lite`, 10-class Error Classifier, 8-Stage FSM, Two-Gate Mastery, `returnTo` stack, Sprint Composer + Fatigue Guard) + `SafeCommitGate`.
5. **Stage 5 — Exam Simulation & 15 Mobile Widgets:** Hermetic `ExamSessionGuard`, dynamic blueprint loader, all 15 touch-native widgets (Custom Math & Term Keypads, Tap-Wrong-Word T/F, Aspect Compare, Paginated Reading), Arabic/English Normalizer + Tier-0 Rubric Engine.
6. **Stage 6 — Audio, Voice Coach & Offline PWA:** `AudioArbitrator` (Deep Audio + Proactive Voice Coach `CoachPolicy` + `< 50ms` barge-in), Service Worker atomic staging & LRU quota manager, iOS Install Guide.
7. **Stage 7 — Single-Lesson End-to-End Proof:** Onboard **1 complete Science or Math lesson** with real neural `HE-AAC v1` audio → pass 4-viewport zero-scroll tests, Airplane-Mode E2E, and real-device test with Cinderella → then scale subject-by-subject!

---

## APPENDIX B: DATA-ONLY SUBJECT ONBOARDING CHECKLIST

1. Obtain the exact official MOE Prep 1 textbook edition & official sample exam papers from the Cinderella folder.
2. Extract verbatim units, lessons, and page ranges → lock `curriculum.lock.json` (`sha256`) with human verification.
3. Build `glossary.json` (verbatim English/Arabic terms, confusables, `speech_ar`) and `skills.json` (including Grade 5/6 prerequisite KCs).
4. Author Atomic Cards + Compound Topic Maps (`OVERVIEW → PARTS → SYNTHESIS → BLIND_RECALL`) + 2 alternate explanations per card using this `CONSTITUTION.md` as system context.
5. Generate question banks (**parametric code-computed keys for Math/Physics**; validated distractor-tagged items for all subjects; `>= 12` variants/skill) and verified `exam/{examId}.json` blueprints.
6. Run TTS build pipeline (`-16 LUFS`, `HE-AAC v1 .m4a @ 24 kbps`) + human QA listen (`100%` coach & English-term clips, `20%` deep clips).
7. Pass all CI gates (Schema, BiDi, Atomicity, Zero-Scroll 4-viewport, Offline E2E) → Deploy!

---

## APPENDIX C: PERFORMANCE BENCHMARKS & CI ACCEPTANCE TARGETS (LOCKED)

All previously open choices are locked in the **Locked Performance Baseline** table at the top of this document. Every release MUST pass these quantitative performance benchmarks on throttled mobile profiles (`Moto G4 / 4× CPU slowdown`, `Slow 4G = 1.6 Mbps / 150ms RTT`, and `Airplane Mode`):

| Benchmark Category | Locked Production Target | Automated Verification Gate |
| :--- | :---: | :--- |
| **First Meaningful Paint (Slow 4G)** | `<= 1.5 sec` | Lighthouse CI mobile preset |
| **Cached Offline Launch to Interactive** | `<= 0.7 sec` | Playwright Airplane-Mode boot trace |
| **Tap (`pointerdown`) → Visual/SFX Feedback** | `<= 50 ms` | Playwright input-to-paint trace |
| **Adaptive Engine Compute (`BrainWorker`)** | `<= 10 ms` p95 | Worker timing assertion in unit/E2E tests |
| **Main-Thread Long Tasks During Lesson** | `0` tasks `> 50 ms` | `PerformanceObserver('longtask')` E2E gate |
| **Zero-Scroll Compliance** | `scrollHeight <= innerHeight` | Playwright 4-viewport (`320×568` to `412×915`) + `font-scale: 1.3` |
| **Core Shell Transfer Size** | `<= 230 KB` gzipped | Vite bundle-size CI gate (`JS <= 140 KB`, `CSS <= 15 KB`, `Fonts <= 70 KB`) |
| **Audio Pack Efficiency** | `<= 1.1 MB` / lesson | FFmpeg metadata gate (`HE-AAC v1 .m4a`, `24 kbps`, `-16 LUFS`) |
| **Self-Healing Recovery Time** | `<= 250 ms` card / `<= 1.5 s` reload | Fault-injection chaos suite (corrupt IDB + malformed SVG + worker kill) |
| **Color Contrast Compliance** | `>= 4.5:1` (AA) / `>= 7:1` body | Automated token contrast check across Light & Night modes |
