# Evidence for the student model, results page and debrief

Status: proposal, 2026-11-28. Companion to [student-model.md](student-model.md) and [disclosure-difficulty-evidence.md](disclosure-difficulty-evidence.md). Docs only, no code.

Rule for this note: a source appears only if its page was read on 28 Nov. What each source does and does not show is stated next to it. Where a source could not be read, it is listed at the end and must not be cited.

## 1. Where studies are used today

- **App code:** nowhere. `src/components/debrief/findings.tsx` has a placeholder: "Room for a 'why it matters' paragraph; nothing to show yet." `cases/berger.json` has a `debrief_hint` per fact (the question that opens it) but no explanation and no source.
- **Docs:** all research sits in [disclosure-difficulty-evidence.md](disclosure-difficulty-evidence.md). It grounds the reveal model (difficulty, patient relevance, rapport). The student model and results page have no research behind them yet.

So the studies currently help the pitch and the patient behaviour, but a student never sees them.

## 2. What the existing studies can do in the new setup

All numbers below are from the existing evidence note, which was re-checked against the source pages on 27 Nov.

### 2.1 Debrief: "why this matters" for a missed finding (#71, #81)

One sentence under each missed card, shown only for facts where a number exists. The sentence says why patients hold this back and why asking works. Proposed text for the Berger case:

| Fact | Sentence for the student | Source |
|---|---|---|
| `meds.adherence` | "Many patients do not say they skip tablets: in two US surveys, 22.5% and 17.6% did not report failing to take medication as directed." | [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) |
| `soc.smoking` | "Smoking is often under-reported. In a Scottish study of pregnant women, a quarter of confirmed smokers (25.6%) were missed by self-report." Say "pregnant women" so it is not read as all patients. | [Shipton 2009](https://doi.org/10.1136/bmj.b4347) |
| `ice.concern_job`, `ice.idea` | "Worries and own theories often stay unspoken. In a GP study, 14 worry items went unvoiced against 11 voiced, and only 4 of 35 patients voiced their full agenda." | [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246) |
| `fam.father_mi` (emotional clue) | "Patients drop emotional clues in about half of visits. Clinicians responded positively in 21% of cases in primary care." | [Levinson 2000](https://doi.org/10.1001/jama.284.8.1021) |
| Any fact that needed a specific question | "Asking directly is the strongest lever we found: abused women asked directly had 4.6 times the odds of disclosing." Context is abuse, so use it only as "directness works", not as a figure for this fact. | [Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians) |

Leave out facts without a verified number (alcohol amount has Boniface 2014 for surveys, but the Berger alcohol fact is level 2 and not hidden). Better no sentence than a stretched one.

How to build it without code now: add `why_it_matters: { text, source_id }` to the facts that have one, and render it where the placeholder sits. The schema change belongs to the case-file owner.

### 2.2 Skill explanations (#74, #77, #79)

The info button for each skill can end with one "Why it counts" line. Only the two communication skills and `perspective` have direct support:

| Skill | Line | Source |
|---|---|---|
| Building trust (`rapport`) | "Not wanting to be judged or lectured is the top reason patients hold things back (66.4% and 53.4% of those who withheld)." | [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277) |
| Patient's perspective (`perspective`) | "Unvoiced worries and theories were linked to problem consultations: in all 14 problem consultations at least one problem was linked to an unvoiced item." | [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246) |
| Responding to emotional clues (part of `rapport`) | See Levinson row above. | [Levinson 2000](https://doi.org/10.1001/jama.284.8.1021) |

For `complaint`, `red_flags`, `background` and `structure` the note has only the SOCRATES and history-structure summaries from Wikipedia and patient.info. That is thin. Do not add a "Why it counts" line there until a better source (AAMC or Calgary-Cambridge, requested in #71) is read.

### 2.3 Rapport events and difficulty levels

Already grounded. They explain why a good student can find hidden facts and why the debrief says "asked well, build rapport first". No change needed.

## 3. New studies for the student model, results page and pitch

These are about learning, not disclosure. Each was read on 28 Nov. Limits are stated because the demo should not over-claim.

| Claim for the pitch | Source | What the page shows | Limit |
|---|---|---|---|
| Feedback, repeated practice and a range of difficulty are among the features most often cited for effective learning with medical simulation. | Issenberg SB, McGaghie WC, Petrusa ER, Gordon DL, Scalese RJ. Features and uses of high-fidelity medical simulations that lead to effective learning: a BEME systematic review. *Medical Teacher*, 2005. [Abstract](https://read.qxmd.com/read/16147767/features-and-uses-of-high-fidelity-medical-simulations-that-lead-to-effective-learning-a-beme-systematic-review) | 109 studies selected from 670. Features cited: feedback 51 (47%), repetitive practice 43 (39%), curriculum integration 27 (25%), range of difficulty level 15 (14%), individualized learning 10 (9%). Educational feedback is called "the most important feature". | The review says research quality is "generally weak". It covers simulators in general, not voice patients. It counts how often a feature is cited, not how big its effect is. |
| A results page should answer three questions: where am I going, how am I going, where to next. | Hattie J, Timperley H. The Power of Feedback. *Review of Educational Research* 77(1):81-112, 2007. [DOI 10.3102/003465430298487](https://doi.org/10.3102/003465430298487) | The paper states effective feedback answers "Where am I going?", "How am I going?" and "Where to next?" (page 87) and links them to feed up, feed back and feed forward. | General education research, not medical. It is a framework, not a proof that our layout works. |
| Spacing practice helps retention, and the best gap grows with how long it must be remembered. | Cepeda NJ et al. Distributed practice in verbal recall tasks: a review and quantitative synthesis. *Psychological Bulletin* 132(3):354-380, 2006. [PubMed](https://pubmed.ncbi.nlm.nih.gov/16719566/) | 839 assessments of distributed practice in 317 experiments from 184 articles. "ISI and retention interval operate jointly to affect final-test retention; specifically, the ISI producing maximal retention increased as retention interval increased." | Verbal recall tasks, not clinical skills. The demo has one sitting, so it cannot show this effect. |
| Being tested improves later retention more than restudying. | Roediger HL, Karpicke JD. Test-enhanced learning: taking memory tests improves long-term retention. *Psychological Science* 17(3):249-255, 2006. [PubMed](https://pubmed.ncbi.nlm.nih.gov/16507066/) | Students studied prose passages, then took tests or restudied. At 5 minutes restudying was better. On tests after 2 days and 1 week prior testing gave substantially greater retention. | Prose passages, not patient interviews. The authors' list was not on the fetched page, so cite as "Roediger and Karpicke 2006" only after checking the first author list on the DOI page ([10.1111/j.1467-9280.2006.01693.x](https://doi.org/10.1111/j.1467-9280.2006.01693.x)). |

## 4. How they map to the build (what to say, not what to build)

| Issue | Addition |
|---|---|
| #75 recommendation | Pitch line: the app keeps practice repeated on the weakest skills and varies the challenge, two of the features most cited in simulation reviews (Issenberg 2005: repetitive practice 39%, range of difficulty 14%). Do not claim the 30% update rate or the challenge thresholds come from a study. They are our design choices and tuned by hand. |
| #79 results page | Name the three blocks after the Hattie and Timperley questions: rings = "How am I going", skill bars with reasons = "How am I going, by skill", next lesson = "Where to next". One footnote with the citation. |
| #81 findings by skill | Put the "why it matters" sentence from 2.1 inside each missed card. |
| #62 quiz | If the quiz stays, one line: "Retrieving what you learned helps you keep it" with Roediger and Karpicke 2006, once the author list is checked. Say prose passages in the footnote if space allows. |
| #77 start screen | The line "why this patient" can say "weakest skills first", which is the recommendation rule. No citation needed on the screen. |
| #78 tips | Tips are hand-written technique tips. Each tip can carry a short "Why" taken from section 2.2 where a source exists. |
| #71 rubric | Still needs AAMC Core EPA 1 and Calgary-Cambridge read at source. This note does not replace that. |

## 5. What the studies do not support

- Six skills, the 0.3 update rate, the 50 start level and the challenge thresholds are design choices. No study was found for them.
- None of the disclosure studies measured medical students or patient actors. They describe real patients, so the sentences in 2.1 describe patients, not our simulation.
- The spacing and testing studies show effects in memory tasks. Say "supported by research on practice and feedback", not "proven to improve interview skills".

## 6. Not verified, do not cite yet

- Wilson et al. 2019, "The Eighty Five Percent Rule for optimal learning" (Nature Communications). The article page returned a bot check. It would be the natural source for "challenge should be neither too easy nor too hard", but the demo's challenge rule should not be attributed to it until someone reads the paper.
- McGaghie et al. 2011, simulation-based education with deliberate practice versus traditional clinical education (Academic Medicine). Same bot check. It would support the practice-and-feedback claim better than Issenberg, but needs reading first.
- AAMC Core EPA 1 and Calgary-Cambridge guide (linked in #71). Not read in this check.
