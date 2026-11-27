# Plan and order of work

HackaTUM · Avelios VIP challenge · 28 Nov 2026

What we build, in which order, and which GitHub issue covers what. How to take a task: [CONTRIBUTING.md](../CONTRIBUTING.md). Technical frame: [architecture.md](design/architecture.md).

## What we are going for

One patient case that works end to end by voice, plus feedback after the talk, plus proof that the patient is reliable.

Our one deep area is **controlled disclosure with provable reliability**: code decides what the patient may say, so it can hide things like a real person but cannot leak or invent. Simulated students prove it over many runs.

How Avelios judges, and what answers it:

| Avelios criterion | Our answer | Issues |
|---|---|---|
| Naturalness: fast responses, stays in character | Streaming cascade, latency measured and tuned to 1.5 s or less | #8, #9, #12, #18 |
| Medical consistency: nothing invented or contradictory | Fact ledger, disclosure gate, reveal check, validation metrics | #3, #5, #6, #12, #20 |
| Personality: two patients with the same disease feel different | Persona separate from facts, emotion in the voice, second persona | #8, #12, #22 |
| A demo that works | Text fallback, fixed demo seed, backup recording, runbook | #7, #23, #24 |
| Nice to have: feedback, avatar | Debrief with evidence, browser avatar | #10, #14, #15, #19 |

Not in scope: login, more than one disease, a case editor for teachers, phone layout, pitch slides.

## Order of work

```
Phase 0  foundation     #1 scaffold ──▶ #2 contract ──▶ #3 case file
                              └──▶ #4 design foundation            #11 Devpost draft (any time)

Phase 1  conversation   engine: #5 rules ┐
                                #6 gate  ┴▶ #12 real patient engine
                        voice:  #7 text chat ─▶ #8 speech out ─▶ #9 speech in
                        UI:     #13 interview screen

Phase 2  feedback       scoring: #10 coverage ─▶ #15 judge and debrief endpoint
                        proof:   #17 simulated students ─▶ #20 metrics and report
                        voice:   #18 latency
                        UI:      #14 debrief screen, #16 start screen

Phase 3  polish         #23 end-to-end and demo hardening ─▶ #24 pitch and video
                        #19 avatar, #22 second persona, #21 validation page
                        #11 Devpost final pass, #25 written findings (stretch)
```

1. **Phase 0 is the only bottleneck.** #1 and #2 block everything, so the two developers do them together, first, and fast. Aim for two hours. The design track starts #11 right away and #4 as soon as #1 is merged.
2. **After #2, three lanes run in parallel** and touch different folders: engine (`src/engine/`), voice (`src/voice/`, `src/client/`), UI (`src/components/`). Voice and UI work against the mock patient, scoring and the debrief screen work against the sample files, so no lane waits for another.
3. **First milestone: talk to the real patient by text with speech out** (#7, #8, #12 done). This is the "get the feel" checkpoint before speech in and before any avatar. Play-test here and fix the patient before adding more.
4. **Second milestone: full voice loop with debrief** (#9, #13, #14, #15).
5. **Then proof and polish.** #17 and #20 give the numbers, #18 gets latency down, #23 makes the demo safe. Avatar, second persona and written findings come last and can be dropped without hurting the demo.

If time runs short, cut from the bottom: #25, then #19, then #21 (use `report.md` instead), then #16 (the stub start page is enough). Never cut #18, #20 or #23.

## Issue list

Size: S is up to one hour, M is two to three hours, L is four hours or more, when working with a coding agent.

| # | Task | Phase | Area | Size | Depends on | Unblocks |
|---|---|---|---|---|---|---|
| [#1](https://github.com/Merakulax/my-patients-dont-lie/issues/1) | Scaffold the Next.js app | 0 | all | S | none | #2, #4 |
| [#2](https://github.com/Merakulax/my-patients-dont-lie/issues/2) | Freeze the contract: types, mock patient, session store, sample data | 0 | all | M | #1 | #3, #5, #6, #7, #8, #9, #10, #14 |
| [#3](https://github.com/Merakulax/my-patients-dont-lie/issues/3) | Berger case file and case validator | 0 | engine | S | #2 | #10, #12 |
| [#4](https://github.com/Merakulax/my-patients-dont-lie/issues/4) | Design foundation: tokens and UI building blocks | 0 | ui, design | M | #1 | #13, #14, #16, #21 |
| [#5](https://github.com/Merakulax/my-patients-dont-lie/issues/5) | Reveal rules and seeded rolls | 1 | engine | M | #2 | #12 |
| [#6](https://github.com/Merakulax/my-patients-dont-lie/issues/6) | Gate call and rapport model | 1 | engine | M | #2 | #12 |
| [#7](https://github.com/Merakulax/my-patients-dont-lie/issues/7) | Text chat: `useInterview` hook and bare page | 1 | voice | S | #2 | #13 |
| [#8](https://github.com/Merakulax/my-patients-dont-lie/issues/8) | Speech out with emotion in the voice | 1 | voice | M | #2 | #18, #19 |
| [#9](https://github.com/Merakulax/my-patients-dont-lie/issues/9) | Speech in: mic, turn detection, speech-to-text | 1 | voice | M | #2 | #18, #23 |
| [#12](https://github.com/Merakulax/my-patients-dont-lie/issues/12) | Real patient engine | 1 | engine | L | #3, #5, #6 | #17, #18, #22, #23 |
| [#13](https://github.com/Merakulax/my-patients-dont-lie/issues/13) | Interview screen UI | 1 | ui, design | M | #4, #7 | #23 |
| [#10](https://github.com/Merakulax/my-patients-dont-lie/issues/10) | Coverage and efficiency scoring | 2 | scoring | M | #2, #3 | #15, #20 |
| [#14](https://github.com/Merakulax/my-patients-dont-lie/issues/14) | Debrief screen UI | 2 | ui, design | L | #2, #4 | #23, #25 |
| [#15](https://github.com/Merakulax/my-patients-dont-lie/issues/15) | LLM judge and debrief endpoint | 2 | scoring | M | #10 | #23, #25 |
| [#16](https://github.com/Merakulax/my-patients-dont-lie/issues/16) | Start screen | 2 | ui, design | S | #4 | none |
| [#17](https://github.com/Merakulax/my-patients-dont-lie/issues/17) | Simulated students | 2 | sim | M | #12 | #20 |
| [#18](https://github.com/Merakulax/my-patients-dont-lie/issues/18) | Latency measurement and tuning | 2 | voice | M | #8, #9, #12 | none |
| [#20](https://github.com/Merakulax/my-patients-dont-lie/issues/20) | Validation metrics and report | 2 | sim | M | #10, #17 | real numbers for #21, #11, #24 |
| [#11](https://github.com/Merakulax/my-patients-dont-lie/issues/11) | Devpost write-up | 3 | docs, design | S + S | none (final pass: #20, #24) | none |
| [#19](https://github.com/Merakulax/my-patients-dont-lie/issues/19) | Avatar with lip sync and expressions | 3 | ui | L | #8 | none |
| [#21](https://github.com/Merakulax/my-patients-dont-lie/issues/21) | Validation results page | 3 | ui, design | M | #4 | none |
| [#22](https://github.com/Merakulax/my-patients-dont-lie/issues/22) | Second persona, same disease | 3 | engine | S | #12 | none |
| [#23](https://github.com/Merakulax/my-patients-dont-lie/issues/23) | End-to-end run-through and demo hardening | 3 | voice | M | #9, #12, #13, #14, #15 | #24 |
| [#24](https://github.com/Merakulax/my-patients-dont-lie/issues/24) | Pitch: demo script and video | 3 | docs, design | M | #23 | none |
| [#25](https://github.com/Merakulax/my-patients-dont-lie/issues/25) | Written findings (stretch) | 3 | scoring | M | #14, #15 | none |

When you close an issue, check its "Unblocks" cell and set those issues to `status: ready` if all their blockers are closed.

## Lanes

Nobody is fixed to a lane, but staying in one keeps context and avoids file conflicts.

| Lane | Issues in order | Folders |
|---|---|---|
| Engine and proof | #3, #5, #6, #12, #17, #20, #22 | `cases/`, `src/engine/`, `src/sim/` |
| Voice and scoring | #7, #8, #9, #10, #15, #18, #23 | `src/client/`, `src/voice/`, `src/scoring/` |
| Design | #11 (draft), #4, #13, #14, #16, #21, #24, #11 (final) | `src/components/`, page files, `docs/devpost.md`, `docs/pitch/` |

The engine lane has the longest chain (#5 and #6, then #12, then #17, then #20). If the voice lane is ahead, it takes #10 and #15 early, as listed, and then helps with #17.

## The design lane

Issues with the label `track: design` are written to be done alone with a coding assistant: they name every file, every component with its properties and states, the sample data to build against, and a checklist to tick off. None of them needs the real patient engine or scoring to be finished.

Order: start the [Devpost draft (#11)](https://github.com/Merakulax/my-patients-dont-lie/issues/11) while the scaffold is being built. Then [design foundation (#4)](https://github.com/Merakulax/my-patients-dont-lie/issues/4), which every later screen uses. Then the [debrief screen (#14)](https://github.com/Merakulax/my-patients-dont-lie/issues/14) or the [interview screen (#13)](https://github.com/Merakulax/my-patients-dont-lie/issues/13), whichever is unblocked first.

For each task: read the issue fully, tell the assistant to read the issue and to edit only the files under "Files you own", check the result in the browser against the acceptance list, attach screenshots to the pull request.
