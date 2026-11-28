# Decision log

Newest on top. Format: date, decision, short reason. Mark open questions as **open**.

| Date | Decision | Why / notes |
|---|---|---|
| 2026-11-28 | Use one `gpt-realtime-2.1` speech-to-speech session with a server-side patient tool. | Case lookup, fact checks and disclosure rules stay together on the server. |
| 2026-11-28 | Build the first spoken interview against the tool, then add debrief and validation. | The first milestone exercises the actual voice path. |
| 2026-11-28 | **Superseded**. Voice runs as a cascade (speech-to-text, gate + patient LLM, text-to-speech), not the speech-to-speech Realtime API. | Sören. Every reply has to pass the disclosure gate. |
| 2026-11-28 | **Superseded**. Build order: text chat, then speech out, then speech in, then avatar. | Sören: get the feel with speech first, before any image or video. |
| 2026-11-28 | One Next.js (App Router) + TypeScript app holds UI, API and engine. No separate backend. | Sören suggested Next.js; evaluation in the [architecture](../design/architecture.md). Latency sits in the model calls, not the framework. |
| 2026-11-28 | Latency target: 1.5 s or less from end of student speech to first patient audio. Every turn is timed. | Sören: as low as possible. Naturalness is the first judging criterion. |
| 2026-11-28 | Demo scope: one case working end to end, plus scoring and debrief if possible. The pitch is built around the demo. | Sören. Avelios wants a working patient, not a polished deck. |
| 2026-11-28 | Work is organised as GitHub issues that anyone can take, not fixed per-person tracks. The assignee is the lock. | Sören. Rules in [CONTRIBUTING.md](../../CONTRIBUTING.md), plan in [plan.md](../plan.md). |
| 2026-11-28 | **proposed** Avatar is rendered in the browser (3D model, lip sync from the audio, expression from the emotion state). No generated video. A hosted real-time avatar is only a stretch spike. | Answers the open avatar question below. Generated video cannot keep up with a conversation. See [code ownership](../design/architecture.md#code-ownership). |
| 2026-11-27 | Three separate ratings per fact: `clinical_weight` 1–3 (scoring), `difficulty` 1–4 (reveal model), `patient_relevance` low/medium/high (volunteering only). Renamed from `weight` and `share_importance`. | Sören: what the patient thinks matters or hides must not be mixed up with clinical importance (e.g. alcohol). |
| 2026-11-27 | Critical facts (clinical weight 3 or red flag) get no difficulty discount in the score. Missing a hidden critical fact costs in full. | Same reason. Non-critical hard facts still cost less when missed. |
| 2026-11-27 | Asking for the same fact again helps twice; from the fourth ask on each ask costs 0.05 rapport unless rapport was gained in between. | Sören: repeated questioning should cost rapport after a while. |
| 2026-11-27 | Hidden job fear in the Berger case has clinical weight 2. Symptom course stays level 2, answered straight. | Confirmed by Sören. |
| 2026-11-27 | **tentative** Red flags are always answered on a direct question. Other critical facts: open patients always, anxious patients once rapport is at their threshold, the others only on a specific question with rapport (Rule 2c). Replaces "critical and red-flag facts always come out on a direct question". | Sören is unsure; a question in the general direction may unlock it for some people. Check in play-testing. |
| 2026-11-27 | Critical facts get no difficulty discount at all, as demo default. | Sören: fine for the demo, not sure long term. |
| 2026-11-27 | Demo reveal rule: a specific question with rapport at or above the persona threshold always reveals a fact. Thresholds: open 0.4, neutral 0.5, anxious and proud 0.6, timid 0.7. | Agreed by Sören. Fair to students and makes runs reproducible. |
| 2026-11-27 | Rapport is modelled explicitly: start value per persona, fixed events that raise or lower it, logged per turn and fed into the communication score. | Rewards rapport approaches even when a roll fails. See disclosure-difficulty-evidence.md section 4. |
| 2026-11-27 | New per-fact field `share_importance` (low/medium/high). Affects volunteering only, never answers to direct questions. Critical and red-flag facts always come out on a direct question. | Patients leave out what they think is unimportant (Foley 2019); keeps scoring fair. |
| 2026-11-27 | Name and age are a scored level 1 identification fact (weight 1). Sex is shown on screen. | Identification is the first item of a standard history. |
| 2026-11-27 | **Superseded**. Use OpenAI for LLM, speech-to-text and text-to-speech. | The team has an OpenAI API key. |
| 2026-11-27 | Patient follows a deterministic case profile (condition, symptoms, history, personality). It may withhold or play down facts, but stays consistent. | Reliability is what makes it usable for training. |
| 2026-11-27 | Case profiles are AI-generated, covering 1 to 2 medical areas for the demo. | Keeps scope realistic for the hackathon. |
| 2026-11-27 | Student talks by voice, with no pre-briefing at first, and ends the talk with a button. The transcript is evaluated. | Closest to a real history-taking exam. |
| 2026-11-27 | Main score is information coverage against the profile, plus time. Tone, empathy and efficiency are secondary. No ranking between students. | Coverage is objective and checkable against the ledger. |
| 2026-11-27 | Avatar with facial expressions stays in scope. | Emotion is part of the patient realism. |
| 2026-11-27 | **open** Written findings step after the talk. | Optional, see design doc section 3.6. |
| 2026-11-27 | **open** Avatar tech: browser 3D avatar (e.g. TalkingHead.js) vs hosted photoreal service. | OpenAI has no avatar. |
| 2026-11-27 | **open** How much of the feedback/debrief part to build. | May be too much for the time available. |
