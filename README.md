# My Patients Don't Lie

A voice patient for medical students practising history-taking at HackaTUM 2026.
Students interview a simulated patient, follow up on what they hear, and get feedback against a fixed case.

**Voice.** One OpenAI `gpt-realtime-2.1` session hears the student and speaks in character.

**Patient information.** Before the patient answers, a server tool checks the case, rapport and disclosure rules.
It can return an answer, a deflection or an expression of uncertainty.

**Feedback.** The debrief shows which facts the student elicited, which clues they followed, and what they could ask next.

Start with the [architecture](docs/design/architecture.md) and [build plan](docs/plan.md).
The [case and scoring design](docs/design/patient-data-and-scoring.md) contains the Berger case, reveal rules and scoring weights.
