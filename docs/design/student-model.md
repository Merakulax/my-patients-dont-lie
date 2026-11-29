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
5. **Results reveal.** Two short animated steps: the three rings fill one after another ([mock](student-model/reveal-rings-1280.png) · [phone](student-model/reveal-rings-390.png)), then the six skill bars rise one by one ([mock](student-model/reveal-skills-1280.png)). The student can skip at any point.
6. **Debrief.** The same rings and skills at rest, the next lesson, then the findings grouped by skill instead of one long list. [Mock, desktop](student-model/results-1280.png) · [phone](student-model/results-390.png)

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
- **No evidence:** if a fact skill has no facts in this session (for example a quick case without ICE facts), the evidence is `null` and the level does not move. The results page says "Not practised".
- **Never got to it:** the same holds when the student never asked about any fact of the skill and heard none (credit 0 and no question aimed at it). A short visit cannot reach every area. Two exceptions count as 0: a focus skill of the lesson, and a skill that holds a critical fact. A fact that was asked about and deflected is practised, so it counts.
- **Too short to judge:** if `report.metrics.questions < 3`, no skill moves. A cancelled or accidental session must not ruin the model.

## Levels and the update rule

Each skill has a level from 0 to 100. A new student starts at 30 everywhere. Starting low is deliberate: in the demo almost any reasonable interview makes the bars go up.

```
rate  = evidence > before ? up(sessions) : down(sessions)
after = round(before + rate * (evidence - before))
```

One session moves a level part of the way towards what the student just showed. Good sessions pull it up, weak ones pull it down, and no single session decides everything.

The rate depends on how many sessions the student has done. A new student gains fast and loses slowly (up 0.45, down 0.15), so early progress is visible and one weak first case does not sink them. Over the first ten sessions this shifts linearly to the reverse (up 0.25, down 0.35), so an established level is harder to inflate and a real slip shows. The mean of the two rates stays 0.3 throughout. Example: a new student at 30 who shows 50 moves to 39; a student after ten sessions would move to 35.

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
- **Reset** replaces the model with the base model (all 30, no history).
- **Demo profiles** let us show tailoring without playing five sessions first. They sit in the debug drawer, not in the student's view.

| Profile | complaint | red_flags | background | perspective | rapport | structure | Recommended lesson |
|---|---|---|---|---|---|---|---|
| New student | 30 | 30 | 30 | 30 | 30 | 30 | Room 2 |
| Knows the facts, rushes the patient | 62 | 55 | 60 | 30 | 25 | 45 | Room 1, short visit |
| Good listener, misses warning signs | 50 | 22 | 45 | 41 | 62 | 50 | Room 3 |

## Lessons and the recommendation

A lesson is a patient at a length. The catalog in `src/components/start/cases.ts` has four patients today. Each lesson adds a room label, a length, a challenge and two focus skills:

```ts
type Lesson = {
  lessonId: string        // e.g. 'gp-001-quick'
  caseId: string
  room: string            // what the student sees, e.g. 'Room 3'
  length: 'quick' | 'full'
  challenge: 1 | 2 | 3    // shown as Easy, Medium, Hard
  focus: SkillId[]        // the two skills this lesson trains most
}
```

| lessonId | caseId | Shown as | length | challenge | focus |
|---|---|---|---|---|---|
| `gp-002-full` | gp-002 | Room 2 | full | 1 Easy | `complaint`, `perspective` |
| `gp-004-full` | gp-004 | Room 4 | full | 1 Easy | `complaint`, `structure` |
| `gp-003-full` | gp-003 | Room 3 | full | 2 Medium | `red_flags`, `perspective` |
| `gp-001-quick` | gp-001 | Room 1 · short visit | quick | 2 Medium | `red_flags`, `rapport` |
| `gp-001-full` | gp-001 | Room 1 | full | 3 Hard | `background`, `rapport` |

### What a lesson card says

The current labels ("Matter of fact", "Answers what you ask", "Keeps a timeline") describe the patient's personality. They mean little to a student and give away how the patient will behave, which is part of what the student should find out. A lesson card therefore shows only things a student would know before walking into a consultation room:

- the portrait,
- the room ("Room 3"),
- difficulty and time ("Medium · 5 minutes · 14 findings"),
- on the recommended card, which of the student's skills it trains.

No name, no diagnosis, no symptom, no personality. `manner` and `note` are no longer shown.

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

### The reveal

Straight after the interview (or the quiz), before the debrief, the student sees two short steps. This is the satisfying finish of the lesson.

1. **Rings.** A dark stage panel with the heading "Here is how it went." The three rings start empty and fill one after another, outer to inner (History, Communication, Efficiency), about 700 ms each with a short pause between. Each percentage counts up while its ring fills. When the third ring stops, the overall number appears in the middle. Buttons: "Next: your skills" and "Skip to the debrief".
2. **Skills.** The six skill rows appear at their old level. One after another, about 450 ms each, the bar moves to the new level and the change chip pops in. The heading sums it up from the data ("Four skills went up.", "Your skills held steady."). Button: "See the full debrief".

Rules: the reveal plays once per session. A reload or a return to a finished session goes straight to the debrief. Skip always works, also mid-animation. With `prefers-reduced-motion` both steps show their final state at once. If the session was too short to update the skills, step 2 is left out.

### The debrief page

Top to bottom, replacing the three summary cards and the "Overall / Coverage / Communication / Efficiency" line:

1. **This session:** three rings on the dark stage. History is `report.coverage`, Communication is `report.communication`, Efficiency is `report.efficiency`. The number in the middle is `report.overall`. One line explains the 70 / 20 / 10 weighting.
2. **Your skills after this session:** six bars. The filled bar is the new level, a thin line marks the old level, a chip shows the change. Each row opens to its reasons.
3. **Next lesson:** the new recommendation with one button. This is the "Meet another patient" action from #69.
4. **Your findings by skill:** six collapsible sections in skill order, the one with unresolved critical findings open first. Inside a fact skill: "Found" as compact lines with the turn number, "Missed" as the existing cards. Inside a communication skill: the existing dimension rows with their evidence. The evidence components in `src/components/debrief/` are reused as they are.
5. **Full transcript**, unchanged.

On the debrief page the rings and bars are at rest. The motion belongs to the reveal.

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
| #63 one interview mode | Merged. There is one "Start interview" button; the sound check pop-up (#78) carries it. |
| #70 more patients | Merged: four patients. Their lessons are in the table above. A further patient needs one more row. |

## Build order

Each step is one issue and one small pull request.

| Step | Issue | Needs |
|---|---|---|
| 1 | #74 Skill levels from a report (pure code and tests) | nothing |
| 2 | #75 Lesson catalog and recommendation (pure code and tests) | step 1 for the `SkillId` type |
| 3 | #76 Keep the student model in the browser, with reset and demo profiles | step 1 |
| 4 | #77 Start screen offers the recommended lesson | steps 2 and 3 |
| 5 | #78 Sound check moves into a pop-up with tips | step 4 |
| 6 | #79 Results reveal (rings, then skills) and the top of the debrief | step 3 |
| 7 | #81 Results page groups findings by skill | step 1 |

Steps 1 and 2 can run in parallel with step 7's layout work. Steps 4 to 7 each touch different files.
