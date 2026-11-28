# My Patients Don't Lie

A patient interview simulator for medical students practising history-taking at HackaTUM 2026.
Students interview a simulated patient, follow up on what they hear, and get feedback against a fixed case.

**Voice.** One OpenAI `gpt-realtime-2.1` session listens to the student and speaks as the selected patient in its own words.

**Patient information.** Before the patient answers, a server tool checks the case, rapport and disclosure rules.
Realtime identifies what the student is asking about, and the tool releases the facts or cues the patient can share on that turn.
For example, Rudi can admit to smoking while keeping the amount private.

**Feedback.** The debrief shows which facts the student elicited, which clues they followed, and what they could ask next.

Start with the [architecture](docs/design/architecture.md) and [build plan](docs/plan.md).
The [case and scoring design](docs/design/patient-data-and-scoring.md) describes Rudi Kappel’s cardiology case, reveal rules and scoring weights.

## Run the prototype

Use Node.js 22.12 or newer and install the dependencies with `npm ci`.
Set `OPENAI_API_KEY` in `.env.local` or the server environment to enable live voice.
An existing `.env` also works.
Run `npm run dev` and open [the consultation room](http://127.0.0.1:3000).

Select a patient, then choose **Start interview** and allow microphone access.
Every new voice interview starts in **Hold Space to speak** mode, with the microphone closed.
Hold Space to ask a question or interrupt the patient, then release it as soon as you finish.
On a touch screen, press and hold **Hold to speak**.
Space types normally in the question field and keeps its usual action on other buttons.
The microphone closes if the interview tab loses focus.

To speak without holding a key, choose **Hands-free** under **Voice control** before starting.
This mode runs RNNoise in the browser to reduce fan noise and keyboard sounds while keeping echo cancellation and automatic gain where supported.
If the filter is unavailable, the app uses the browser’s microphone processing.
For hands-free use on a laptop in a busy room, choose **Hands-free with room check**.
Let nearby conversation continue during the room check, then say the displayed phrase at your normal distance and volume.
The check runs locally before connecting and falls back to hold-to-speak when your voice and the surrounding voices have similar levels.
Both hands-free modes offer **Switch to hold to speak** during the call, and **Switch to hands-free** opens the microphone again.
While the patient is answering, a phrase, a one-word question such as “Why?” or an explicit “wait”, “stop”, “no”, “sorry” or “actually” interrupts the reply.
A lone acknowledgement such as “yeah” or a misheard fragment stays in the transcript without stopping or repeating the answer.
While the microphone is open, another person speaking as loudly into it can still be picked up.
You can also type a question during any call.
After a pause, captions appear as the transcriber processes your speech and settle into a final transcript.
The patient listens to the microphone audio directly.
If the interpretation differs from a final caption, expand **What the patient heard** to see which words guided the reply.
Opening the app with `?text` adds a **Use text** button that starts local practice with the same case and authored replies.
It works without an API key or microphone.
**End interview** closes the call and opens the debrief.

The waiting room has four fictional patients, each with a distinct history, voice and four portrait expressions.
Each interview starts with a fresh disclosure seed.
Speech goes over WebRTC to OpenAI and the private case engine runs on the Next.js server.
The default model is `gpt-realtime-2.1`.
Set `OPENAI_REALTIME_MODEL` to select another compatible Realtime model available to your project.
Input speech transcription defaults to `gpt-transcribe` and can be configured with `OPENAI_TRANSCRIPTION_MODEL`.
An independent evidence reviewer uses `gpt-4.1-mini` by default.
Set `OPENAI_EVIDENCE_MODEL` to select an alternative that supports structured outputs through the Responses API.

## Session evidence

**Export session** downloads the frozen JSON record, including the case identifier, seed, student transcripts, the questions the patient understood, permitted facts, patient transcript, delivery results, timings and grades.
Voice records also include the evidence reviewer’s model, review status and supporting quotes.
To replay the grading offline, run `npm run --silent evaluate -- /path/to/session.json`.
It recomputes the report from the frozen turns and their saved evidence without making another model call.
Each session is also saved as a private JSON file in `.data/sessions/`.
Set `SESSION_DATA_DIR` to choose a persistent storage directory.
Set `ROUNDS_DEBUG=1` to serve each turn's decision and timings at `/api/sessions/:id/debug`; this view contains locked facts and must never be on in a real session.
The local app runs in one long-lived Node.js process to keep the Realtime sideband attached.
The app stores text evidence without saving raw audio.

Clinical coverage uses the case weights and documented partial credit for inquiry.
The debrief separately shows confirmed disclosure, missed critical findings, efficiency, communication and topical continuity.
Communication and coherence are English-language training heuristics.
The debrief quotes the final automatic speech transcript and shows what the patient understood when the wording differs.
If a transcript is missing, the debrief labels the gap and identifies any available interpretation separately.
Earlier interviews only saved model interpretations for student speech.
Their original microphone audio is unavailable for transcription.
For a completed voice reply, the reviewer identifies the claims the patient made and cites their words from the audio transcript.
The server verifies that each quote appears in the transcript and ties it to a case objective.
For example, “twenty a day” supports the amount Rudi smokes, while the duration needs its own evidence.
An interrupted reply stays in the record and earns no disclosure credit.
A provisional debrief flags unresolved evidence, including unavailable reviews or speech that departed from the permitted case details.
In local text practice the browser confirms display of the authored reply.
Timing runs from the browser's end-of-speech event to its first non-silent patient audio sample.
Voice activity detection precedes that measurement.

## Verification

Run `npm test`, `npm run typecheck` and `npm run build`.
Run `npx playwright install chromium` once, then `npm run test:e2e` for the browser checks.
For an installed Google Chrome browser, set `ROUNDS_CHROME=chrome`.
The same commands run in CI on every pull request.

To include the paid live test, set `ROUNDS_TEST_WAV` to a local WAV recording of an English question about medicine allergies.
The test feeds the clip into a synthetic microphone, opens a real WebRTC call, and checks the patient tool, returned audio and exported evaluation.
It plays the question in quiet and repeats it over simulated fan noise and key taps during a patient reply.
Set `ROUNDS_BACKGROUND_WAV` as well to run the crowded-room replay with your own recording of background voices.
This replay sets the foreground question 12 dB above the background and checks that the patient finishes through chatter before the spoken interruption.
For the Chrome capture regression, set `ROUNDS_NATIVE_REPLAY_WAV` to a mono 48 kHz PCM WAV with room chatter from 0 to 5.7 seconds, a calibration phrase at 2.65 seconds, and nearby conversation from 8 to 19 seconds.
Mix “Hello Mr. Kappel, are you allergic to any medicines?” over the conversation at 12 seconds with the foreground and calibration voices about 12 dB louder than the background, then leave silence through 22 seconds.
Set `ROUNDS_EXPECTED_QUESTION` if using different words in this timed replay.
Set `ROUNDS_TEST_URL` to test a running instance.
