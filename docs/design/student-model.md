# Student model and tailored lessons

Status: proposal, 2026-11-28. Splits [#69](https://github.com/Merakulax/my-patients-dont-lie/issues/69) into small build steps. The issue list is at the end.

## What we show in the demo

One student. The app remembers how good that student is at six history-taking skills. Before a session it offers the patient that trains the weakest skills at a fair difficulty. After a session it shows how each skill moved and why, and offers the next patient.

It is a demo. Everything here is computed from the report the scoring code already produces (`evaluate()` in `src/scoring/index.ts`). There is no new LLM call, no account, no database.

## The flow

1. **Start screen.** One recommended lesson with a "why this patient" line, the student's six skill levels, other lessons to pick instead, and a choice of tips now or tips later. [Mock, desktop](student-model/start-1280.png) · [phone](student-model/start-390.png)
2. **Sound check pop-up.** Opens after "Start this lesson". Shows the tips (if chosen), the microphone test, and the voice or text start buttons. [Mock, desktop](student-model/sound-check-1280.png) · [phone](student-model/sound-check-390.png)
3. **Interview.** Unchanged.
4. **Quiz.** Optional, built in #62. Not part of this plan.
5. **Results.** Three rings for this session, six skill bars with the change and its reasons, the next lesson, then the findings grouped by skill instead of one long list. [Mock, desktop](student-model/results-1280.png) · [phone](student-model/results-390.png)

The mocks are static HTML in [`student-model/mock/`](student-model/mock/). They load the real `src/app/globals.css`, so the existing classes look exactly like the app. New classes start with `sm-` and live in `mock/mock.css`. Copy them into `globals.css` when you build a component.

## The six skills

Four skills come from which findings the student uncovered, two from how they talked. All inputs are fields of the report (`Grade` in `src/shared/session.ts`).

| Skill id (code only) | Name shown | Explanation shown on hover | Evidence for one session (0 to 100) |
|---|---|---|---|
| `complaint` | Exploring the complaint | How fully you worked out the main problem: when it started, what brings it on, how it feels. | Facts with category `chief_complaint`, `hpi`, `associated`, `negative` |
| `red_flags` | Warning signs | Whether you asked about the signs that would make this urgent. | Facts with category `red_flag` |
| `background` | Background and risks | Past illnesses, medicines, allergies, family, work and habits. | Facts with category `pmh`, `meds`, `allergies`, `family`, `social`, `identification` |
| `perspective` | Patient's perspective | What the patient thinks is wrong, what worries them and what they hope for. | Facts with category `ice` |
| `rapport` | Building trust | How you opened, the words you chose and how you reacted when the patient showed emotion. | Dimensions `Opening`, `Lay language`, `Responding to emotional clues` |
| `structure` | Structure and focus | Going from open to focused questions, avoiding repeats and closing with a summary. | Dimensions `Open to focused questions`, `Closing summary`, and `report.efficiency` |

The skill ids are for code and stored data only. The student only ever sees the "Name shown" column, and wherever a skill name appears it carries its explanation: a small info button beside the name that shows the sentence on hover and on keyboard focus, and on tap on a phone. Names and explanations live in one place, the `SKILLS` list in `src/student/model.ts`, so they can be reworded without touching any screen.

The same goes for the three rings and for status chips such as "Deflection accepted": each gets a one-sentence explanation in the same way.

- **Fact skills:** `100 * sum(points) / sum(weight)` over `report.facts` in those categories. This is the same formula as `report.groups`, only with our grouping. `report.facts` already contains only the facts in scope, so a quick case works unchanged.
- **Dimension skills:** each dimension counts as `(score - 1) / 4 * 100`. Take the mean of the listed dimensions that exist in `report.dimensions`. For `structure`, `report.efficiency` is a third value in the mean.
- **No evidence:** if a fact skill has no facts in this session (for example a quick case without ICE facts), the evidence is `null` and the level does not move. The results page says "Not practised this session".
- **Too short to judge:** if `report.metrics.questions < 3`, no skill moves. A cancelled or accidental session must not ruin the model.

## Levels and the update rule

Each skill has a level from 0 to 100. A new student starts at 50 everywhere.

```
after = round(before + 0.3 * (evidence - before))
```

One session moves a level 30% of the way towards what the student just showed. Good sessions pull it up, weak ones pull it down, and no single session decides everything.

Level names for display: below 40 "Starting", 40 to 59 "Developing", 60 to 79 "Solid", 80 and above "Strong".

### Why a level changed

Each change carries up to two reasons, built from the report with fixed sentence templates:

- Fact skills: the missed or partly credited fact with the highest `weight * (1 - credit)` gives a minus reason ("Missed: {truth}." or the fact's `label` when it was a deflection). The found fact with the highest `weight` gives a plus reason ("Found: {truth}.").
- Dimension skills: the lowest dimension gives a minus reason ("No closing summary (1/5)."), the highest a plus reason.

The reason strings are stored with the change, so the results page can show them again after a reload.

## The stored model

Kept in the browser under the `localStorage` key `rounds.student.v1`. Nothing on the server.

```ts
type SkillId = 'complaint' | 'red_flags' | 'background' | 'perspective' | 'rapport' | 'structure'

type SkillChange = {
  skill: SkillId
  before: number
  after: number
  evidence: number | null // null: not practised this session
  reasons: { sign: '+' | '-'; text: string }[]
}

type SessionChange = {
  sessionId: string
  lessonId: string
  at: number
  changes: SkillChange[]
}

type StudentModel = {
  version: 1
  levels: Record<SkillId, number>
  sessions: number
  lastLessonId: string | null
  history: SessionChange[] // newest first, at most 10
}
```

- `applySession(model, report, sessionId, lessonId)` returns a new model. If `history` already has that `sessionId` it returns the model unchanged, so a reload never counts a session twice.
- **Reset** replaces the model with the base model (all 50, no history).
- **Demo profiles** let us show tailoring without playing five sessions first: "New student" (all 50), "Knows the facts, rushes the patient" (`complaint` 72, `red_flags` 65, `background` 70, `perspective` 35, `rapport` 30, `structure` 55), "Good listener, misses red flags" (`complaint` 48, `red_flags` 32, `background` 55, `perspective` 41, `rapport` 62, `structure` 58). They sit in the debug drawer, not in the student's view.

## Lessons and the recommendation

A lesson is a patient at a length. The catalog in `src/components/start/cases.ts` gains three fields per entry:

```ts
type Lesson = CaseChoice & {
  lessonId: string        // e.g. 'berger-quick'
  length: 'quick' | 'full'
  challenge: 1 | 2 | 3    // 1 easy, 3 hard
  focus: SkillId[]        // the two skills this lesson trains most
}
```

Today that gives two lessons from the one case: Berger quick (`challenge` 1, focus `complaint` and `red_flags`) and Berger full (`challenge` 2, focus `red_flags` and `perspective`). Each patient from #70 adds one or two more. The rule that the start screen never shows a name, a diagnosis or a symptom stays.

`recommend(model, lessons)` is a pure function:

1. Target challenge: 1 if the student has no sessions or the mean level is below 45, 2 if it is below 70, else 3.
2. Score each lesson: `sum over focus of (100 - level)` minus `30 * |challenge - target|` minus `40` if it is the lesson just played.
3. The highest score wins. Ties go to the earlier catalog entry.
4. The reason names the focus skills with the lowest levels: "Warning signs and Patient's perspective are your two weakest skills."

The student can always pick another lesson. This keeps the challenge fair (difficulty follows the level) and still feels like a path (the weak skill comes back until it improves).

## Tips

Two short tips per skill, hand-written, in `src/student/tips.ts`. They are about technique, never about this patient's facts.

- **Tips before:** the pop-up shows one tip for each focus skill of the lesson.
- **Tips later:** nothing before the interview. The results page already gives the "question that opens it" for each missed finding.
- Default is tips before when the target challenge is 1, otherwise tips later. The student can switch. The choice does not change the score.

## Results page

Top to bottom, replacing the three summary cards and the "Overall / Coverage / Communication / Efficiency" line:

1. **This session:** three rings on the dark stage. History is `report.coverage`, Communication is `report.communication`, Efficiency is `report.efficiency`. The number in the middle is `report.overall`. One line explains the 70 / 20 / 10 weighting.
2. **Your skills after this session:** six bars. The filled bar is the new level, a thin line marks the old level, a chip shows the change. Each row opens to its reasons.
3. **Next lesson:** the new recommendation with one button. This is the "Meet another patient" action from #69.
4. **Your findings by skill:** six collapsible sections in skill order, the one with unresolved critical findings open first. Inside a fact skill: "Found" as compact lines with the turn number, "Missed" as the existing cards. Inside a communication skill: the existing dimension rows with their evidence. The evidence components in `src/components/debrief/` are reused as they are.
5. **Full transcript**, unchanged.

Motion: bars and rings fill once on load over about 600 ms. With `prefers-reduced-motion` they appear filled.

## What we leave out

- More than one student, accounts, server storage.
- Streaks, points, leagues. A session count is enough for the demo.
- The quiz result feeding the skills. #62 and #71 decide how the quiz counts. When that exists, it can become extra evidence for the fact skills.
- An LLM writing the feedback. All text comes from the case file and fixed templates, so it is always backed by the transcript.

## How this fits the open issues

| Issue | Relation |
|---|---|
| #69 patient draw and interactive finish | Parent of this plan. The random draw becomes the recommendation. The portrait reveal animation stays in #69 as polish on top of the lesson card. |
| #62 optional quiz | Sits between interview and results. No overlap. The results page must work with and without a quiz result. |
| #71 scoring page redesign and rubric | Its layout part is delivered by #79 and #81. #71 keeps the research rubric and the quiz weighting. The six skills here are the starting point for that rubric. |
| #63 one interview mode | Changes the start buttons. The sound check pop-up (#78) shows whatever start buttons exist then. |
| #70 more patients | Each new case file needs `challenge` and `focus` in the catalog. Until then the two Berger lessons carry the demo. |

## Build order

Each step is one issue and one small pull request.

| Step | Issue | Needs |
|---|---|---|
| 1 | #74 Skill levels from a report (pure code and tests) | nothing |
| 2 | #75 Lesson catalog and recommendation (pure code and tests) | step 1 for the `SkillId` type |
| 3 | #76 Keep the student model in the browser, with reset and demo profiles | step 1 |
| 4 | #77 Start screen offers the recommended lesson | steps 2 and 3 |
| 5 | #78 Sound check moves into a pop-up with tips | step 4 |
| 6 | #79 Results page shows session rings and skill progress | step 3 |
| 7 | #81 Results page groups findings by skill | step 1 |

Steps 1 and 2 can run in parallel with step 7's layout work. Steps 4 to 7 each touch different files.
