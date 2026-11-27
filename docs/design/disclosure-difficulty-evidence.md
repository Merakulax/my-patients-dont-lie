# Disclosure difficulty: what the studies say

HackaTUM · Avelios challenge · research note v3, 27 Nov 2026
Companion to [patient-data-and-scoring.md](patient-data-and-scoring.md)

**Changes in v3 (quality review):** the field `share_importance` is renamed `patient_relevance` and the clinical `weight` is renamed `clinical_weight`, so nobody mixes up what the patient thinks matters with what matters clinically. Fairness rule 3 now covers red flags only. Volunteering is rolled once per fact per session.

**Changes in v2 (after Sören's review):** every citation re-checked against the source page (corrections listed in section 8). Name and age placed in the model. "Talking to a computer" removed. New factor **patient relevance** (first called "importance to share"). Rapport modelled explicitly (start, events, thresholds). Fairness rules made explicit.

**TL;DR**
- Patients hold things back a lot. In two US online surveys (about 4,500 adults), 60 to 80% said they had not been forthcoming with a clinician about something relevant. The main reasons were not wanting to be judged or lectured, and embarrassment ([Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293), numbers via [AJMC](https://www.ajmc.com/view/most-patients-have-held-back-the-truth-from-doctors-jama-results-show)).
- **Being asked directly is the strongest lever.** Abused women who were asked directly by a clinician had 4.6 times the odds of disclosing ([Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians)). For complementary medicine, "lack of inquiry" and "perception of disclosure as unimportant" are among the main reasons it goes unmentioned ([Foley 2019](https://doi.org/10.1038/s41598-018-38279-8)).
- So the model has three inputs per fact: **difficulty** (how sensitive), **patient relevance** (how relevant the patient thinks it is) and **rapport** (how safe the patient feels). A right question with enough rapport always works, so the score rewards good questions and good rapport, never luck.

Legend: **[study]** = taken from the cited source, re-checked on 27 Nov. **[extrapolated]** = our design choice, inspired by but not measured in the source. **[guess]** = a number to tune with simulation runs.

---

## 1. Difficulty scale

| Level | Meaning | Default rule in schema | Typical behaviour |
|---|---|---|---|
| 1 | Volunteered | `volunteered` / `on_open_question` | Comes out in the opening story or with any open question |
| 2 | Asked for | `on_direct_question` | Neutral fact; comes out as soon as the student asks about it |
| 3 | Minimised | `denied_then_admitted` | First answer is played down or a half-truth; truth on a specific, non-judgemental re-ask |
| 4 | Hidden | `after_rapport` / `never_unless_cued` | Never volunteered; only with a specific question **and** rapport above the persona's threshold |

## 2. Category table

Source column says where in the source the claim is.

| Information category | Level | Evidence | Personality modifiers [extrapolated] | Source (where) |
|---|---|---|---|---|
| **Name, age (identification)** | 1 | Identification and demographics (name, age) are the first item of a standard history. Calgary-Cambridge starts with "initiating the session" (preparation, rapport, purpose) | None. Every persona answers at once. Asking for them is a structure point, not a discovery | [Wikipedia: Medical history](https://en.wikipedia.org/wiki/Medical_history) (list of history components, first bullet); [Wikipedia: Calgary-Cambridge](https://en.wikipedia.org/wiki/Calgary%E2%80%93Cambridge_model) (stages) |
| Chief complaint | 1 | Second item of the standard history, told in the patient's opening narrative | Proud / stoic: minimises it ("probably nothing") but still names it | [Wikipedia: Medical history](https://en.wikipedia.org/wiki/Medical_history) (list, "chief complaint"); [patient.info](https://patient.info/doctor/history-examination/history-taking) ("What is involved in history taking?": presenting complaint) |
| HPC: site, onset | 1 | First two SOCRATES items; part of "history of presenting complaint" | None | [Wikipedia: SOCRATES](https://en.wikipedia.org/wiki/SOCRATES_(pain_assessment)) (mnemonic table) |
| HPC: character, radiation, associated symptoms, timing, exacerbating / relieving factors, severity | 2 | Remaining SOCRATES items; each needs a targeted question. In a GP study, symptoms were the most common agenda item (33 of 35 patients had one) and 9 symptom items went unvoiced vs 32 voiced | Anxious: more detail, adds worry. Stoic: drops minor symptoms | [Wikipedia: SOCRATES](https://en.wikipedia.org/wiki/SOCRATES_(pain_assessment)) (mnemonic table); [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246) (Table 1, "Symptoms" row) |
| Past history, medications, allergies, family history, systems review | 2 | Standard history components | Little effect | [Wikipedia: Medical history](https://en.wikipedia.org/wiki/Medical_history) (list); [patient.info](https://patient.info/doctor/history-examination/history-taking) ("What is involved in history taking?") |
| Occupation, living situation | 2 | Listed under social history | Proud persona hides job worries (see ICE row) | [patient.info](https://patient.info/doctor/history-examination/history-taking) (social history bullet) |
| Exercise, diet | 2 to 3 | 22.2% (younger sample) and 21.6% (older sample) did not report failing to exercise. No diet percentage was published in the summaries we read | Proud: 3 | [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) via [AJMC](https://www.ajmc.com/view/most-patients-have-held-back-the-truth-from-doctors-jama-results-show) (body text) |
| Alcohol amount | 3 | Surveys typically capture 40 to 60% of alcohol sales; UK coverage about 56%. People who drank more often, more heavily and more variably under-reported more | Heavy drinker or defensive persona: 4 | [Boniface 2014](https://doi.org/10.1186/1471-2458-14-1297) (abstract: background, results, conclusions) |
| Smoking amount | 3 | 25.6% of cotinine-confirmed smokers among pregnant women in Scotland were not detected by self-report; nearly 40% in the least deprived areas vs 22% in the most deprived | Health-conscious or ashamed persona: 4 | [Shipton 2009 BMJ](https://doi.org/10.1136/bmj.b4347) (results, Table 4, discussion) |
| Medication non-adherence | 3 | 22.5% / 17.6% did not report failing to take prescription medication as directed; 13.9% / 8.8% did not report taking someone else's medication. With electronic monitors, 31% over-estimated percent adherence and 74% over-estimated timing adherence (glaucoma drops). Newly prescribed patients over-reported percent adherence more (OR 3.07); men over-reported timing adherence more (OR 4.05) | Anxious / people-pleaser: 4 | [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) via [AJMC](https://www.ajmc.com/view/most-patients-have-held-back-the-truth-from-doctors-jama-results-show) (body text); [Sayner 2015](https://doi.org/10.1016/j.clinthera.2015.06.008) (abstract, findings) |
| Supplements / herbal medicine | 3 | Pooled disclosure rate 33% (95% CI 24 to 43%) for biologically based complementary medicine. Reasons include lack of inquiry and seeing it as unimportant | All personas: not volunteered (low patient relevance), answered when asked | [Foley 2019](https://doi.org/10.1038/s41598-018-38279-8) (abstract) |
| Disagreeing with the plan, not understanding instructions | 3 | 45.7% / 31.4% did not share disagreement; 31.8% / 24.3% did not say they had not understood | Timid / deferential: 4. Assertive: 2 | [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) via [AJMC](https://www.ajmc.com/view/most-patients-have-held-back-the-truth-from-doctors-jama-results-show) (body text) |
| ICE: worries about diagnosis, own theory | 3 to 4 | Worries about diagnosis or prognosis: 14 unvoiced vs 11 voiced items (20 patients had such worries). Own theories: 12 unvoiced vs 12 voiced (21 patients). Only 4 of 35 patients voiced their full agenda; in all 14 problem consultations, at least one problem was linked to an unvoiced item | Anxious: drops hints, does not say it outright. Proud: hides it | [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246) (abstract; Table 1) |
| Social context, job or money worries | 4 | Social context: 5 unvoiced vs 3 voiced items (8 patients). In primary care, 80% of emotional clues concerned psychological or social issues, and doctors responded positively in 21% of cases | Proud / timid: 4. Open: 3 | [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246) (Table 1); [Levinson 2000 JAMA](https://doi.org/10.1001/jama.284.8.1021) (abstract, results) |
| Recreational drugs | 3 to 4 | No primary figure read. Same mechanism as alcohol and smoking **[extrapolated]** | Young persona: 3. Older or job-at-risk persona: 4 | Level **[extrapolated]**; reasons from [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) |
| Sexual history | 4 | No primary figure read. Embarrassment was the most common reason for withholding sensitive threats (72.7% / 70.9% of those who withheld) **[extrapolated to this category]** | Timid: high threshold. Open: 3 | [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277) (results, reasons) |
| Depression, low mood | 4 | 38.1% / 29.0% of those with depression had not told their clinician | Anxious / timid: high threshold. Open: 3 | [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277) (results) |
| Suicidal thoughts | 4 | 37.8% / 37.0% had not told their clinician | All personas: 4 | [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277) (results) |
| Abuse, sexual assault | 4 | Abuse withheld by 42.2% / 42.3%; sexual assault by 28.8% / 41.6%. Among abused women, 42% had talked to a clinician; direct questioning OR 4.6; concern about confidentiality was linked to not talking (OR 0.7) | All personas: 4. Never volunteered | [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277) (results); [Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians) (abstract, results) |

Paired numbers "x / y" are the younger (MTurk) and older (SSI) samples of the Levy surveys.

## 3. Patient relevance (was "importance to share")

**What it is.** How relevant the patient *thinks* a fact is to their problem. This is separate from difficulty (how sensitive it is) and from `clinical_weight` (how much the student needs it). It never enters the score: a fact the patient finds irrelevant, such as heavy drinking, can still be critical to find, and missing it then costs in full.

**Why.** Patients leave things out not only because they are embarrassing but because they think they don't matter. "Perception of disclosure as unimportant" and "lack of inquiry" are named reasons for not mentioning complementary medicine ([Foley 2019](https://doi.org/10.1038/s41598-018-38279-8), abstract). In contrast, symptoms, which patients see as the point of the visit, were mostly voiced ([Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246), Table 1).

**Field:** `patient_relevance`: `low` | `medium` | `high` per fact, set by the case author.

| Value | Patient's view | Example (Berger case) |
|---|---|---|
| high | "This is why I'm here" | Chest tightness, triggers |
| medium | "Might matter" | Radiation into the arm, father's heart attack |
| high, but hidden | "This is what I'm really afraid of" | Fear of losing his licence (level 4, so still never volunteered) |
| low | "Why would that matter?" | Job details, weekend beers, smoking; in other cases herbal tea or occasional painkillers |

**Effect (only on volunteering, never on answering) [extrapolated]:**

| patient_relevance | Multiplier on `none` and `open` columns | Effect on `direct` / `specific` |
|---|---|---|
| high | × 1.5 | none |
| medium | × 1.0 | none |
| low | × 0.3 | none |

This keeps it fair. Low relevance only means the patient won't bring it up; a student who asks gets the answer. It also teaches what the studies show: you have to ask.

## 4. Rapport model

Rapport is one number from 0 to 1, kept by code. Each student turn is classified (same gate call as the ask level) and rapport changes by the events below. It is shown in the debrief as a curve.

### 4.1 Start value

| Persona | Start | Threshold for level 3–4 facts |
|---|---|---|
| Open | 0.4 | 0.4 (already met: open patients share hidden facts on a specific question from the start) |
| Neutral | 0.3 | 0.5 |
| Anxious | 0.3 | 0.6 |
| Proud / stoic | 0.3 | 0.6 |
| Timid / socially anxious | 0.2 | 0.7 |

Thresholds as agreed. Start values **[guess]**; the timid start reflects the finding that socially anxious people disclose less ([Voncken & Dijk 2013](https://doi.org/10.1007/s10608-012-9449-4), abstract; small student sample, not patients).

### 4.2 Events that raise rapport

| Event (classified per student turn) | Δ | Cap | Basis |
|---|---|---|---|
| Greets, introduces self and role, confirms the patient's name | +0.05 | once | Calgary-Cambridge "initiating the session" includes rapport ([Wikipedia](https://en.wikipedia.org/wiki/Calgary%E2%80%93Cambridge_model)); patient.info: "Take care with the opening greeting, as this can set the scene" ([patient.info](https://patient.info/doctor/history-examination/history-taking), Setting) |
| Open question | +0.02 | +0.10 total | Calgary-Cambridge skills; patient.info prefers open questions ([patient.info](https://patient.info/doctor/history-examination/history-taking), Open questions) |
| Empathic reply to an emotional clue the patient just gave | +0.10 | once per clue | Clues occur in about half of visits, positive responses in 21% (primary care) to 38% (surgery) ([Levinson 2000](https://doi.org/10.1001/jama.284.8.1021)) |
| Asks about the patient's ideas, concerns or expectations | +0.05 | once each | Unvoiced worries and theories were linked to problem consultations ([Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246)) |
| Normalising or permission statement before a sensitive question ("Many people... is it OK if I ask about...?") | +0.05 | +0.10 total | Counters fear of judgement, a top reason (66.4% / 53.4%) ([Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277)) **[extrapolated: effect of the statement not measured]** |
| Confidentiality statement | +0.05 | once | Confidentiality concern linked to not disclosing, OR 0.7 ([Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians)); 57.1% / 52.7% did not want it in their record ([Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277)) **[extrapolated]** |
| Summarises or checks understanding | +0.03 | +0.06 total | patient.info, Summarising section ([patient.info](https://patient.info/doctor/history-examination/history-taking)) **[extrapolated: effect size]** |

### 4.3 Events that lower rapport

| Event | Δ | Basis |
|---|---|---|
| Judgemental or lecturing phrasing ("you really shouldn't...") | −0.15 | Not wanting to be judged or lectured: 66.4% / 53.4% of withholders ([Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277)) |
| Ignores an emotional clue (moves straight to the next closed question) | −0.05 | Missed opportunities ([Levinson 2000](https://doi.org/10.1001/jama.284.8.1021)) **[extrapolated: penalty]** |
| Unexplained medical jargon | −0.05 | **[guess]** |
| Interrupts the patient's opening story | −0.05 | patient.info: let the patient give their narrative first **[extrapolated: penalty]** |
| Asks for the same fact a fourth time or more, with no rapport gain since the last ask | −0.05 each | **[guess]** Repeating a question helps twice, then it feels like an interrogation |

Rapport is clamped to 0..1. No drift over time. All Δ values are **[guess]** and will be tuned with simulated students.

### 4.4 Worked check (neutral persona, start 0.3, threshold 0.5)

Greeting and name (+0.05), two open questions (+0.04), empathic reply to "my father was about my age when..." (+0.10), asks what worries him (+0.05) gives 0.54. So a good student crosses the threshold in about five to six turns. A student who asks only closed questions stays at 0.3 and can still find every level 1–2 fact, but level 3–4 facts come out only as deflections. That's the intended lesson.

## 5. Reveal model and fairness

Per student turn, for each fact not yet revealed, the gate sets an **ask level** (`none`, `open`, `direct`, `specific`).

**Fairness rules (deterministic, checked by the test harness):**
1. **Never volunteered.** Level 3 facts get 0 at `none`; level 4 facts get 0 at `none` and `open`. No persona or patient relevance changes this.
2. **The right question always works.** `specific` ask **and** rapport ≥ threshold → revealed, no dice. For level 1–2 facts a `direct` ask is enough at any rapport.
3. **Red-flag screening can't be lost to a roll.** Facts with `red_flag: true` are always answered on a `direct` ask **[extrapolated: so a student who asks the red-flag question is never punished by a roll]**. v2 also covered every fact with weight 3. That is dropped: a critical fact such as heavy smoking or drinking must be able to be minimised or hidden. Rule 2 keeps it findable, and the score charges the full clinical weight when it is missed.
3b. **Some patients open up on a question in the general direction [tentative].** For facts with `clinical_weight` 3, a `direct` ask is enough for the open persona, and for the anxious persona once rapport ≥ threshold. Neutral, proud and timid patients need a `specific` ask with rapport **[extrapolated: no study we read measured this by personality]**.
4. **Otherwise roll,** seeded per session: `p = P_base[level][ask] × persona_mod[level] × relevance_mod` on `none` / `open`, and `× reprobe_mod` instead of `relevance_mod` on `direct` / `specific`, capped at 1. Volunteering (`none`) is rolled once per fact per session, so small chances don't add up over many turns.

**P_base [guess]**

| Level | none | open | direct | specific, below threshold |
|---|---|---|---|---|
| 1 | 0.6 | 1.0 | 1.0 | 1.0 |
| 2 | 0.05 | 0.5 | 1.0 | 1.0 |
| 3 | 0 | 0.1 | 0.4 | 0.6 |
| 4 | 0 | 0 | 0.1 | 0.3 |

**persona_mod [extrapolated]**: open 1.3 on levels 3–4; neutral 1.0; anxious 0.8 / 0.6; proud 0.7 / 0.5; timid 0.6 / 0.4 (levels 3 / 4). Level 1–2: 1.0, except timid and proud 0.8 on `none`/`open` only.

**Scoring tie-in (so luck never decides the score):**
- A fact asked at `specific` but blocked by low rapport scores 0.75 credit and appears in the debrief as "asked well, build rapport first".
- Rapport events are logged per turn and given to the communication judge as evidence (rapport gained, clues answered, judgemental turns). So a student is rewarded for the right questions (coverage) **and** for the rapport approach (communication), even when a roll fails.

## 6. What makes disclosure more likely (summary)

| Factor | Evidence | Where it lives in the model |
|---|---|---|
| Direct, specific question | OR 4.6 for abuse disclosure ([Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians)); "lack of inquiry" ([Foley 2019](https://doi.org/10.1038/s41598-018-38279-8)) | Ask level; fairness rule 2 |
| Not being judged | Top reasons for withholding ([Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293); [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277)) | Rapport −0.15 for judgemental phrasing; +0.05 normalising |
| Responding to emotional clues | ([Levinson 2000](https://doi.org/10.1001/jama.284.8.1021)) | Rapport +0.10; `emotional_cue` field |
| Confidentiality | ([Rodriguez 2001](https://mdedge.com/content/factors-associated-disclosure-intimate-partner-abuse-clinicians); [Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277)) | Rapport +0.05 |
| Patient thinks it matters | ([Foley 2019](https://doi.org/10.1038/s41598-018-38279-8); [Barry 2000](https://doi.org/10.1136/bmj.320.7244.1246)) | `patient_relevance` |

## 7. Personality and patient factors

| Factor | Evidence | Strength |
|---|---|---|
| Social anxiety | High socially anxious participants self-disclosed less in both tasks; self-disclosure was the strongest predictor of how likeability developed ([Voncken & Dijk 2013](https://doi.org/10.1007/s10608-012-9449-4), abstract) | Small sample of female students, not patients |
| Openness, extraversion | Openness (β 0.14) and extraversion (β 0.12) predicted more breadth of disclosure; conscientiousness (−0.12) and agreeableness (−0.07) less ([Caci 2019](https://doi.org/10.1177/2158244019856948), Table 3) | 958 people, but Facebook profiles and tiny effects (R² 0.05) |
| Sex, age, health | Women, younger people and (in the older sample) people in poorer health were more likely to withhold ([Levy 2019](https://doi.org/10.1001/jamanetworkopen.2019.9277), risk factors; same pattern reported for [Levy 2018](https://doi.org/10.1001/jamanetworkopen.2018.5293) via [AJMC](https://www.ajmc.com/view/most-patients-have-held-back-the-truth-from-doctors-jama-results-show)) | Two large online surveys |

No study we found measured personality against what patients tell doctors specifically, so the persona modifiers are design choices.

## 8. Citation check log (27 Nov)

Every row was re-checked against the source page. Corrections from v1:
- **Barry 2000:** v1 said "14 of 20 patients left worries unvoiced". Wrong. Table 1 counts **items**, not patients: 14 unvoiced vs 11 voiced items, among 20 patients who had such worries. Same fix for theories (12 vs 12, 21 patients), social context (5 vs 3, 8 patients) and symptoms (9 vs 32, 33 patients).
- **HPC items:** v1 cited patient.info for symptom details, but patient.info lists only "history of presenting complaint" and not the individual items. Now sourced from the SOCRATES mnemonic (Wikipedia).
- **Calgary-Cambridge:** v1 said it teaches "open-to-closed questioning". The page we could read does not say that; now we cite only what it says (stages; 71 skills incl. active listening, asking about ideas and beliefs, empathy). The official Calgary-Cambridge PDF was blocked.
- **Levy 2018:** no diet percentage exists in the summaries; removed. Sample sizes differ between press release (2,011 + 2,499) and AJMC (2,013 + 2,685); we say "about 4,500". Full paper was behind a bot check; DOI given so the team can check.
- **Sayner 2015:** the two predictors apply to different outcomes (newly prescribed → percent adherence; male → timing adherence); now stated separately.
- **Shipton 2009:** clarified that the sample is pregnant women in Scotland, and the 40% / 22% are shares of smokers within each deprivation group.
- **Rodriguez 2001:** OR 0.7 is for confidentiality concern and *not* talking to a clinician; wording fixed.
- **Removed:** the "talking to a computer" study.

## 9. Gaps

- No primary figures for sexual history or recreational drugs.
- SOCRATES and the history structure come from Wikipedia summaries. A TUM or German OSCE history-taking checklist would be the best source for expected items, if the team can get one.
- Most data is from US or UK samples. German patients may differ **[unknown]**.
