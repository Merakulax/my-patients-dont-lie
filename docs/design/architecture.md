# Realtime patient interview

One `gpt-realtime-2.1` session listens to the student and speaks as the patient.
One server tool decides what the patient can say from the authored case. [OpenAI model reference](https://developers.openai.com/api/docs/models/gpt-realtime-2.1)

```text
Student microphone and speaker  ←── WebRTC audio ──→  gpt-realtime-2.1
                                                          ↕ function call
Next.js server                                    answer_patient(question)
                                                          ↕
                                                 Case and session ledger
```

## One exchange

1. The browser sends its WebRTC offer and case ID to `POST /api/session`.
   Next.js creates the call, attaches a sideband WebSocket for tool execution, and returns the SDP answer and session ID.
   The model gets speaking instructions while the API key and full case stay on the server. [Server-side controls](https://developers.openai.com/api/docs/guides/voice-server-controls)
2. Realtime accepts speech or typed input.
   With automatic replies disabled (`create_response: false`), the server requests a text-only response that forces the `answer_patient` function call for each committed student input. [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations)
3. The tool checks the case and returns approved wording and emotion.
   The server sends `function_call_output` with the original `call_id`, then requests audio with tools disabled.
   Realtime speaks the approved line verbatim in character, or the app displays it directly in text mode.
   The opening passes through the same gate. [Realtime function calling](https://developers.openai.com/api/docs/guides/realtime-mcp)

## The patient tool

`answer_patient({ question })` takes the student's words as understood by the model and returns `{ say, emotion }`.
It matches the question to case cues and delivered history, applies rapport and seeded reveal rules, and selects an authored answer, deflection or cue.
An explicit negative can be spoken when the case records it.
An unknown gets an uncertainty line.
The server validates and applies the call once per input item, so retries cannot raise rapport or reroll a fact.
A failed call offers a retry before any speech.

For Berger, “Do you smoke?” can yield “Now and then.”
A specific follow-up with enough rapport can release “Twenty a day, for thirty years.”
The amount enters the model’s context only when the tool approves it. [Case and reveal rules](patient-data-and-scoring.md)

## Evidence and debrief

Record the tool decision separately from delivery.
Credit a fact when the output transcript matches the approved line and playback completes, or when the browser confirms display in text mode.
Audit mismatches because generated audio can diverge from the approved wording.
On interruption, stop playback and discard stale results.
End freezes confirmed evidence for scoring.
Label the tool’s interpretation of a spoken question as a paraphrase. [Realtime interruptions](https://developers.openai.com/api/docs/guides/realtime-conversations)

Optional judging and simulations run outside the live interview.
Report median and p90 from end of student speech to first audible reply against the 1.5 s target.

## Code ownership

| Area | Responsibility |
|---|---|
| `src/voice/`, `src/client/` | Browser WebRTC, push-to-talk, playback, text fallback and UI state |
| `src/server/`, `src/app/api/` | Call setup, sideband events, session log, end and debrief routes |
| `cases/`, `src/engine/` | Private case data, patient tool and deterministic disclosure rules |
| `src/scoring/`, `src/sim/` | Debrief and repeatable validation against the same tool |
| `src/contract/`, `fixtures/` | Tool schema, session evidence, sample interview and debrief |
| `src/components/`, `src/avatar/` | Student screens and optional avatar driven by audio and emotion |
