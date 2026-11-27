# Architecture: stack, folders, turn contract, latency

HackaTUM · Avelios VIP challenge · v1, 28 Nov 2026

This is the technical frame every issue builds on. The patient behaviour itself (facts, reveal rules, scoring) is in [patient-data-and-scoring.md](patient-data-and-scoring.md). Work order and issue list are in [../plan.md](../plan.md).

**TL;DR**
- One **Next.js (App Router) + TypeScript** app. Browser UI, API routes and the patient engine live in one repo and one process. No second backend.
- **Cascade**: speech-to-text, then gate + patient LLM, then text-to-speech. Every reply passes the disclosure gate, which the Realtime speech-to-speech API cannot guarantee.
- Order of build: **text chat, then speech out, then speech in, then avatar**. Each step is usable on its own.
- Three code areas with separate folders: **engine**, **voice**, **UI**. They only meet at a small **contract** that is frozen early.
- Latency target: **1.5 s or less** from the end of the student's speech to the first patient audio. Every turn is timed from the first prototype on.

---

## 1. Stack

| Part | Choice | Why |
|---|---|---|
| App | Next.js (App Router), TypeScript, React | One language and one repo for UI, API and engine. No network hop between API and engine. The stack coding models know best, which helps the UI track |
| Styling | Tailwind CSS, own small set of primitives in `src/components/ui/` | Fast, consistent, no extra tooling |
| Validation | zod | Case files, API payloads and LLM structured outputs share one schema source |
| Tests | Vitest | Engine rules and scoring are pure functions and need unit tests |
| LLM, STT, TTS | OpenAI, official `openai` npm package | Team key. Model names come from env vars, never hard-coded |
| State | In-memory session store on the server, plus one JSON file per session in `data/sessions/` | No database. Logs are needed for scoring, replay and the simulation metrics |
| Run | `npm run dev` or `next start` on a laptop at the demo table | No serverless, so in-memory state and streaming just work |

### Is Next.js right for low latency?

Yes. Almost all the delay is in the three model calls, and the framework adds a few milliseconds. What matters is that every stage streams, and Next.js route handlers on the Node runtime can stream responses. Points to respect:

- Use the **Node runtime** for API routes, not Edge, and run one long-lived process. The session store is a singleton on `globalThis` so hot reload does not wipe it.
- Next.js route handlers have no WebSocket server. We don't need one: the turn reply streams over **server-sent events**, and streaming speech-to-text can go from the browser straight to OpenAI with a short-lived token minted by our API.
- The OpenAI key never reaches the browser.

A separate Python backend was considered and dropped: it adds a second deploy, a second language and a network hop, for no latency gain.

### Model roles (env vars)

| Env var | Role | Needs |
|---|---|---|
| `MODEL_GATE` | Classifies the student turn (ask levels, rapport events) | Small and fast, structured output, temperature 0 |
| `MODEL_PATIENT` | Writes the patient reply | Fast first token, streaming, good at staying in character |
| `MODEL_CHECK` | Marks which unlocked facts the reply actually said | Small and fast, runs after the reply, off the critical path |
| `MODEL_JUDGE` | Scoring evidence and communication | Quality over speed, runs once after the session |
| `MODEL_STT`, `MODEL_TTS`, `TTS_VOICE` | Speech in and out | Streaming. TTS must accept a style instruction for emotion |
| `MODEL_SIM_STUDENT` | Simulated students | Cheap |

Pick the concrete models when building and check the current OpenAI docs first, because names and options change. Keys are capped, so use the small models while developing.

---

## 2. Folders and who owns them

Parallel issues must not touch the same files. Every issue lists the files it owns. Route and page files stay **thin**: they import and compose, the logic lives in the owned folders.

```
cases/                      case JSON files
fixtures/                   sample session log and sample debrief (for UI and scoring work)
docs/                       markdown, goes straight to main
src/contract/               shared types and zod schemas          FROZEN after the contract issue
src/server/                 session store, OpenAI client, timing helper
src/engine/                 gate, rules, rolls, rapport, checklist, patient reply, emotion
src/scoring/                coverage, efficiency, judge, debrief assembly
src/sim/                    simulated students, metrics, report
src/voice/                  browser mic, speech-to-text client, speech playback queue
src/client/                 useInterview hook (session state and reply stream)
src/avatar/                 avatar rendering, lip sync, expressions
src/components/ui/          design primitives
src/components/interview/   interview screen parts
src/components/debrief/     debrief screen parts
src/app/                    routes and pages (thin)
  page.tsx                          start screen
  interview/page.tsx                interview screen
  debrief/[sessionId]/page.tsx      debrief screen
  dev/                              internal pages (latency, validation results)
  api/session/route.ts              POST  start a session
  api/session/[id]/turn/route.ts    POST  one student turn, SSE reply
  api/session/[id]/end/route.ts     POST  end and score
  api/session/[id]/debrief/route.ts GET   debrief JSON
  api/stt/                          speech-to-text token or upload
  api/tts/route.ts                  POST  text to audio stream
```

Changing anything in `src/contract/` or `fixtures/` after the freeze needs a PR labelled `contract change` that both developers approve, because every track depends on it.

---

## 3. The contract

The contract issue turns this section into code. Field names can still be adjusted there. After that PR merges they are frozen.

### 3.1 Turn interface (browser to server)

```ts
// POST /api/session
type StartRequest  = { caseId: string; seed?: number };
type StartResponse = {
  sessionId: string;
  setting: string;                    // shown to the student
  patient: { sex: "male" | "female"; ageRange: string };   // no name: asking for it is scored
  opening: { text: string; emotion: Emotion };             // patient's first line
  timeBudgetS: number;
};

// POST /api/session/:id/turn      body: TurnRequest      response: text/event-stream of TurnEvent
type TurnRequest = { text: string; inputMode: "voice" | "text"; speechEndedAtMs?: number };

type Emotion = {
  label: "neutral" | "anxious" | "fear" | "sad" | "relieved" | "irritated" | "embarrassed";
  intensity: number;                  // 0..1
};

type TurnEvent =
  | { type: "meta";  turnId: number; emotion: Emotion }   // always first, before any text
  | { type: "delta"; text: string }                       // streamed reply text
  | { type: "done";  turnId: number; text: string; timings: Timings; debug?: TurnDebug }
  | { type: "error"; message: string };

type Timings = { gateMs: number; firstTokenMs: number; totalMs: number };   // server side, per turn

// Only sent when DEBUG_PANEL=1. Never in a normal session: it would leak hidden facts.
type TurnDebug = {
  rapport: number;
  asks: { factId: string; askLevel: "open" | "direct" | "specific" }[];
  unlocked: string[]; revealed: string[]; deflected: string[];
};

// POST /api/session/:id/end        body: { writtenFindings?: string }   response: { ok: true }
// GET  /api/session/:id/debrief    response: Debrief
```

`meta` comes first so the voice style and the avatar expression are known before the first word is spoken.

### 3.2 Engine interface (server side)

```ts
interface PatientEngine {
  start(caseFile: CaseFile, opts: { seed: number }): Promise<SessionState>;
  turn(state: SessionState, req: TurnRequest, emit: (e: TurnEvent) => void): Promise<SessionState>;
}
```

Two implementations: a **mock** (canned Berger replies, no LLM, instant) and the **real** engine. `PATIENT_ENGINE=mock|real` selects one. Voice and UI work start against the mock on day one and switch with one env var.

### 3.3 Case file

The schema in [patient-data-and-scoring.md section 2.1](patient-data-and-scoring.md) as a zod schema, `CaseFile`. Case JSON lives in `cases/`.

### 3.4 Session log

One JSON per session, `data/sessions/<sessionId>.json` (git-ignored). It is the single source for scoring, replay and the simulation metrics.

```ts
type SessionLog = {
  sessionId: string; caseId: string; seed: number;
  startedAt: string; endedAt?: string;
  turns: {
    turnId: number; role: "student" | "patient"; text: string;
    tStartS: number; tEndS: number;              // seconds since session start
    // student turns:
    asks?: { factId: string; askLevel: "open" | "direct" | "specific" }[];
    rapportEvents?: { event: string; delta: number }[];
    rapportAfter?: number;
    // patient turns:
    emotion?: Emotion;
    unlocked?: string[]; revealed?: string[]; deflected?: string[]; cuesSaid?: string[];
    timings?: Timings;
  }[];
  checklist: Record<string, {                     // key: fact id
    status: "locked" | "unlocked" | "revealed" | "deflected";
    revealedTurn?: number; timestampS?: number; triggeringStudentTurn?: number;
    askLevel?: "none" | "open" | "direct" | "specific";
    timesAsked: number; deflectedCount: number; rapportAtAsk?: number;
  }>;
  writtenFindings?: string;
};
```

### 3.5 Debrief

```ts
type Outcome = "found" | "found_after_probe" | "volunteered_followed_up" | "asked_specific_low_rapport"
             | "volunteered_not_followed" | "deflection_accepted" | "asked_direct_failed" | "missed";
type Group = "presenting_complaint" | "red_flags" | "background" | "social" | "ice";

type Debrief = {
  sessionId: string; caseId: string; durationS: number;
  realStory: { diagnosis: string; hiddenConcern?: string };
  overall: number; coverage: number;                         // 0..1
  byGroup: Record<Group, { coverage: number; found: number; total: number }>;
  criticalMissed: string[];                                  // fact ids, drives the banner
  rows: {
    factId: string; group: Group; label: string;             // label = clinical truth
    clinicalWeight: 1 | 2 | 3; difficulty: 1 | 2 | 3 | 4; critical: boolean;
    outcome: Outcome; credit: number; deepFind: boolean;
    revealedTurn?: number; timestampS?: number;
    studentQuote?: string; patientQuote?: string;            // verbatim from the transcript
    deflection?: string; debriefHint: string;
  }[];
  efficiency: { score: number; questions: number; useful: number; redundant: number; timeToFirstCriticalS?: number };
  communication: null | { score: number; dimensions: { name: string; score: number; quote?: string; comment: string }[] };
  recall: null | { score: number; heardNotWritten: string[] };
  timeline: { turnId: number; tS: number; role: "student" | "patient"; text: string;
              revealed: string[]; emotion?: Emotion; rapport?: number }[];
};
```

`fixtures/session-log.sample.json` and `fixtures/debrief.sample.json` hold one realistic Berger session in these shapes. The debrief UI and the scoring code are both built against them, so neither waits for the engine.

---

## 4. Voice pipeline and latency

```
mic ─▶ speech-to-text ─▶ POST /turn ─▶ gate ─▶ rules + rolls (code) ─▶ patient LLM (stream)
                                                                            │ sentence by sentence
speaker ◀── playback queue ◀── text-to-speech (stream) ◀───────────────────┘
                                   after the reply: reveal check, log write   (off the critical path)
```

**Target:** 1.5 s or less from end of student speech to first patient audio, 1.0 s as stretch. Rough budget, to be replaced by measurements: transcript final 300 ms, gate 400 ms, first sentence from the patient LLM 500 ms, first audio from TTS 300 ms.

How we get there:
1. **Stream every stage.** Speech-to-text runs while the student talks, so the transcript is ready when they stop. The patient reply streams, and TTS starts on the **first finished sentence**, not the whole reply.
2. **Short replies.** Patients answer in one to three sentences. That is realistic and it is the cheapest latency win.
3. **Small model for the gate**, structured output, temperature 0. The gate is the only extra hop the cascade costs us, so it must be fast.
4. **Stable prompt prefix** (persona, rules, revealed facts in a fixed order) so prompt caching applies.
5. **Nothing after the reply blocks the next turn.** The reveal check and log write run in the background but must finish before the next gate call uses the checklist.
6. **Barge-in.** When the student starts speaking, playback stops at once.
7. **Measure from the first prototype.** Each turn logs `Timings`. The browser adds `speechEndedAtMs` to first-audio time for the end-to-end number. A dev page shows median and p90.

Fallbacks for the loud demo room: headset mic, push-to-talk, and the text input always works.

---

## 5. Text to video? Our view

Start with speech only, as decided. For the face there are three options:

| Option | Latency | Risk | Verdict |
|---|---|---|---|
| **Generated video from text** (video models) | Seconds to minutes per clip, cannot stream | High cost, not interactive | No. It breaks the conversation, which is the main judging criterion |
| **Hosted real-time avatar** (photoreal talking head streamed over WebRTC) | Adds roughly 0.5 to 2 s on top of TTS | Second vendor, second key, network at the venue | Optional spike only, behind the same interface, if everything else is done |
| **Browser-rendered 3D avatar** driven by our audio and the `emotion` field | Adds nothing: rendering is local, lips follow the audio already playing | Looks stylised, needs a rigged model with visemes | **Yes.** This is the plan |

The avatar listens to two things the pipeline already produces: the audio stream (lip sync) and `emotion` from the `meta` event (facial expression). It can be added or removed without touching the engine or the voice code. Avelios lists the avatar as nice to have and judges naturalness first, so voice quality and latency come before the avatar.
