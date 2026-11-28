# My Patients Don't Lie

A voice patient for medical students practising history-taking at HackaTUM 2026.
Students interview a simulated patient, follow up on what they hear, and get feedback against a fixed case.

**Voice.** One OpenAI `gpt-realtime-2.1` session listens to the student and speaks as Thomas in its own words.

**Patient information.** Before the patient answers, a server tool checks the case, rapport and disclosure rules.
Realtime identifies what the student is asking about, and the tool releases the facts or cues Thomas can share on that turn.
For example, he can admit to smoking while keeping the amount private.

**Feedback.** The debrief shows which facts the student elicited, which clues they followed, and what they could ask next.

Start with the [architecture](docs/design/architecture.md) and [build plan](docs/plan.md).
The [case and scoring design](docs/design/patient-data-and-scoring.md) contains the Berger case, reveal rules and scoring weights.

## Run the prototype

Use Node.js 22.12 or newer and install the dependencies with `npm ci`.
Set `OPENAI_API_KEY` in `.env.local` or the server environment to enable live voice.
An existing `.env` also works.
Run `npm run dev` and open [the consultation room](http://127.0.0.1:3000).

Choose **Start voice interview**, allow microphone access, and speak when Thomas finishes or interrupt him naturally.
For a laptop microphone at a busy event, select **Crowded room** before starting.
Let nearby conversation continue during the room check, then say the displayed phrase at your normal distance and volume.
The check runs locally before the call connects.
Chrome uses echo cancellation and native noise suppression with automatic gain disabled so the app can compare the levels of your voice and the room.
When the levels are distinct, speak normally to interrupt Thomas.
If a louder group arrives during the call, choose **Switch to hold to speak**.
If the check cannot distinguish the levels, hold **Hold to speak** while asking a question and release it when finished.
The button also works with Space or Enter while focused.
Another person speaking as loudly into the same microphone can still be picked up while it is open.

Standard voice mode runs RNNoise in the browser to reduce fan noise and keyboard sounds before sending microphone audio to Realtime.
It keeps echo cancellation and automatic microphone gain enabled where supported, and streams continuously so quiet words and the start of an interruption can reach the transcriber.
The filter loads from the app and falls back to the browser’s microphone processing if unavailable.
You can mute the microphone or type a question during a voice call.
After a pause, captions appear as the transcriber processes your speech and settle into a final transcript.
Thomas listens to the microphone audio directly.
If his reading differs from a final caption, expand **What Thomas heard** to see which words guided the reply.
**Use text** starts local practice with the same case and authored replies.
It works without an API key or microphone.
**End interview** closes the call and opens the debrief.

The prototype assigns the documented Thomas Berger case to every interview and creates a fresh disclosure seed.
Four portraits of the same fictional patient express concern, guardedness, relief and a neutral listening posture.
Speech goes over WebRTC to OpenAI and the private case engine runs on the Next.js server.
The default model is `gpt-realtime-2.1`.
Set `OPENAI_REALTIME_MODEL` to select another compatible Realtime model available to your project.
Input speech transcription defaults to `gpt-transcribe` and can be configured with `OPENAI_TRANSCRIPTION_MODEL`.
An independent evidence reviewer uses `gpt-4.1-mini` by default.
Set `OPENAI_EVIDENCE_MODEL` to select an alternative that supports structured outputs through the Responses API.

## Session evidence

**Export session** downloads the frozen JSON record, including the case identifier, seed, student transcripts, the questions Thomas understood, permitted facts, patient transcript, delivery results, timings and grades.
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
The debrief quotes the final automatic speech transcript and shows what Thomas understood when the wording differs.
If a transcript is missing, the debrief labels the gap and identifies any available interpretation separately.
Earlier interviews only saved model interpretations for student speech.
Their original microphone audio is unavailable for transcription.
For a completed voice reply, the reviewer identifies the claims Thomas actually made and cites his words from the audio transcript.
The server verifies that each quote appears in the transcript and ties it to a case objective.
For example, “twenty a day” supports the amount he smokes, while the duration needs its own evidence.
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
Mix “Hello Mr. Berger, are you allergic to any medicines?” over the conversation at 12 seconds with the foreground and calibration voices about 12 dB louder than the background, then leave silence through 22 seconds.
Set `ROUNDS_EXPECTED_QUESTION` if using different words in this timed replay.
Set `ROUNDS_TEST_URL` to test a running instance.
