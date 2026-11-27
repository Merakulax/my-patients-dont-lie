# Docs index

Shared information base for the team. If you know something the others need, it belongs here.

| Folder | What lives there |
|---|---|
| [design/](design/) | How the system works: patient data model, disclosure rules, scoring, evidence. |
| [decisions/](decisions/) | The decision log. One line per decision, newest on top. |
| [notes/](notes/) | Personal scratch notes, one file per person. Move anything others need into `design/` or `decisions/`. |

## Current documents

- [Patient data, scoring and debrief](design/patient-data-and-scoring.md): fact ledger, difficulty levels, reveal model, case schema, scoring, debrief, validation.
- [Disclosure difficulty evidence](design/disclosure-difficulty-evidence.md): the studies behind the difficulty levels and reveal probabilities.
- [Decision log](decisions/README.md)

## How we work on docs

1. Markdown goes straight to `main`. Code goes through branches and pull requests.
2. `git pull` before you edit, and push soon after. Small commits keep conflicts rare.
3. One topic per file, so two people rarely edit the same file. If you need to change a file someone else is working on, tell them first.
4. When a decision is made, add it to the [decision log](decisions/README.md), even if it is also in a design doc.
5. Use lowercase file names with dashes, e.g. `voice-pipeline.md`.
6. Link to other docs with relative links, so they work on GitHub.
