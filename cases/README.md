# Cases

Each JSON file holds a version of a fictional patient.
The engine, scoring, voice prompts and name plate read from that file.
To offer a patient in the waiting room, add a public catalog entry in `src/components/start/cases.ts` and four expression portraits in `public/patient/`.

A session picks its case by `case_id`.
`POST /api/sessions` takes an optional `caseId` and defaults to Rudi Kappel (`gp-001`).
The earlier `cardio-001-berger` version remains available for saved interviews and grading replays.
Set `DEFAULT_CASE_ID` to change the default and `CASES_DIR` to read cases from another folder.

Check every file before you commit:

```
npm run validate:cases
```

CI runs the same check.
The loader refuses a case with errors.

## Top level

| Field | Meaning |
| --- | --- |
| `case_id` | Unique id. Stored in the session as `profile`. |
| `grading_id` | Short name used in the `gradingVersion` of an export. |
| `demographics` | `name`, `age`, `sex` (`male` or `female`), `occupation`. Name and age fill the name plate once the patient has said them. |
| `persona.rapport_start`, `persona.rapport_threshold` | Rapport at the start, and the rapport a specific question needs to open a guarded fact. |
| `persona.emotion_start` | `emotion` sets the face and tone of the short opening: `anxious` → guarded, `uneasy` or `calm` → neutral, `worried` → concerned, or one of `neutral`, `guarded`, `concerned`, `relieved`. Any other value opens neutral. |
| `persona.opening_facts` | Fact ids the patient volunteers with the opening line. An invitation to tell the story also asks for these. |
| `persona.address_cue` | Pattern for how a student addresses the patient by name, for example `mr\.? berger`. Counts towards the introduction. |
| `persona.cue_subjects` | For each emotional cue, the words that name its subject. When an empathic remark names a subject, it only counts for that cue. Checked in order, first match decides. |
| `persona.voice` | `name` is the Realtime voice. `role`, `speaker` and `opening_guidance` are the sentences that describe the patient to the voice model. Optional `short_opening_guidance` replaces `opening_guidance` for the short opening (the default, see `PATIENT_OPENING` in `.env.example`); the patient then says two short sentences with `opening_line` as a tone example. Name every part of the `persona.opening_facts` in it, because the speech audit only credits a fact when its whole meaning is said. `public_context` is what the evidence reviewer may know. `transcription_keywords` help the speech recognition. |
| `opening_line` | What the patient says first. |
| `time_budget_s` | Time budget of the full interview. |
| `quick` | Optional. `time_budget_s` and `fact_ids` of the short interview. |

## Facts

| Field | Meaning |
| --- | --- |
| `id` | Unique id. |
| `topic` | The name the voice classifier uses for this subject. One fact per topic. `presenting_story`, `previous_subject` and `other` are reserved. The topics `identity`, `patient_explanation`, `worries`, `goals`, `quality` have a built-in meaning: identity fills the name plate (part 1 is the name, part 2 the age), the next three earn rapport when asked, and quality accepts "describe it". |
| `clinical_weight` | 1 to 3. |
| `difficulty` | 1 to 4. Levels 3 and 4 are guarded. Level 4 opens only for a specific question with enough rapport. |
| `patient_relevance` | `low`, `medium` or `high`. |
| `truth` | The fact as the examiner would write it. |
| `parts` | Optional. The separate claims a voice answer has to contain for full credit. Without it the truth is one claim. |
| `patient_says` | The typed answer. |
| `complete_wording` | Optional. Replaces `patient_says` when that line leaves out part of the truth. |
| `revealed_meaning` | Optional. What the voice model is allowed to say when the fact is revealed. Defaults to `truth`. |
| `cues.direct`, `cues.specific` | Patterns that recognise a typed question about this fact, in lower case. |
| `cues.exclude`, `cues.exclude_unless` | Optional. A question that matches `exclude` is not about this fact, unless it also matches `exclude_unless`. |
| `deflection` | The guarded answer, or `null`. Only for difficulty 3 and 4. |
| `guarded_meaning` | Optional. What the voice model may convey while the fact stays guarded. |
| `guarded_wording` | Optional. Typed guarded answers that rotate, as one list or as `specific` and `other` lists by question level. |
| `voice_guidance` | Optional. An extra sentence for the voice model whenever this fact is in play. |
| `emotional_cue` | `null`, or `text` the patient adds, `fires_on` (the fact whose reveal triggers it), `meaning` for the voice model and `acknowledged_reply` for when the student responds with empathy. |
| `rule` | Optional. See below. |
| `quiz` | Optional. A recall question for the quiz after the interview: `question`, the right `answer` and three `wrong` answers that are false for this patient. It is asked only once the student has heard the fact, so it may name what the fact is about. |

## Rules

A rule names a behaviour that lives in code. A fact opts in with `"rule": "<name>"`, and each rule belongs to one fact per case.

| Rule | Behaviour |
| --- | --- |
| `smoking_quantity_gate` | A general smoking question only gets an acknowledgment. A question about amount or duration opens the fact. Needs `guarded_wording` by level, `frequency_meaning` and `restatements`. The voice evidence check expects twenty a day for thirty years. |
| `protected_work_concern` | A worry about work. It never opens for a follow-up like "how so?", and a question about what the illness means for work counts as a specific question about it. |
| `lifestyle_habits` | Voice evidence for diet and exercise is checked passage by passage: fast food on shifts, and no regular exercise. |

The evidence checks of `smoking_quantity_gate` and `lifestyle_habits` still contain the values of the first case. A case with different numbers needs those checks extended first.

## One opening, three histories

Ask each patient “What brought you in today?”
These excerpts from the typed answers offer different next questions.

| Patient | What the student hears | A follow-up to try |
| --- | --- | --- |
| Iman Addo, 24 | “We'd barely got through the first tune at rehearsal when I had to put my fiddle down.” | “What were you doing just before the wheeze?” |
| Helga Martens, 74 | “I reached up to peg out a sheet and the whole yard went round.” | “Do you get it when you turn over in bed?” |
| Leon Imai, 37 | “I was reading to my daughter when the words slipped out of view. The headache came after.” | “Is the change visible with either eye covered?” |

The histories draw on patient information for [asthma](https://www.nhs.uk/conditions/asthma/), [positional vertigo](https://www.stgeorges.nhs.uk/service/therapies/neurology-vestibular-physiotherapy-outpatients/benign-paroxysmal-positional-vertigo-bppv/) and [migraine](https://www.nhs.uk/conditions/migraine/).
