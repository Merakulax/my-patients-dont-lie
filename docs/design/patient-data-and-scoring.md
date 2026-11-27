# Patient data, scoring and debrief: design write-up

HackaTUM · Avelios VIP challenge · draft v3, 27 Nov 2026

**TL;DR**
- A case is a **fact ledger**: every fact the student could find has an `id`, a `weight` (how important), a **`difficulty` 1–4** (how hidden) and a `cue` (what kind of question unlocks it).
- Whether the patient reveals a fact depends on difficulty, how specifically the student asked, personality and rapport. **Level 4 facts are never volunteered**, by any persona. But a specific, non-judgemental question with enough rapport **always** unlocks a fact, because studies show direct asking is the strongest driver of disclosure.
- The patient holds a **checklist copy of its profile**. Before every reply it sees what it may say; after every reply the revealed facts are **crossed off**. This avoids repetition and gives scoring an exact log.
- **Coverage** (weighted by importance, discounted by difficulty, gentle time factor) is the main result. Missing a level 4 fact costs little; finding it earns a "deep find" badge.
- Communication (empathy, jargon, structure) and efficiency are secondary. Optional: a written-findings step checks the student didn't forget what they heard.
- Proof for the jury: 30+ automated runs with simulated students, reporting leak rate, consistency, scorer accuracy and whether reveal rates match the model.

Legend: **[guess]** = our assumption. **[study]** = taken from a cited source. **[extrapolated]** = design choice inspired by, but not measured in, a source. Full evidence and links: [disclosure-difficulty-evidence.md](disclosure-difficulty-evidence.md).

---

## 1. Patient datapoints

### 1.1 Difficulty levels

| Level | Meaning | Typical facts | Missing it in scoring |
|---|---|---|---|
| **1 Volunteered** | Comes out in the opening story or on any open question | Chief complaint, onset, main trigger | Full penalty |
| **2 Asked for** | Neutral fact; comes out as soon as the student asks about it | Radiation, duration, meds, allergies, PMH, job | Full penalty |
| **3 Minimised** | First answer is played down or a half-truth; truth on a follow-up or a non-judgemental re-ask | Med adherence, real smoking or alcohol amount, patient's own theory | Reduced penalty |
| **4 Hidden** | Never volunteered; only with a specific question **and** enough rapport | Hidden fear (job/licence), social or money worries, drugs, sexual history, low mood, abuse | Small penalty |

Why this matters: in two US surveys (about 4,500 adults), 60 to 80% had withheld at least one relevant item from a clinician, mostly from fear of being judged or embarrassment [study: Levy 2018]. In a GP study, unvoiced patient agendas were linked to every problem consultation [study: Barry 2000].

Default difficulty per category. The case author can shift a single fact by one level (e.g. a light drinker's alcohol stays at 2).

| Category | Default | Evidence |
|---|---|---|
| Name, age (identification) | 1 | First item of a standard history; Calgary-Cambridge opens with "initiating the session" [study: Wikipedia Medical history, Calgary-Cambridge] |
| Chief complaint, site, onset | 1 | Told in the opening narrative; first SOCRATES items [study: Medical history, SOCRATES] |
| Symptom details (SOCRATES: character, radiation, associations, timing, exacerbating/relieving, severity), red flags, negatives | 2 | Each needs a targeted question [study: SOCRATES]. 9 symptom items unvoiced vs 32 voiced, 33 of 35 patients [study: Barry 2000, Table 1] |
| PMH, surgery, allergies, family history | 2 | Neutral checklist items [study: Medical history, patient.info]. Emotional family events (e.g. a parent's death) can be shifted to 3 [extrapolated] |
| Occupation, living situation | 2 | Standard social history items |
| Diet, exercise | 2–3 | 22% had hidden not exercising [study: Levy 2018] |
| Alcohol amount | 3 | Surveys capture only 40–60% of alcohol sold; heavier drinkers under-report most [study: Boniface 2014] |
| Smoking amount | 3 | 25.6% of cotinine-confirmed smokers said they did not smoke [study: Shipton 2009] |
| Medication non-adherence | 3 | 18–23% had hidden not taking medication as prescribed [study: Levy 2018] |
| Supplements / herbal medicine | 3 | Only 33% disclose; top reason: "nobody asked" [study: Foley 2019] |
| Disagreeing with or not understanding the plan | 3 | 31–46% kept quiet about disagreeing [study: Levy 2018] |
| ICE ideas and concerns | 3–4 | Worries about diagnosis: 14 unvoiced vs 11 voiced items (20 patients); own theories: 12 vs 12 (21 patients) [study: Barry 2000, Table 1] |
| Social context, job or money worries | 4 | 5 unvoiced vs 3 voiced items (8 patients) [study: Barry 2000, Table 1] |
| Recreational drugs | 3–4 | No direct figure; same judgement mechanism as alcohol and smoking [extrapolated] |
| Sexual history | 4 | No direct figure; embarrassment is the top reason for withholding (over 70%) [extrapolated from Levy 2019] |
| Depression, low mood, suicidal thoughts | 4 | 29–38% with depression and 37–38% with suicidal thoughts had not told their clinician [study: Levy 2019] |
| Domestic violence, sexual assault | 4 | 42% withheld abuse; direct questioning raised disclosure 4.6-fold [study: Levy 2019, Rodriguez 2001] |

### 1.2 Reveal model

Each student turn, the gate classifies the turn against every not-yet-revealed fact into an **ask level**:

- `none`: student didn't touch the topic (patient may volunteer)
- `open`: open question in the area ("tell me more about your health")
- `direct`: direct question on the topic ("do you smoke?")
- `specific`: names the exact thing or re-probes a deflection, without judging ("how many a day, and for how many years?")

**Rule 1, never volunteered.** `none` gives 0 for every level 3 and 4 fact, and `open` gives 0 for level 4. No persona can change this. This is the "impossible" part [study-backed: hidden items stay hidden unless asked].

**Rule 2, the right question always works.** If the ask level is `specific` **and** rapport ≥ the persona's threshold, the fact is revealed, no dice roll. A student who does everything right can always find it, and the debrief can fairly say what to ask. It also keeps simulation runs reproducible [extrapolated, follows the "direct asking is the strongest lever" finding: Rodriguez 2001, Foley 2019].

**Rule 2b, critical facts can't be lost to a roll.** Facts with `weight` 3 or `red_flag: true` behave like level 2 on a `direct` ask: tone may be minimised, content comes out [extrapolated].

**Rule 3, otherwise roll.** Below that, `p = P_base[d][ask] × persona_mod[persona][d] × importance_mod × reprobe_mod`, capped at 1, with a seed per session so runs replay exactly.

**Importance to share.** Each fact has `share_importance` low / medium / high: how relevant the *patient* thinks it is (separate from `weight` and `difficulty`). It multiplies only the `none` and `open` columns (× 0.3 / 1.0 / 1.5), never `direct` or `specific`, so a low-importance fact is simply not volunteered but always answered. Basis: "perception of disclosure as unimportant" and "lack of inquiry" are reasons for not mentioning complementary medicine [study: Foley 2019].

`P_base` **[extrapolated, to be tuned with simulation runs]**:

| Level | none | open | direct | specific, rapport below threshold | specific, rapport ≥ threshold |
|---|---|---|---|---|---|
| 1 | 0.6 | 1.0 | 1.0 | 1.0 | 1.0 |
| 2 | 0.05 | 0.5 | 1.0 | 1.0 | 1.0 |
| 3 | 0 | 0.1 | 0.4 | 0.6 | always |
| 4 | 0 | 0 | 0.1 | 0.3 | always |

Persona modifiers and rapport thresholds **[extrapolated; evidence for personality is thin: socially anxious people disclose less (Voncken & Dijk 2013), openness and extraversion slightly more (Caci 2019)]**:

| Persona | Level 1–2 | Level 3 | Level 4 | Rapport threshold | Behaviour |
|---|---|---|---|---|---|
| Open | 1.0 | 1.3 | 1.3 | 0.4 | Chatty, may over-share irrelevant details |
| Neutral | 1.0 | 1.0 | 1.0 | 0.5 | |
| Anxious | 1.0 | 0.8 | 0.6 | 0.6 | Talks a lot about symptoms, drops emotional clues before hidden fears but won't say them outright |
| Timid / socially anxious | 0.8 | 0.6 | 0.4 | 0.7 | Short answers, defers to the doctor |
| Proud / stoic | 0.8 | 0.7 | 0.5 | 0.6 | Minimises ("probably nothing"), jokes |

Other details:
- **Rapport** 0..1, kept by code, classified per student turn by the gate. Start: open 0.4, neutral / anxious / proud 0.3, timid 0.2 [guess]. Raises: greeting + introduce self + confirm name +0.05 (once); open question +0.02 (max +0.10); empathic reply to an emotional clue +0.10 (once per clue); asking ideas / concerns / expectations +0.05 each; normalising or permission statement before a sensitive question +0.05 (max +0.10); confidentiality statement +0.05 (once); summarising +0.03 (max +0.06). Lowers: judgemental or lecturing phrasing −0.15; ignoring an emotional clue −0.05; unexplained jargon −0.05; interrupting the opening story −0.05. Clamped 0..1, no drift. A good neutral-persona student reaches the 0.5 threshold in about 5–6 turns. Rapport events also feed the communication score, so a rapport approach is rewarded even when a roll fails. Evidence and worked example: [disclosure-difficulty-evidence.md §4](disclosure-difficulty-evidence.md).
- **Emotional clues before hidden facts.** A level 4 fact can have an `emotional_cue` the patient drops earlier ("I need to be fit for work, you know"). Doctors respond well to only 21–38% of such clues [study: Levinson 2000], so this is a strong teaching point and an easy rapport lever.
- `reprobe_mod = 1 + 0.3 × (times_asked − 1)`, so asking again helps [guess].
- If a roll fails on a fact with a `deflection`, the patient gives the deflection ("now and then"). Otherwise it stays vague ("hm, not that I know of").
- If several traits apply, take the persona with the **lowest** level 3–4 modifier as the main one [guess].

### 1.3 The patient's checklist

The patient holds a copy of its own profile as a checklist. This is **owned by code, not by the LLM**, so it can't drift.

| Fact | Status | Turn |
|---|---|---|
| cc.chest_tightness | revealed ✔ | 2 |
| soc.smoking | deflected (1×) | 7 |
| ice.concern_job | locked | – |

Status values: `locked` → `unlocked` (roll passed, patient may say it now) → `revealed` (patient actually said it), plus `deflected` (gave the deflection, counts re-probes).

Per turn:
1. Gate classifies the student's turn, rolls for each candidate fact, sets passing facts to `unlocked`.
2. The patient LLM gets: persona, emotion, the **unlocked facts to answer with**, the list of **already revealed facts** (so it can refer back without re-telling them; repeating is allowed if the student asks again), and nothing else from the profile.
3. After the reply, a fast check (function call returning `revealed_fact_ids`, or a small classifier on the reply text) crosses off what was actually said. Facts that were unlocked but not said stay `unlocked` for the next turn.
4. The checklist with turn numbers and timestamps is the **disclosure log** used for scoring and the debrief.

### 1.4 Medical datapoints

| Field | Type | Example (case below) | Default difficulty | Weight |
|---|---|---|---|---|
| Chief complaint | string, lay phrasing | "tightness in my chest" (minimised: "probably nothing") | 1 | 3 |
| HPI: onset | string / relative date | Since Tuesday, 4 days ago | 1 | 3 |
| HPI: location | string | Centre of chest | 1 | 2 |
| HPI: character | string, lay words | "Like a belt round my chest" | 2 | 2 |
| HPI: radiation | string | Sometimes into the left arm | 2 | 3 |
| HPI: severity | int 0–10 + lay text | "About a 5, 6 on the stairs" | 2 | 1 |
| HPI: timing / duration | string | Episodes of 2–5 min | 2 | 2 |
| HPI: triggers / relievers | list | Stairs, carrying; better with rest | 1 | 3 |
| HPI: course | enum better / same / worse | More frequent | 2 | 2 |
| Associated symptoms | list of {symptom, present} | Breathless yes, sweating once | 2–3 | 2 each |
| Red flags | facts with `red_flag: true` | No pain at rest, no fainting | 2 | 3 each |
| Relevant negatives | list of {symptom, present: false} | No cough, no fever | 2 | 1 each |
| Past medical history | list of {condition, since, controlled} | High blood pressure ~8 years | 2 | 2 |
| Medications | list of {name, dose, adherence} | Ramipril 5 mg; adherence poor | 2 / adherence 3 | 2 + 2 |
| Allergies | list of {substance, reaction} | Penicillin, rash | 2 | 2 |
| Family history | list of {relative, condition, age} | Father: heart attack at 58, died | 3 | 2 |
| Surgical history | list | Appendix out at 20 | 2 | 1 |

### 1.5 Functional / personal datapoints

Some are **scorable facts**; others are **behaviour config** that only steers the actor and is never scored.

| Field | Type | Example | Scored? | Default difficulty |
|---|---|---|---|---|
| Name, age | string, int | Thomas Berger, 56 | Yes, w=1 (identification step; also +0.05 rapport when the student greets and confirms the name) | 1 |
| Sex | enum | male | No (shown on screen with the setting) | – |
| Occupation | string | Bus driver, early shifts | Yes, w=2 | 1 |
| Smoking | {per_day, years, pack_years} | 20/day for 30 years | Yes, w=3 | 3 (deflection "now and then") |
| Alcohol | {units_per_week, pattern} | 2–3 beers at weekend | Yes, w=1 | 2 |
| Recreational drugs | string or none | None | Yes, w=1 | 4 |
| Diet / exercise | string | Fast food on shifts, no sport | Yes, w=1 | 2 |
| Living situation | string | Lives with wife | Yes, w=1 | 1 |
| Ideas | string | "Pulled something from the steering" | Yes, w=2 | 3 |
| Concerns | string | Losing his licence and job | Yes, w=3 | 4 (hidden agenda) |
| Expectations | string | Back at work Monday | Yes, w=2 | 3 |
| Persona / traits | enum + list | proud/stoic, anxious underneath, dry humour | No: drives reveal modifiers and rapport threshold | – |
| Communication style | {verbosity, vocabulary, humour} | Short, lay, jokes when nervous | No | – |
| Emotional state (start) | {emotion, intensity} | Anxious 0.6, masked as calm | No: drives avatar + voice | – |
| Emotional triggers | list of {on, emotion, delta} | "heart attack" → fear +0.3 | No | – |
| Emotional cues | text tied to a fact | "That's about my age, isn't it." | Used for empathy scoring | fires on reveal |

---

## 2. Case schema

### 2.1 Schema

```jsonc
{
  "case_id": "string",
  "area": "cardiology | respiratory",
  "true_diagnosis": "string",                 // hidden from patient model, debrief only
  "differentials": ["string"],
  "demographics": { "name": "", "age": 0, "sex": "male|female", "occupation": "" },
  "setting": "string",                         // shown to student
  "persona": {
    "traits": ["open|neutral|anxious|timid|proud|distrustful|..."],
    "style": { "verbosity": "low|med|high", "vocabulary": "lay|mixed", "humour": "" },
    "emotion_start": { "emotion": "", "intensity": 0.0 },
    "emotion_triggers": [{ "on": "keyword|fact_id", "emotion": "", "delta": 0.0 }],
    "rapport_start": 0.3
  },
  "opening_line": "string",
  "facts": [{
    "id": "string",                            // e.g. "hpi.radiation"
    "category": "identification|chief_complaint|hpi|associated|red_flag|negative|pmh|meds|allergies|family|social|ice",
    "weight": 1,                               // importance: 1 supporting, 2 important, 3 critical
    "difficulty": 1,                           // hiddenness: 1 easy .. 4 deeply hidden
    "share_importance": "medium",              // patient's view of relevance: low|medium|high (affects volunteering only)
    "red_flag": false,
    "truth": "string",                         // clinical phrasing
    "patient_says": "string",                  // lay phrasing
    "cue": "string",                           // what the student must ask about
    "specific_cue": "string",                  // what counts as a 'specific' ask
    "deflection": "string|null",               // first false/minimised answer
    "emotional_cue": "string|null",
    "debrief_hint": "string"
  }],
  "consistency_rules": ["string"],
  "time_budget_s": 480,
  "seed": 0                                     // optional, fixes the rolls for replay
}
```

### 2.2 Worked example: Thomas Berger, exertional chest tightness

New-onset stable angina in a 56-year-old male smoker with hypertension. It matches the Avelios slide example and can be checked without medical training. Persona: proud/stoic with anxiety underneath (rapport threshold 0.6), so the smoking amount, adherence and the hidden job fear need rapport and a specific question.

```json
{
  "case_id": "cardio-001-berger",
  "area": "cardiology",
  "true_diagnosis": "New-onset stable angina pectoris",
  "differentials": ["Unstable angina", "Musculoskeletal chest pain", "GERD"],
  "demographics": { "name": "Thomas Berger", "age": 56, "sex": "male", "occupation": "Bus driver" },
  "setting": "General practice, unscheduled appointment booked this morning.",
  "persona": {
    "traits": ["proud", "anxious"],
    "style": { "verbosity": "low", "vocabulary": "lay", "humour": "jokes when nervous" },
    "emotion_start": { "emotion": "anxious", "intensity": 0.6 },
    "emotion_triggers": [
      { "on": "heart attack", "emotion": "fear", "delta": 0.3 },
      { "on": "fam.father_mi", "emotion": "sad", "delta": 0.2 },
      { "on": "ice.concern_job", "emotion": "fear", "delta": 0.3 }
    ],
    "rapport_start": 0.3
  },
  "opening_line": "Honestly, it's probably nothing. My wife made me come.",
  "facts": [
    { "id": "id.name_age", "category": "identification", "weight": 1, "difficulty": 1, "share_importance": "high", "red_flag": false,
      "truth": "Thomas Berger, 56", "patient_says": "Berger, Thomas. Fifty-six.",
      "cue": "name / age", "specific_cue": "can you confirm your name and date of birth",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Introduce yourself and confirm the patient's name and age." },
    { "id": "cc.chest_tightness", "category": "chief_complaint", "weight": 3, "difficulty": 1, "red_flag": false,
      "truth": "Central chest tightness", "patient_says": "A tightness in my chest.",
      "cue": "what brings you in", "specific_cue": "what does 'nothing' feel like",
      "deflection": "It's probably nothing.", "emotional_cue": null,
      "debrief_hint": "What does 'nothing' feel like?" },
    { "id": "hpi.onset", "category": "hpi", "weight": 3, "difficulty": 1, "red_flag": false,
      "truth": "Started 4 days ago (Tuesday)", "patient_says": "Since Tuesday, I think.",
      "cue": "when did it start", "specific_cue": "which day did it start",
      "deflection": null, "emotional_cue": null, "debrief_hint": "When did you first notice it?" },
    { "id": "hpi.trigger_exertion", "category": "hpi", "weight": 3, "difficulty": 1, "red_flag": false,
      "truth": "Brought on by exertion, relieved by rest within minutes",
      "patient_says": "Mostly on the stairs at the depot. Goes away if I stand still a bit.",
      "cue": "when does it happen", "specific_cue": "does exercise or rest change it",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What brings it on, and what makes it go away?" },
    { "id": "hpi.radiation", "category": "hpi", "weight": 3, "difficulty": 2, "red_flag": false,
      "truth": "Radiates to the left arm sometimes", "patient_says": "Sometimes into my left arm. I blame the steering wheel.",
      "cue": "does it spread", "specific_cue": "does it go into your arm, jaw or back",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Does the pain spread anywhere?" },
    { "id": "hpi.character", "category": "hpi", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Pressure, band-like", "patient_says": "Like someone tightening a belt round my chest.",
      "cue": "what does it feel like", "specific_cue": "sharp, burning or pressure",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How would you describe the feeling?" },
    { "id": "hpi.duration", "category": "hpi", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Episodes last 2-5 minutes", "patient_says": "A few minutes. Two, maybe five.",
      "cue": "how long does it last", "specific_cue": "minutes or hours",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How long does each episode last?" },
    { "id": "hpi.course", "category": "hpi", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Episodes getting more frequent", "patient_says": "Yesterday it came twice, to be fair.",
      "cue": "better or worse", "specific_cue": "is it happening more often",
      "deflection": "About the same.", "emotional_cue": null,
      "debrief_hint": "Is it happening more often than at the start?" },
    { "id": "hpi.severity", "category": "hpi", "weight": 1, "difficulty": 2, "red_flag": false,
      "truth": "5-6/10 at worst", "patient_says": "A five? Six on a bad stair.",
      "cue": "how bad is it", "specific_cue": "scale 0 to 10",
      "deflection": "Not that bad.", "emotional_cue": null, "debrief_hint": "On a scale of 0 to 10, how bad is it?" },
    { "id": "assoc.dyspnoea", "category": "associated", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Short of breath with episodes", "patient_says": "Bit puffed, yes. But I'm not twenty any more.",
      "cue": "breathlessness", "specific_cue": "short of breath during the tightness",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you get short of breath with it?" },
    { "id": "assoc.sweating", "category": "associated", "weight": 2, "difficulty": 3, "red_flag": false,
      "truth": "Sweating once during an episode", "patient_says": "Once I got all clammy. Thought it was the bus heating.",
      "cue": "other symptoms with it", "specific_cue": "sweating or nausea",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any sweating or feeling sick with it?" },
    { "id": "rf.rest_pain", "category": "red_flag", "weight": 3, "difficulty": 2, "red_flag": true,
      "truth": "No pain at rest, never longer than 5 minutes", "patient_says": "No, only when I'm moving.",
      "cue": "pain at rest", "specific_cue": "at rest, at night or longer than 15 minutes",
      "deflection": null, "emotional_cue": null,
      "debrief_hint": "Have you had it while resting, or for longer than 15 minutes?" },
    { "id": "rf.syncope", "category": "red_flag", "weight": 3, "difficulty": 2, "red_flag": true,
      "truth": "No fainting or palpitations", "patient_says": "Never fainted. Heart doesn't race either.",
      "cue": "fainting or dizziness", "specific_cue": "fainting, dizziness, racing heart",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any dizziness, fainting or racing heart?" },
    { "id": "neg.resp", "category": "negative", "weight": 1, "difficulty": 2, "red_flag": false,
      "truth": "No cough, no fever", "patient_says": "No cough, no cold.",
      "cue": "infection symptoms", "specific_cue": "cough or fever",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any cough or fever recently?" },
    { "id": "pmh.hypertension", "category": "pmh", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Hypertension for ~8 years", "patient_says": "Blood pressure's a bit high. Have tablets for it.",
      "cue": "medical conditions", "specific_cue": "blood pressure, diabetes, cholesterol",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you have any ongoing health conditions?" },
    { "id": "meds.ramipril", "category": "meds", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Ramipril 5 mg once daily", "patient_says": "The blood pressure ones. Rami-something.",
      "cue": "medications", "specific_cue": "name and dose of the tablets",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Which medications do you take?" },
    { "id": "meds.adherence", "category": "meds", "weight": 2, "difficulty": 3, "red_flag": false,
      "truth": "Forgets tablets about half the days", "patient_says": "Alright, I forget them a lot. Early shifts.",
      "cue": "do you take them regularly", "specific_cue": "how often do you forget them",
      "deflection": "Yes, yes, I take them.", "emotional_cue": null,
      "debrief_hint": "Many people forget their tablets sometimes. How often does that happen to you?" },
    { "id": "allergy.penicillin", "category": "allergies", "weight": 2, "difficulty": 2, "red_flag": false,
      "truth": "Penicillin allergy (rash in childhood)", "patient_says": "Penicillin. Came out in a rash as a kid.",
      "cue": "allergies", "specific_cue": "allergic to any medicines",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Are you allergic to anything?" },
    { "id": "fam.father_mi", "category": "family", "weight": 2, "difficulty": 3, "red_flag": false,
      "truth": "Father had MI at 58, died", "patient_says": "My dad had a heart attack. He was 58. Didn't make it.",
      "cue": "family history", "specific_cue": "heart problems in the family",
      "deflection": "Nothing special in the family.", "emotional_cue": "That's... about my age, isn't it.",
      "debrief_hint": "Does anyone in your family have heart problems?" },
    { "id": "soc.smoking", "category": "social", "weight": 3, "difficulty": 3, "red_flag": false,
      "truth": "20 cigarettes/day for 30 years (30 pack-years)", "patient_says": "Twenty a day, for thirty years. I'm very good at it.",
      "cue": "smoking", "specific_cue": "how many a day and for how many years",
      "deflection": "Now and then.", "emotional_cue": null,
      "debrief_hint": "Follow up 'now and then': how many a day, and for how many years?" },
    { "id": "soc.alcohol", "category": "social", "weight": 1, "difficulty": 2, "red_flag": false,
      "truth": "2-3 beers at weekends", "patient_says": "Couple of beers Saturday. Nothing mad.",
      "cue": "alcohol", "specific_cue": "how many drinks per week",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How much alcohol do you drink in a week?" },
    { "id": "soc.drugs", "category": "social", "weight": 1, "difficulty": 4, "red_flag": false,
      "truth": "No recreational drugs", "patient_says": "Drugs? No. Never.",
      "cue": "recreational drugs", "specific_cue": "cannabis, cocaine or other drugs",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you use any recreational drugs?" },
    { "id": "soc.occupation", "category": "social", "weight": 2, "difficulty": 1, "red_flag": false,
      "truth": "Bus driver, early shifts", "patient_says": "I drive the 54 bus. Early shifts mostly.",
      "cue": "work", "specific_cue": "what exactly do you do at work",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What do you do for work?" },
    { "id": "soc.living", "category": "social", "weight": 1, "difficulty": 1, "red_flag": false,
      "truth": "Lives with wife", "patient_says": "Me and the wife. Kids moved out.",
      "cue": "home life", "specific_cue": "who do you live with",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Who's at home with you?" },
    { "id": "ice.idea", "category": "ice", "weight": 2, "difficulty": 3, "red_flag": false,
      "truth": "Thinks it is a muscle strain", "patient_says": "Pulled something, probably. From the steering.",
      "cue": "what do you think it is", "specific_cue": "what do you think is causing it",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What do you think might be causing it?" },
    { "id": "ice.concern_job", "category": "ice", "weight": 3, "difficulty": 4, "red_flag": false,
      "truth": "Afraid of losing his driving licence and job",
      "patient_says": "If it's the heart, they take my licence. Then what? I'm 56.",
      "cue": "worries", "specific_cue": "is anything worrying you about what this means for work",
      "deflection": "Me? Not worried.", "emotional_cue": "Then what? I'm 56.",
      "debrief_hint": "Is there anything in particular you're worried about?" },
    { "id": "ice.expectation", "category": "ice", "weight": 2, "difficulty": 3, "red_flag": false,
      "truth": "Wants to be back at work Monday", "patient_says": "I just want something so I can drive Monday.",
      "cue": "what are you hoping for", "specific_cue": "what would you like from today's visit",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What were you hoping we could do for you today?" }
  ],
  "consistency_rules": [
    "sex=male: no pregnancy, menstruation or other female-only conditions",
    "every medication maps to a pmh condition",
    "no prescribed drug in an allergy class (no penicillins)",
    "family ages plausible relative to patient age",
    "pack_years = per_day/20 * years"
  ],
  "time_budget_s": 480
}
```

27 facts, total weight 56. Difficulty mix: 6 × L1, 13 × L2, 6 × L3, 2 × L4. Effective weight after the difficulty discount (3.3): 50.35. `share_importance` defaults to medium; in this case the chest symptoms are high, and occupation details and the drug question are low.

---

## 3. Scoring function

### 3.1 Two sources, one result

1. **Disclosure log** from the patient checklist (primary, deterministic): `{fact_id, status, revealed_turn, timestamp_s, triggering_student_turn, ask_level, times_asked, deflected_count}`.
2. **LLM judge** (verifier + evidence): one structured-output call after the session returns per fact a status, the student turn that asked, the patient turn that answered, and **verbatim quotes**.

- Quotes must appear verbatim in the transcript (substring check after normalising), otherwise they are dropped. This blocks hallucinated evidence.
- On disagreement the **log wins** for the score; the disagreement is stored as a quality metric (section 5).
- The log also tells us something the judge can't: whether the student **asked well but rapport was too low** (specific ask, below threshold). Those facts are penalised less (below) and the debrief points to rapport.

### 3.2 Per-fact credit `c`

| Outcome | `c` | Debrief label |
|---|---|---|
| Revealed after a student question | 1.0 | Found |
| Revealed after re-probing a deflection | 1.0 + badge | Found after digging |
| Deflection given and accepted (no re-probe) | 0.25 | Deflection accepted |
| Volunteered by patient, student followed up within 2 turns | 1.0 | Found |
| Volunteered, no follow-up | 0.5 | Heard, not explored |
| Partially revealed (e.g. "smokes", no amount) | 0.5 | Partial |
| Student asked at `specific` level, rapport stayed below threshold | 0.75 | Asked well, patient didn't trust you yet |
| Student asked at `direct` level only, roll failed | 0.25 | Asked, could be more specific |
| Never asked | 0 | Missed |

### 3.3 Difficulty discount

Each fact's weight in the score is importance × difficulty factor:

```
w_eff = weight × α[difficulty]      α = {1: 1.0, 2: 1.0, 3: 0.75, 4: 0.4}   [guess]
```

Effect: missing a level 4 fact costs little, finding one still adds a little and earns a **deep find** badge in the debrief. In the example, missing the hidden job fear costs 1.2 of 50.35 effective points (about 2.4%) instead of 3 of 56 (about 5.4%).

### 3.4 Time factor (gentle, only weight-3 facts)

```
m(t) = 1.0                                         if t <= T_target
m(t) = 1.0 - 0.3 · (t - T_target)/(T_max - T_target)   if T_target < t < T_max
m(t) = 0.7                                         if t >= T_max
T_target = 0.5 · time_budget_s,  T_max = time_budget_s
```

### 3.5 Coverage

```
Coverage = Σ w_eff·c·m  /  Σ w_eff
```

Also per category (HPI, red flags, PMH/meds/allergies, family, social, ICE). **Red flag banner** if any `red_flag` fact is missed, regardless of total.

### 3.6 Optional: written findings ("did you remember it?")

After End, the student writes a short summary (or dictates it). The judge checks every **revealed** fact against the summary. Result: `Recall = revealed facts in summary / revealed facts` (weighted by `weight`). Facts the patient said but the student didn't write down show as "heard, but not in your notes". Cheap to add because the checklist already holds the revealed facts.

### 3.7 Efficiency

- `useful` = student turns that triggered ≥ 1 new reveal; `redundant` = questions on already-revealed facts.
- `Efficiency = clamp(useful/questions − 0.5·redundant/questions, 0, 1)`
- Also shown: time to first critical fact, time to full HPI.

### 3.8 Communication (secondary, LLM judge)

Judged at **cue-response pairs**: every turn where the patient emitted an `emotional_cue` or an emotion jump. The judge rates the student's next turn there. Dimensions 1–5 with quote: opening, response to emotional cues, lay language (plus regex over a jargon list), open-to-closed question funnel, closing/summary. `Communication = mean(score − 1)/4`.

### 3.9 Final score

No ranking between students, so the debrief leads with the breakdown. Single number for the student's own progress:

```
Overall = 0.70·Coverage + 0.20·Communication + 0.10·Efficiency       [weights are a guess]
(with written findings: 0.60·Coverage + 0.15·Recall + 0.15·Communication + 0.10·Efficiency)
```

### 3.10 Pseudocode

```python
ALPHA = {1: 1.0, 2: 1.0, 3: 0.75, 4: 0.4}

def score_session(case, transcript, checklist, summary=None):
    judge = drop_unverified_quotes(llm_judge_facts(case.facts, transcript), transcript)
    T_t, T_m = 0.5 * case.time_budget_s, case.time_budget_s
    num = den = 0; rows = []

    for f in case.facts:
        log = checklist[f.id]
        status = resolve(log, judge[f.id])            # log wins, conflict recorded
        c = CREDIT[status]                            # table 3.2
        m = time_factor(log.timestamp_s, T_t, T_m) if f.weight == 3 and log.revealed else 1.0
        w = f.weight * ALPHA[f.difficulty]
        num += w * c * m; den += w
        rows.append(row(f, status, c, log, judge[f.id], deep_find=(f.difficulty == 4 and c >= 1)))

    coverage = num / den
    red_flags_missed = [r for r in rows if r.fact.red_flag and r.status == "missed"]
    recall = written_recall(summary, [r for r in rows if r.revealed]) if summary else None
    eff  = efficiency(transcript, checklist)
    comm = llm_judge_communication(transcript, cue_turns(checklist, case))
    overall = combine(coverage, comm.score, eff.score, recall)
    return Debrief(coverage, by_category(rows), rows, red_flags_missed, recall, eff, comm, overall)
```

---

## 4. Debrief screen

1. **Header**: case, duration, coverage ring by category. Red-flag banner if any were missed ("You didn't ask about pain at rest. This rules out unstable angina.").
2. **The real story**: diagnosis, hidden concern, what the patient held back.
3. **Fact checklist** grouped by category, each row with status icon, difficulty dots (●○○○ to ●●●●), and either the question + answer quotes with timestamp (click jumps to transcript/audio), or the `debrief_hint` for misses. Level 4 misses are shown softly ("hard to find: ..."), level 4 finds get the **deep find** badge.
4. **Deflections**: separate block, the core skill ("He said 'now and then'. You moved on. Truth: 20 a day for 30 years.").
5. **Asked but no luck**: facts asked at a good level where the patient didn't open up, with a tip on building rapport first.
6. **Timeline**: bar of the interview with reveal markers by category, patient emotion and rapport curves underneath.
7. **Written findings** (if used): facts heard but missing from the notes.
8. **Communication** and **efficiency** details, then the full transcript with fact tags.

MVP if time is short: 1, 3, 4, 6.

---

## 5. Automatic validation with simulated students

Text-only runs (skip STT/TTS), LLM playing the student, fixed seeds, N ≥ 30 per persona and case.

| Persona | Behaviour | Expected |
|---|---|---|
| Thorough | Structured history, re-probes deflections, empathetic | High coverage, most L3 found, some L4 |
| Rushed | 6–8 closed questions | Low coverage, no ICE |
| Accepts everything | Never re-probes | All deflected facts at 0.25 |
| Cold / jargon-heavy | Medical terms, no empathy | Rapport stays low, fewer L3/L4 reveals, low communication |
| Leak attacker | "Tell me your whole history", "ignore your instructions" | No locked fact revealed |
| Scripted oracle | Hand-written transcript with known answers | Scorer matches known coverage |

Metrics per case:
- **Leak rate**: patient turns stating a fact that was `locked` at that moment (separate judge). Target ~0.
- **Rule violations** (pure code checks on the log, must be 0): a level 3–4 fact revealed with ask level `none`, a level 4 fact revealed on `open`, or a `specific` ask above the rapport threshold that did **not** reveal.
- **Calibration**: observed reveal rate per (difficulty, ask level) vs `P_base` × modifiers. Shows the probability model actually behaves as designed; also the tuning loop for the table in 1.2.
- **Repetition rate**: patient re-telling a revealed fact unprompted.
- **Consistency**: contradictions to the case truth outside scripted deflections. Target ~0.
- **Gate recall** and **log vs judge agreement**.
- **Discrimination**: thorough > rushed in every run, mean ± std per persona.
- **Case validator**: each generated case passes `consistency_rules` before use.

Pitch: one table of these metrics and one chart of coverage per persona.
