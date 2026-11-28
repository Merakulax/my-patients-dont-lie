# Docs index

Shared information base for the team. If you know something the others need, it belongs here.

| Folder | What lives there |
|---|---|
| [plan.md](plan.md) | The plan: phases, order of work and the list of GitHub issues. |
| [design/](design/) | How the system works: architecture, patient data model, disclosure rules, scoring, evidence. |
| [sponsor/](sponsor/) | Material from Avelios: challenge slides and the briefing transcript. |
| [decisions/](decisions/) | The decision log. One line per decision, newest on top. |
| [notes/](notes/) | Personal scratch notes, one file per person. Move anything others need into `design/` or `decisions/`. |

## Start here

1. [plan.md](plan.md): what we build and in which order.
2. [CONTRIBUTING.md](../CONTRIBUTING.md): how to take a task so nobody works on the same thing twice.
3. Read the [architecture](design/architecture.md) for the interview flow and patient tool contract.

## Current documents

- [Plan and order of work](plan.md)
- [Realtime session, patient tool and disclosure evidence](design/architecture.md)
- [Patient data, scoring and debrief](design/patient-data-and-scoring.md): fact ledger, difficulty levels, reveal model, case schema, scoring, debrief, validation.
- [Student model and tailored lessons](design/student-model.md): six skill levels, how a session updates them, lesson recommendation, start and results screens, with mocks in `design/student-model/`.
- [Disclosure difficulty evidence](design/disclosure-difficulty-evidence.md): the studies behind the difficulty levels and reveal probabilities.
- [Evidence for the student model, results page and debrief](design/evidence-for-student-model.md): where studies can be shown to the student, new sources on feedback and practice, and what is not supported.
- [Decision log](decisions/README.md)
- [Avelios challenge slides (PDF)](sponsor/avelios-presentation.pdf) and [briefing transcript](sponsor/briefing-transcript.md)

## How we work on docs

1. Markdown goes straight to `main`. Code goes through branches and pull requests.
2. `git pull` before you edit, and push soon after. Small commits keep conflicts rare.
3. One topic per file, so two people rarely edit the same file. If you need to change a file someone else is working on, tell them first.
4. When a decision is made, add it to the [decision log](decisions/README.md), even if it is also in a design doc.
5. Use lowercase file names with dashes, e.g. `voice-pipeline.md`.
6. Link to other docs with relative links, so they work on GitHub.
