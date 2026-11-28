# Realtime patient interview

One Realtime session hears the student and speaks as the selected patient.
The Next.js server controls which case facts the patient can disclose.
An independent text model reviews the patient’s spoken transcript for grading.

## One voice exchange

1. The browser creates an interview with `POST /api/sessions` and sends its WebRTC offer to that session’s `connect` route.
   Next.js establishes the call and opens a sideband WebSocket for tool execution.
   The microphone and speaker use WebRTC, while the API key and full case stay on the server. [Server-side controls](https://developers.openai.com/api/docs/guides/voice-server-controls)
2. Realtime accepts spoken or typed input during the call.
   Input transcription runs alongside the conversation.
   After the service commits an utterance, the browser displays incremental captions and replaces them with the final transcription for the same item. [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription)
   The voice detector listens for the end of a thought, giving a student time to pause mid-question.
   Realtime classifies the original microphone item, with a short wait to filter empty captures.
   An independent transcription supplies the captions and receives vocabulary hints for the interview.
   While the patient is speaking, the server waits for recognized words before interrupting playback, or uses the committed audio if transcription explicitly fails.
   A capture that returns no words earns no student inquiry credit.
   The transcript distinguishes unanswered inputs from patient replies that began playing and were interrupted.
   With automatic replies disabled, the server requests a tool call for each committed student input.
   Realtime interprets the question, identifies conversational intent, and selects question topics and how specifically the student asked about them. [Realtime conversations](https://developers.openai.com/api/docs/guides/realtime-conversations)
3. The patient tool validates that interpretation, resolves follow-ups using earlier student questions and delivered patient responses, and applies the case’s rapport and disclosure rules.
   If classification fails twice, the server can use an available audio interpretation with the local case matcher.
   If only the automatic caption contains words, the patient asks for clarification and the export records the fallback.
   Its result gives the speaking model the permitted meanings, emotional disposition and conversational guidance for this turn.
   A listening signal such as “mm-hmm” can leave the floor with the student.
4. Realtime speaks in character, choosing its own phrasing from the permitted information and prior conversation.
   The server records its actual output transcript and tracks playback separately.
   The case also controls the opening exchange.

For example, Rudi Kappel can acknowledge smoking on the first question.
After a delivered acknowledgment, a neutral, specific follow-up can elicit his usual daily amount or smoking duration even early in the visit.
The patient can answer the part of the question that was asked. [Case and reveal rules](patient-data-and-scoring.md)

## Evidence and debrief

The evidence reviewer uses the Responses API and defaults to `gpt-4.1-mini`.
`OPENAI_EVIDENCE_MODEL` selects the reviewer and `OPENAI_REALTIME_MODEL` selects the voice model.
`OPENAI_TRANSCRIPTION_MODEL` selects the input transcriber, which defaults to `gpt-transcribe`.
Review can begin while the patient is speaking.
It uses the actual patient transcript, the student’s question, previously established history and the server’s permitted claims.
Each supported claim needs an exact quote that the server can locate in the transcript.
The reviewer also flags unsupported or contradictory statements.

Disclosure credit requires both supported evidence and completed playback, including confirmation that the browser detected returning audio.
A compound objective can earn partial credit across delivered turns.
For example, hearing the daily cigarette count earns evidence for quantity, and hearing the years smoked earns the remaining evidence for duration.
The debrief also records partial inquiry credit when a student asks appropriately and a fact stays guarded.
Interrupted replies earn no disclosure credit.
A provisional review identifies unresolved evidence for the learner.
The debrief displays the completed speech transcription as the student's question.
When the case engine used different wording, the debrief includes its interpretation alongside the transcript so recognition differences are visible.
If the model reading used to select case facts differs from both the transcript and the wording sent to the patient, the debrief labels that reading separately.
An unavailable transcription is shown as a gap.
Legacy sessions retain their original interpretations and grades.
The application did not store their original audio.

Ending the interview freezes the ledger for scoring and export.
The JSON record keeps permissions, patient wording, delivery, evidence, review status and grading inputs together.
The offline evaluator replays the saved evidence.
Latency is measured on the browser from detected end of student speech to the first audible patient sample.

## Local text practice

Choosing **Use text** starts a local interview with authored patient replies and the same case rules.
Text practice grades the facts in replies the browser confirms it displayed.
Typing into an active voice interview uses the Realtime conversation and speech reviewer.

## Code ownership

| Area | Responsibility |
|---|---|
| `src/client/`, `src/app/page.tsx` | Browser WebRTC, microphone, transcript and interview state |
| `src/server/`, `src/app/api/` | Realtime calls, session persistence, evidence review and export |
| `cases/`, `src/engine/` | Patient history, semantic topic validation, disclosure rules and local replies |
| `src/scoring/`, `scripts/evaluate.ts` | Case objectives, rubric, grading and offline replay |
| `src/components/`, `public/patient/` | Debrief and patient portraits |
| `src/shared/` | Types shared by browser and server (session snapshot, visible turn, grade) |
