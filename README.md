# My Patients Don't Lie

An AI patient actor for medical student interview training. Built at HackaTUM 2026 for the Avelios challenge.

Students talk to a simulated patient by voice, take a history, and get feedback on what they found. The patient follows a fixed case profile: it can play down or hold back facts like a real patient, but it never makes things up or contradicts itself.

## How it works

- **Fact ledger.** Each case is a list of facts, each with an importance weight and a difficulty level from 1 (volunteered) to 4 (hidden, only revealed to a specific question with enough rapport).
- **Disclosure gate.** Before every reply, the patient model only sees the facts it may reveal at that point. Revealed facts are logged.
- **Voice and avatar.** Speech-to-text, LLM and text-to-speech run as a streaming pipeline (OpenAI). An avatar shows the patient's emotional state.
- **Scoring.** Coverage of the ledger (weighted by importance, discounted by difficulty) is the main result. Communication and efficiency are secondary.
- **Validation.** Automated runs with simulated students measure leak rate, consistency and scorer accuracy.

## Docs

Everything the team knows lives in [docs/](docs/README.md). Start with the [docs index](docs/README.md).

- [Plan and order of work](docs/plan.md) and [how to take a task](CONTRIBUTING.md)
- [Architecture](docs/design/architecture.md)
- [Patient data, scoring and debrief](docs/design/patient-data-and-scoring.md)
- [Disclosure difficulty: evidence from studies](docs/design/disclosure-difficulty-evidence.md)
- [Decision log](docs/decisions/README.md)
