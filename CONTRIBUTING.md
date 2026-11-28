# How we work

Three people, many small tasks, no fixed roles. Every task is a GitHub issue. This page explains how to take one so that nobody works on the same thing twice.

The plan and the order of work are in [docs/plan.md](docs/plan.md).

## Taking a task (the lock)

**The assignee is the lock. An issue with an assignee is taken.**

1. Open the [list of free tasks](https://github.com/Merakulax/my-patients-dont-lie/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22status%3A+ready%22). It shows open issues that are `status: ready` and have no assignee.
2. Pick one. Prefer the lowest phase number.
3. **Assign yourself before you write any code.** Reload the page and check that you are the only assignee. If two people assigned themselves at the same moment, the one who was second removes themselves.
4. Work only on one or two issues at a time. Don't reserve tasks for later.

If you work with an AI coding agent, give it the issue number and tell it to stay inside the files the issue lists. You hold the lock, not the agent.

## While you work

- **Stay in your files.** Each issue has a "Files you own" list. Tracks that run in parallel have separate folders, see [code ownership](docs/design/architecture.md#code-ownership). If you need a change in someone else's file, comment on their issue or ask them. Don't edit it yourself.
- **Checks run on every pull request.** CI runs `npm test`, `npm run typecheck`, `npm run build` and the browser tests. Run them locally before you push.
- **Voice changes need ears.** Live voice cannot be tested in CI. If a PR changes what is heard or when, say in the PR what you listened for and what you found.
- **Branch name:** issue number and short name, e.g. `12-patient-tool`.
- **Pull request:** write `Closes #12` in the description so the issue closes on merge. Keep PRs small. Another team member takes a short look and merges. Don't wait more than 30 minutes for a review: if nobody is free and checks are green, merge it yourself.
- **Markdown** (everything in `docs/`) goes straight to `main` without a PR.
- **Decisions** made along the way go into the [decision log](docs/decisions/README.md).

## Finishing

1. Every acceptance criterion in the issue is ticked.
2. The PR is merged and the issue is closed.
3. **Unblock the next tasks.** Check dependent issues against the [build plan](docs/plan.md).
   When all blockers are closed, replace the label `status: blocked` with `status: ready`.

## Giving a task back

If you are stuck or switch to something else: remove yourself as assignee and leave a comment that says what is done, what is missing and which branch holds the work. The task is free again.

**Stale locks:** if an issue has had no commit and no comment for 3 hours, anyone may ask in the issue or the team chat. No answer within 15 minutes means it can be taken over.

## Labels

| Label | Meaning |
|---|---|
| `status: ready` | All blockers are done. Free if it has no assignee |
| `status: blocked` | Waits for the issues named under "Depends on" |
| `phase: 0 foundation` | Do first, everything else builds on it |
| `phase: 1 conversation` | Talking to the patient: engine and voice |
| `phase: 2 feedback` | Scoring, debrief, proof with simulated students |
| `phase: 3 polish` | Avatar, second persona, demo and submission |
| `area: engine` `area: voice` `area: ui` `area: scoring` `area: sim` `area: docs` | Which folder family the task lives in |
| `track: design` | Written for the design track: self-contained, with exact files, states and sample data |
| `stretch` | Only when everything else in the phase is done |

## New tasks

Found something that needs doing? Open an issue with the same sections as the existing ones (goal, files you own, acceptance criteria, depends on), give it a phase, an area and a status label, and list it under the appropriate milestone in the [build plan](docs/plan.md).
