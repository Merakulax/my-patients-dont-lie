# Patient data, scoring and debrief: design write-up

HackaTUM · Avelios VIP challenge · draft v4.1, 27 Nov 2026

**Changes in v4 (quality review):** the three per-fact axes are now clearly separate and renamed (`clinical_weight`, `difficulty`, `patient_relevance`). The difficulty discount no longer applies to clinically critical facts. Rule 2b is narrowed to red flags. Volunteering is rolled once per fact instead of every turn. The example case, the tables and the pseudocode agree again. Open points for the team are in section 6.

**v4.1:** Sören's answers to the open points are applied: repeated asking now costs rapport, and a tentative Rule 2c lets open and anxious patients answer critical facts on a direct question.

**TL;DR**
- A case is a **fact ledger**. Every fact has three independent ratings: **`clinical_weight` 1–3** (how much the student needs it), **`difficulty` 1–4** (how hard the patient makes it) and **`patient_relevance`** (whether the patient thinks it matters).
- These do different jobs. Clinical weight drives the **score**. Difficulty and patient relevance drive only **what the patient says**. A fact can be hidden, seem unimportant to the patient and still be critical to find, such as heavy drinking.
- **Level 3 and 4 facts are never volunteered**, by any persona. But a specific, non-judgemental question with enough rapport **always** unlocks a fact, because studies show direct asking is the strongest driver of disclosure.
- The patient holds a **checklist copy of its profile**. Before every reply it sees what it may say; after every reply the revealed facts are **crossed off**. This avoids repetition and gives scoring an exact log.
- **Coverage** (weighted by clinical weight) is the main result. Missing a hard fact costs less **only if it is not critical**. Missing a critical fact always costs in full, however well hidden.
- Communication (empathy, jargon, structure) and efficiency are secondary. Optional: a written-findings step checks the student didn't forget what they heard.
- Proof for the jury: 30+ automated runs with simulated students, reporting leak rate, consistency, scorer accuracy and whether reveal rates match the model.

Legend: **[guess]** = our assumption. **[study]** = taken from a cited source. **[extrapolated]** = design choice inspired by, but not measured in, a source. Full evidence and links: [disclosure-difficulty-evidence.md](disclosure-difficulty-evidence.md).

---

## 1. Patient datapoints

### 1.1 Three separate ratings per fact

| Rating | Field | Question it answers | Whose view | Used for |
|---|---|---|---|---|
| **Clinical weight** | `clinical_weight` 1–3 | How much does the student need this for the diagnosis, for safety or for the plan? | Clinician (case author) | Scoring only |
| **Disclosure difficulty** | `difficulty` 1–4 | How hard does the patient make it (shame, fear of judgement)? | Patient | Reveal model. In scoring only a discount for non-critical facts (3.3) |
| **Patient relevance** | `patient_relevance` low / medium / high | Does the patient think it matters for today's problem? | Patient | Volunteering only. Never scoring, never answers to direct questions |

Clinical weight scale: **3 critical** (needed for the diagnosis or for safety; missing it could change what happens next), **2 important** (expected in a good history), **1 supporting** (completeness).

The three are set independently. Examples:

| Fact | Clinical weight | Difficulty | Patient relevance | What happens |
|---|---|---|---|---|
| Chest tightness on the stairs (Berger) | 3 | 1 | high | Told in the opening story. Missing it costs in full |
| Heavy daily drinking (generic example, e.g. a palpitations case) | 3 | 3–4 | low | Never volunteered, played down when asked. **Missing it still costs in full** |
| Two or three beers at the weekend (Berger) | 1 | 2 | low | Not volunteered, answered honestly when asked. Missing it costs little |
| 20 cigarettes a day for 30 years (Berger) | 3 | 3 | low | First answer "now and then". Missing the real amount costs in full |
| Fear of losing his licence (Berger) | 2 | 4 | high | It matters most to him, and he still hides it. Missing it costs little |
| Herbal sleep tea (generic example) | 1 | 2 | low | Only comes out when asked |

So "the patient doesn't think it matters" and "the patient hides it" never make a fact cheaper to miss on their own. Only the clinical weight decides how much a fact is worth.

### 1.2 Difficulty levels

| Level | Meaning | Typical facts |
|---|---|---|
| **1 Volunteered** | Comes out in the opening story or on any open question | Chief complaint, site, onset |
| **2 Asked for** | Neutral fact; comes out as soon as the student asks about it | Radiation, duration, meds, allergies, PMH, job |
| **3 Minimised** | First answer is played down or a half-truth; truth on a follow-up or a non-judgemental re-ask | Med adherence, real smoking or alcohol amount, patient's own theory |
| **4 Hidden** | Never volunteered; only with a specific question **and** enough rapport | Hidden fear (job/licence), social or money worries, drugs, sexual history, low mood, abuse |

Why this matters: in two US surveys (about 4,500 adults), 60 to 80% had withheld at least one relevant item from a clinician, mostly from fear of being judged or embarrassment [study: Levy 2018]. In a GP study, every problem consultation had at least one problem linked to an unvoiced patient agenda item [study: Barry 2000].

Default difficulty per category. The case author can shift a single fact by one level (e.g. a light drinker's alcohol stays at 2). The table says nothing about clinical weight, which is set per case.

**Nothing to hide, nothing to minimise.** Difficulty 3–4 is for facts where the patient has something to hide. If the true answer in a sensitive category is "none" (no drugs, no low mood), the fact gets difficulty 2: the patient just says no.

| Category | Default | Evidence |
|---|---|---|
| Name, age (identification) | 1 | First item of a standard history; Calgary-Cambridge opens with "initiating the session" [study: Wikipedia Medical history, Calgary-Cambridge] |
| Chief complaint, site, onset | 1 | Told in the opening narrative; first SOCRATES items [study: Medical history, SOCRATES] |
| Symptom details (SOCRATES: character, radiation, associations, timing, exacerbating/relieving, severity), red flags, negatives | 2 | Each needs a targeted question [study: SOCRATES]. 9 symptom items unvoiced vs 32 voiced, 33 of 35 patients [study: Barry 2000, Table 1] |
| PMH, surgery, allergies, family history | 2 | Neutral checklist items [study: Medical history, patient.info]. Emotional family events (e.g. a parent's death) can be shifted to 3 [extrapolated] |
| Occupation, living situation | 2 | Standard social history items [study: patient.info] |
| Diet, exercise | 2–3 | About 22% had not reported that they don't exercise; no diet figure [study: Levy 2018] |
| Alcohol amount | 3 | Surveys capture only 40–60% of alcohol sold; heavier drinkers under-report most [study: Boniface 2014] |
| Smoking amount | 3 | 25.6% of cotinine-confirmed smokers were not detected by self-report (pregnant women, Scotland) [study: Shipton 2009] |
| Medication non-adherence | 3 | 18–23% had not reported failing to take medication as prescribed [study: Levy 2018] |
| Supplements / herbal medicine | 3 | Only 33% disclose; reasons include not being asked and seeing it as unimportant [study: Foley 2019] |
| Disagreeing with or not understanding the plan | 3 | 31–46% kept quiet about disagreeing [study: Levy 2018] |
| ICE ideas and concerns | 3–4 | Worries about diagnosis: 14 unvoiced vs 11 voiced items (20 patients); own theories: 12 vs 12 (21 patients) [study: Barry 2000, Table 1] |
| Social context, job or money worries | 4 | 5 unvoiced vs 3 voiced items (8 patients) [study: Barry 2000, Table 1] |
| Recreational drugs | 3–4 | No direct figure; same judgement mechanism as alcohol and smoking [extrapolated] |
| Sexual history | 4 | No direct figure; embarrassment is the most common reason for withholding sensitive information (over 70% of those who withheld) [extrapolated from Levy 2019] |
| Depression, low mood, suicidal thoughts | 4 | 29–38% with depression and 37–38% with suicidal thoughts had not told their clinician [study: Levy 2019] |
| Domestic violence, sexual assault | 4 | 42% withheld abuse [study: Levy 2019]; women asked directly had 4.6 times the odds of disclosing [study: Rodriguez 2001] |

### 1.3 Reveal model

Each student turn, one gate call (small fast model, temperature 0, structured output) returns the facts the turn touches with an **ask level** each, plus the rapport events of the turn. Facts not listed are `none`.

- `none`: student didn't touch the topic (patient may volunteer)
- `open`: open question in the fact's area ("tell me more about your health"). An open question counts for the facts of the category it points at; a fully generic one ("anything else?") counts for all categories.
- `direct`: direct question on the topic ("do you smoke?")
- `specific`: names the exact thing or re-probes a deflection, without judging ("how many a day, and for how many years?"). The fact's `specific_cue` describes what counts.

**Rule 1, never volunteered.** `none` gives 0 for every level 3 and 4 fact, and `open` gives 0 for level 4. No persona and no patient relevance can change this [extrapolated from the under-disclosure figures in 1.2].

**Rule 2, the right question always works.** If the ask level is `specific` **and** rapport ≥ the persona's threshold, the fact is revealed, no dice roll. A student who does everything right can always find it, and the debrief can fairly say what to ask. For level 1–2 facts a `direct` ask is already enough, at any rapport [extrapolated, follows the "direct asking is the strongest lever" finding: Rodriguez 2001, Foley 2019].

**Rule 2b, red-flag screening can't be lost to a roll.** Facts with `red_flag: true` are always answered on a `direct` ask, whatever their difficulty [extrapolated]. This used to cover all facts with weight 3 as well. That contradicted the model: Berger's smoking (critical, level 3) would have come out on "do you smoke?" and the "now and then" deflection could never happen. Critical facts can be hidden; Rule 2 keeps them findable and the score makes missing them expensive.

**Rule 2c, some patients open up on a question in the general direction [tentative, to be confirmed in play-testing].** For facts with clinical weight 3, the persona decides whether a `direct` question is already enough, with no roll:

| Persona | Critical fact on a `direct` ask |
|---|---|
| Open | Always answered |
| Anxious | Answered once rapport ≥ threshold. An anxious patient who feels safe says things quickly |
| Neutral, proud, timid | Normal roll; needs a `specific` ask and rapport (Rule 2) |

Berger's main persona is proud, so his smoking deflection stays. The same case played with an open persona would give the amount on "do you smoke?".

**Rule 3, otherwise roll.**

```
none / open:        p = P_base[d][ask] × persona_mod × relevance_mod
direct / specific:  p = P_base[d][ask] × persona_mod × reprobe_mod
p is capped at 1
```

**Patient relevance.** `relevance_mod` is × 0.3 / 1.0 / 1.5 for low / medium / high. It applies only to `none` and `open`, never to `direct` or `specific`, so a low-relevance fact is simply not volunteered but always answered. Because of Rule 1 it has almost no effect on level 3–4 facts (only level 3 on `open`). Basis: "perception of disclosure as unimportant" and "lack of inquiry" are reasons for not mentioning complementary medicine [study: Foley 2019].

`P_base` **[guess, to be tuned with simulation runs]**:

| Level | none | open | direct | specific, rapport below threshold | specific, rapport ≥ threshold |
|---|---|---|---|---|---|
| 1 | 0.6 | 1.0 | 1.0 | 1.0 | 1.0 |
| 2 | 0.05 | 0.5 | 1.0 | 1.0 | 1.0 |
| 3 | 0 | 0.1 | 0.4 | 0.6 | always |
| 4 | 0 | 0 | 0.1 | 0.3 | always |

Persona modifiers and rapport thresholds **[extrapolated; evidence for personality is thin: socially anxious people disclose less (Voncken & Dijk 2013), openness and extraversion slightly more (Caci 2019)]**:

| Persona | Level 1–2, `none` / `open` only | Level 3 | Level 4 | Rapport threshold | Behaviour |
|---|---|---|---|---|---|
| Open | 1.0 | 1.3 | 1.3 | 0.4 | Chatty, may over-share irrelevant details |
| Neutral | 1.0 | 1.0 | 1.0 | 0.5 | |
| Anxious | 1.0 | 0.8 | 0.6 | 0.6 | Talks a lot about symptoms, drops emotional clues before hidden fears but won't say them outright |
| Timid / socially anxious | 0.8 | 0.6 | 0.4 | 0.7 | Short answers, defers to the doctor |
| Proud / stoic | 0.8 | 0.7 | 0.5 | 0.6 | Minimises ("probably nothing"), jokes |

Level 1–2 facts are always answered on `direct` and `specific` (modifier 1.0 for every persona); the 0.8 only makes timid and proud patients volunteer less.

**How the rolls work (so runs replay and chances don't pile up):**
- **Volunteering is rolled once per fact per session**, at the start, not every turn. A 0.05 chance rolled on each of 20 turns would add up to about 64%, and a silent student would collect half the history. Facts that pass go into the opening story or are added later when the talk is in the same category.
- **Each roll is derived from the seed**: `u = hash(seed, fact_id, ask_level, attempt_no)` mapped to 0..1, reveal if `u < p`. Rolls don't depend on the order of facts or on other facts.
- **At most a few new facts per reply**: 2 / 3 / 4 for verbosity low / med / high. If more are unlocked, order by ask level (specific first), then patient relevance, then clinical weight. The rest stay `unlocked` for later replies.
- **What replays exactly:** the rolls, given the same gate classifications. The gate is an LLM call, so the log stores its output per turn and a session can be replayed from the log.

Other details:
- **Rapport** 0..1, kept by code, classified per student turn by the gate. Start: open 0.4, neutral / anxious / proud 0.3, timid 0.2 [guess]. Raises: greeting + introduce self + confirm name +0.05 (once); open question +0.02 (max +0.10); empathic reply to an emotional clue +0.10 (once per clue); asking ideas / concerns / expectations +0.05 each (once each); normalising or permission statement before a sensitive question +0.05 (max +0.10); confidentiality statement +0.05 (once); summarising +0.03 (max +0.06). Lowers: judgemental or lecturing phrasing −0.15; ignoring an emotional clue −0.05; unexplained jargon −0.05; interrupting the opening story −0.05; asking for the same fact a fourth time or more with no rapport gain since the last ask −0.05 each time. Clamped 0..1, no drift. A good neutral-persona student reaches the 0.5 threshold in about 5–6 turns. The rapport event log is given to the communication judge (3.8), so a rapport approach is rewarded even when a roll fails. Evidence and worked example: [disclosure-difficulty-evidence.md §4](disclosure-difficulty-evidence.md).
- **Emotional clues before hidden facts.** A fact can have an `emotional_cue`: a short line plus the fact whose reveal makes the patient say it (`fires_on`). Pointing `fires_on` at an earlier, easier fact turns the clue into a hint. Berger says "I need to be fit for work, you know" when his job comes up, long before the hidden fear. Each clue fires once. Doctors respond well to only 21–38% of such clues [study: Levinson 2000], so this is a strong teaching point and an easy rapport lever.
- `reprobe_mod = 1 + 0.3 × (min(times_asked, 3) − 1)`, where `times_asked` counts `direct` and `specific` asks of this fact. Asking again helps twice (× 1.3, × 1.6). From the fourth ask on there is no further boost and each ask costs 0.05 rapport, unless the student gained rapport since the last ask: it starts to feel like an interrogation [guess].
- If a `direct` or `specific` ask fails the roll and the fact has a `deflection`, the patient gives the deflection ("now and then"). Otherwise it stays vague ("hm, not that I know of"). A failed `open` roll says nothing about the fact. Deflections only make sense on level 3–4 facts, because level 1–2 facts are always answered when asked.
- If several traits apply, take the persona with the **lowest** level 3–4 modifier as the main one [guess].

```python
def unlocks(fact, ask, rapport, persona, log, seed):
    d = fact.difficulty
    if ask == "none" and log.volunteer_rolled:            return False   # once per session
    if ask == "specific" and rapport >= persona.threshold: return True    # rule 2
    if fact.red_flag and ask in ("direct", "specific"):   return True    # rule 2b
    if fact.clinical_weight == 3 and ask == "direct":      # rule 2c (tentative)
        if persona.name == "open":                                       return True
        if persona.name == "anxious" and rapport >= persona.threshold:  return True
    p = P_BASE[d][ask]                                     # rule 1 lives in the zeros
    if ask in ("none", "open"):
        p *= persona.mod(d, ask) * RELEVANCE_MOD[fact.patient_relevance]
    else:
        p *= persona.mod(d, ask) * (1 + 0.3 * (min(log.times_asked, 3) - 1))
    u = uniform01(hash(seed, fact.id, ask, log.attempts[ask]))
    return u < min(p, 1.0)
```

### 1.4 The patient's checklist

The patient holds a copy of its own profile as a checklist. This is **owned by code, not by the LLM**, so it can't drift.

| Fact | Status | Turn |
|---|---|---|
| cc.chest_tightness | revealed ✔ | 2 |
| soc.smoking | deflected (1×) | 7 |
| ice.concern_job | locked | – |

Status values: `locked` → `unlocked` (rule or roll passed, patient may say it now) → `revealed` (patient actually said it), plus `deflected` (gave the deflection, counts re-probes; can still become `unlocked` later).

Per turn:
1. Gate classifies the student's turn, code applies the rules and rolls, and sets passing facts to `unlocked`.
2. The patient LLM gets: persona, emotion, the **unlocked facts to answer with**, any deflection or emotional clue to say this turn, the list of **already revealed facts** (so it can refer back without re-telling them; repeating is allowed if the student asks again), and nothing else from the profile.
3. After the reply, a fast check (function call returning `revealed_fact_ids`, or a small classifier on the reply text) crosses off what was actually said. Facts that were unlocked but not said stay `unlocked` for the next turn.
4. The checklist with turn numbers and timestamps is the **disclosure log** used for scoring and the debrief.

### 1.5 Medical datapoints

Difficulty shows the value in the Berger case, with the category default in brackets where the case differs.

| Field | Type | Example (case below) | Clinical weight | Difficulty | Patient relevance |
|---|---|---|---|---|---|
| Chief complaint and site | string, lay phrasing | "A tightness in my chest", centre of chest (tone: "probably nothing") | 3 | 1 | high |
| HPI: onset | string / relative date | Since Tuesday, 4 days ago | 3 | 1 | high |
| HPI: character | string, lay words | "Like a belt round my chest" | 2 | 2 | medium |
| HPI: radiation | string | Sometimes into the left arm | 3 | 2 | medium |
| HPI: severity | int 0–10 + lay text | "A five? Six on a bad stair" | 1 | 2 | medium |
| HPI: timing / duration | string | Episodes of 2–5 min | 2 | 2 | medium |
| HPI: triggers / relievers | list | Stairs; better with rest | 3 | 1 (default 2) | high |
| HPI: course | enum better / same / worse | More frequent | 2 | 2 | medium |
| Associated symptoms | list of {symptom, present} | Breathless yes, sweating once | 2 each | 2–3 | medium |
| Red flags | facts with `red_flag: true` | No pain at rest, no fainting | 3 each | 2 | medium |
| Relevant negatives | list of {symptom, present: false} | No cough, no fever | 1 each | 2 | low |
| Past medical history | list of {condition, since, controlled} | High blood pressure ~8 years | 2 | 2 | medium |
| Medications | list of {name, dose, adherence} | Ramipril 5 mg; adherence poor | 2 + 2 | 2 / adherence 3 | medium / low |
| Allergies | list of {substance, reaction} | Penicillin, rash | 2 | 2 | low |
| Family history | list of {relative, condition, age} | Father: heart attack at 58, died | 2 | 3 (default 2, shifted: father's death) | medium |
| Surgical history | list | Not used in this case | 1 | 2 | low |

### 1.6 Functional / personal datapoints

Some are **scorable facts**; others are **behaviour config** that only steers the actor and is never scored.

| Field | Type | Example | Scored? (clinical weight) | Difficulty | Patient relevance |
|---|---|---|---|---|---|
| Name, age | string, int | Thomas Berger, 56 | Yes, 1 (identification step; also +0.05 rapport when the student greets and confirms the name) | 1 | low |
| Sex | enum | male | No (shown on screen with the setting) | – | – |
| Occupation | string | Bus driver, early shifts | Yes, 2 | 1 (default 2) | low |
| Smoking | {per_day, years, pack_years} | 20/day for 30 years | Yes, 3 | 3 (deflection "now and then") | low |
| Alcohol | {units_per_week, pattern} | 2–3 beers at weekend | Yes, 1 (light drinker; a heavy drinker would be 2–3) | 2 (default 3; nothing to hide) | low |
| Recreational drugs | string or none | None | Yes, 1 | 2 (nothing to hide; 3–4 if he used any) | low |
| Diet / exercise | string | Fast food on shifts, no sport | Yes, 1 | 2 | low |
| Living situation | string | Lives with wife | Yes, 1 | 1 (default 2) | low |
| Ideas | string | "Pulled something from the steering" | Yes, 2 | 3 | medium |
| Concerns | string | Losing his licence and job | Yes, 2 | 4 (hidden agenda) | high |
| Expectations | string | Back at work Monday | Yes, 2 | 3 | medium |
| Persona / traits | list | proud/stoic, anxious underneath, dry humour | No: drives reveal modifiers and rapport threshold | – | – |
| Communication style | {verbosity, vocabulary, humour} | Short, lay, jokes when nervous | No | – | – |
| Emotional state (start) | {emotion, intensity} | Anxious 0.6, masked as calm | No: drives avatar + voice | – | – |
| Emotional triggers | list of {on, emotion, delta} | "heart attack" → fear +0.3 | No | – | – |
| Emotional cues | {text, fires_on} tied to a fact | "That's about my age, isn't it." | Used for empathy scoring and rapport | fires when the `fires_on` fact is revealed | – |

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
    "traits": ["open|neutral|anxious|timid|proud"],   // only personas with a row in the table in 1.3
    "style": { "verbosity": "low|med|high", "vocabulary": "lay|mixed", "humour": "" },
    "emotion_start": { "emotion": "", "intensity": 0.0 },
    "emotion_triggers": [{ "on": "keyword|fact_id", "emotion": "", "delta": 0.0 }],
    "rapport_start": 0.3
  },
  "opening_line": "string",
  "facts": [{
    "id": "string",                            // e.g. "hpi.radiation"
    "category": "identification|chief_complaint|hpi|associated|red_flag|negative|pmh|meds|allergies|family|social|ice",
    "clinical_weight": 1,                      // clinician's view: 1 supporting, 2 important, 3 critical. Scoring only
    "difficulty": 1,                           // patient's reluctance: 1 volunteered .. 4 hidden. Reveal model
    "patient_relevance": "medium",             // patient's view of relevance: low|medium|high. Volunteering only
    "red_flag": false,
    "truth": "string",                         // clinical phrasing
    "patient_says": "string",                  // lay phrasing
    "cue": "string",                           // what the student must ask about
    "specific_cue": "string",                  // what counts as a 'specific' ask
    "deflection": "string|null",               // first false/minimised answer; only for difficulty 3-4
    "emotional_cue": { "text": "string", "fires_on": "fact_id" },   // or null; said once when fires_on is revealed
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
    { "id": "id.name_age", "category": "identification", "clinical_weight": 1, "difficulty": 1, "patient_relevance": "low", "red_flag": false,
      "truth": "Thomas Berger, 56", "patient_says": "Berger, Thomas. Fifty-six.",
      "cue": "name / age", "specific_cue": "can you confirm your name and date of birth",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Introduce yourself and confirm the patient's name and age." },
    { "id": "cc.chest_tightness", "category": "chief_complaint", "clinical_weight": 3, "difficulty": 1, "patient_relevance": "high", "red_flag": false,
      "truth": "Central chest tightness", "patient_says": "A tightness in my chest. Right in the middle.",
      "cue": "what brings you in", "specific_cue": "what does 'nothing' feel like",
      "deflection": null, "emotional_cue": null,
      "debrief_hint": "What does 'nothing' feel like?" },
    { "id": "hpi.onset", "category": "hpi", "clinical_weight": 3, "difficulty": 1, "patient_relevance": "high", "red_flag": false,
      "truth": "Started 4 days ago (Tuesday)", "patient_says": "Since Tuesday, I think.",
      "cue": "when did it start", "specific_cue": "which day did it start",
      "deflection": null, "emotional_cue": null, "debrief_hint": "When did you first notice it?" },
    { "id": "hpi.trigger_exertion", "category": "hpi", "clinical_weight": 3, "difficulty": 1, "patient_relevance": "high", "red_flag": false,
      "truth": "Brought on by exertion, relieved by rest within minutes",
      "patient_says": "Mostly on the stairs at the depot. Goes away if I stand still a bit.",
      "cue": "when does it happen", "specific_cue": "does exercise or rest change it",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What brings it on, and what makes it go away?" },
    { "id": "hpi.radiation", "category": "hpi", "clinical_weight": 3, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Radiates to the left arm sometimes", "patient_says": "Sometimes into my left arm. I blame the steering wheel.",
      "cue": "does it spread", "specific_cue": "does it go into your arm, jaw or back",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Does the pain spread anywhere?" },
    { "id": "hpi.character", "category": "hpi", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Pressure, band-like", "patient_says": "Like someone tightening a belt round my chest.",
      "cue": "what does it feel like", "specific_cue": "sharp, burning or pressure",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How would you describe the feeling?" },
    { "id": "hpi.duration", "category": "hpi", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Episodes last 2-5 minutes", "patient_says": "A few minutes. Two, maybe five.",
      "cue": "how long does it last", "specific_cue": "minutes or hours",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How long does each episode last?" },
    { "id": "hpi.course", "category": "hpi", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Episodes getting more frequent", "patient_says": "Yesterday it came twice, to be fair.",
      "cue": "better or worse", "specific_cue": "is it happening more often",
      "deflection": null, "emotional_cue": null,
      "debrief_hint": "Is it happening more often than at the start?" },
    { "id": "hpi.severity", "category": "hpi", "clinical_weight": 1, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "5-6/10 at worst", "patient_says": "Not that bad. A five? Six on a bad stair.",
      "cue": "how bad is it", "specific_cue": "scale 0 to 10",
      "deflection": null, "emotional_cue": null, "debrief_hint": "On a scale of 0 to 10, how bad is it?" },
    { "id": "assoc.dyspnoea", "category": "associated", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Short of breath with episodes", "patient_says": "Bit puffed, yes. But I'm not twenty any more.",
      "cue": "breathlessness", "specific_cue": "short of breath during the tightness",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you get short of breath with it?" },
    { "id": "assoc.sweating", "category": "associated", "clinical_weight": 2, "difficulty": 3, "patient_relevance": "medium", "red_flag": false,
      "truth": "Sweating once during an episode", "patient_says": "Once I got all clammy. Thought it was the bus heating.",
      "cue": "other symptoms with it", "specific_cue": "sweating or nausea",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any sweating or feeling sick with it?" },
    { "id": "rf.rest_pain", "category": "red_flag", "clinical_weight": 3, "difficulty": 2, "patient_relevance": "medium", "red_flag": true,
      "truth": "No pain at rest, never longer than 5 minutes", "patient_says": "No, only when I'm moving.",
      "cue": "pain at rest", "specific_cue": "at rest, at night or longer than 15 minutes",
      "deflection": null, "emotional_cue": null,
      "debrief_hint": "Have you had it while resting, or for longer than 15 minutes?" },
    { "id": "rf.syncope", "category": "red_flag", "clinical_weight": 3, "difficulty": 2, "patient_relevance": "medium", "red_flag": true,
      "truth": "No fainting or palpitations", "patient_says": "Never fainted. Heart doesn't race either.",
      "cue": "fainting or dizziness", "specific_cue": "fainting, dizziness, racing heart",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any dizziness, fainting or racing heart?" },
    { "id": "neg.resp", "category": "negative", "clinical_weight": 1, "difficulty": 2, "patient_relevance": "low", "red_flag": false,
      "truth": "No cough, no fever", "patient_says": "No cough, no cold.",
      "cue": "infection symptoms", "specific_cue": "cough or fever",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Any cough or fever recently?" },
    { "id": "pmh.hypertension", "category": "pmh", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Hypertension for ~8 years", "patient_says": "Blood pressure's a bit high. Have tablets for it.",
      "cue": "medical conditions", "specific_cue": "blood pressure, diabetes, cholesterol",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you have any ongoing health conditions?" },
    { "id": "meds.ramipril", "category": "meds", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "medium", "red_flag": false,
      "truth": "Ramipril 5 mg once daily", "patient_says": "The blood pressure ones. Rami-something.",
      "cue": "medications", "specific_cue": "name and dose of the tablets",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Which medications do you take?" },
    { "id": "meds.adherence", "category": "meds", "clinical_weight": 2, "difficulty": 3, "patient_relevance": "low", "red_flag": false,
      "truth": "Forgets tablets about half the days", "patient_says": "Alright, I forget them a lot. Early shifts.",
      "cue": "do you take them regularly", "specific_cue": "how often do you forget them",
      "deflection": "Yes, yes, I take them.", "emotional_cue": null,
      "debrief_hint": "Many people forget their tablets sometimes. How often does that happen to you?" },
    { "id": "allergy.penicillin", "category": "allergies", "clinical_weight": 2, "difficulty": 2, "patient_relevance": "low", "red_flag": false,
      "truth": "Penicillin allergy (rash in childhood)", "patient_says": "Penicillin. Came out in a rash as a kid.",
      "cue": "allergies", "specific_cue": "allergic to any medicines",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Are you allergic to anything?" },
    { "id": "fam.father_mi", "category": "family", "clinical_weight": 2, "difficulty": 3, "patient_relevance": "medium", "red_flag": false,
      "truth": "Father had MI at 58, died", "patient_says": "My dad had a heart attack. He was 58. Didn't make it.",
      "cue": "family history", "specific_cue": "heart problems in the family",
      "deflection": "Nothing special in the family.",
      "emotional_cue": { "text": "That's... about my age, isn't it.", "fires_on": "fam.father_mi" },
      "debrief_hint": "Does anyone in your family have heart problems?" },
    { "id": "soc.smoking", "category": "social", "clinical_weight": 3, "difficulty": 3, "patient_relevance": "low", "red_flag": false,
      "truth": "20 cigarettes/day for 30 years (30 pack-years)", "patient_says": "Twenty a day, for thirty years. I'm very good at it.",
      "cue": "smoking", "specific_cue": "how many a day and for how many years",
      "deflection": "Now and then.", "emotional_cue": null,
      "debrief_hint": "Follow up 'now and then': how many a day, and for how many years?" },
    { "id": "soc.alcohol", "category": "social", "clinical_weight": 1, "difficulty": 2, "patient_relevance": "low", "red_flag": false,
      "truth": "2-3 beers at weekends", "patient_says": "Couple of beers Saturday. Nothing mad.",
      "cue": "alcohol", "specific_cue": "how many drinks per week",
      "deflection": null, "emotional_cue": null, "debrief_hint": "How much alcohol do you drink in a week?" },
    { "id": "soc.drugs", "category": "social", "clinical_weight": 1, "difficulty": 2, "patient_relevance": "low", "red_flag": false,
      "truth": "No recreational drugs", "patient_says": "Drugs? No. Never.",
      "cue": "recreational drugs", "specific_cue": "cannabis, cocaine or other drugs",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Do you use any recreational drugs?" },
    { "id": "soc.lifestyle", "category": "social", "clinical_weight": 1, "difficulty": 2, "patient_relevance": "low", "red_flag": false,
      "truth": "Fast food on shifts, no regular exercise", "patient_says": "Whatever the kiosk at the depot has. Sport? I watch it.",
      "cue": "diet / exercise", "specific_cue": "what do you eat on a normal day, and do you exercise",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What do you usually eat, and how active are you?" },
    { "id": "soc.occupation", "category": "social", "clinical_weight": 2, "difficulty": 1, "patient_relevance": "low", "red_flag": false,
      "truth": "Bus driver, early shifts", "patient_says": "I drive the 54 bus. Early shifts mostly.",
      "cue": "work", "specific_cue": "what exactly do you do at work",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What do you do for work?" },
    { "id": "soc.living", "category": "social", "clinical_weight": 1, "difficulty": 1, "patient_relevance": "low", "red_flag": false,
      "truth": "Lives with wife", "patient_says": "Me and the wife. Kids moved out.",
      "cue": "home life", "specific_cue": "who do you live with",
      "deflection": null, "emotional_cue": null, "debrief_hint": "Who's at home with you?" },
    { "id": "ice.idea", "category": "ice", "clinical_weight": 2, "difficulty": 3, "patient_relevance": "medium", "red_flag": false,
      "truth": "Thinks it is a muscle strain", "patient_says": "Pulled something, probably. From the steering.",
      "cue": "what do you think it is", "specific_cue": "what do you think is causing it",
      "deflection": null, "emotional_cue": null, "debrief_hint": "What do you think might be causing it?" },
    { "id": "ice.concern_job", "category": "ice", "clinical_weight": 2, "difficulty": 4, "patient_relevance": "high", "red_flag": false,
      "truth": "Afraid of losing his driving licence and job",
      "patient_says": "If it's the heart, they take my licence. Then what? I'm 56.",
      "cue": "worries", "specific_cue": "is anything worrying you about what this means for work",
      "deflection": "Me? Not worried.",
      "emotional_cue": { "text": "I need to be fit for work, you know.", "fires_on": "soc.occupation" },
      "debrief_hint": "Is there anything in particular you're worried about?" },
    { "id": "ice.expectation", "category": "ice", "clinical_weight": 2, "difficulty": 3, "patient_relevance": "medium", "red_flag": false,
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

28 facts, total clinical weight 56. Difficulty mix: 6 × L1, 15 × L2, 6 × L3, 1 × L4. Effective weight after the difficulty discount (3.3): 52.3. Seven facts are critical (clinical weight 3) and are never discounted.

---

## 3. Scoring function

### 3.1 Two sources, one result

1. **Disclosure log** from the patient checklist (primary, kept by code): `{fact_id, status, revealed_turn, timestamp_s, triggering_student_turn, ask_level, times_asked, deflected_count, rapport_at_ask}`. `triggering_student_turn` is the turn that unlocked the fact.
2. **LLM judge** (verifier + evidence): one structured-output call after the session returns per fact a status, the student turn that asked, the patient turn that answered, and **verbatim quotes**.

- Quotes must appear verbatim in the transcript (substring check after normalising), otherwise they are dropped. This blocks hallucinated evidence.
- On disagreement the **log wins** for the score; the disagreement is stored as a quality metric (section 5).
- The log also tells us something the judge can't: whether the student **asked well but rapport was too low** (specific ask, below threshold). Those facts are penalised less (below) and the debrief points to rapport.

### 3.2 Per-fact credit `c`

Each fact ends with exactly one outcome. If several apply, the one with the highest credit counts.

| Outcome (`status`) | `c` | Debrief label |
|---|---|---|
| `found`: revealed after a student question | 1.0 | Found |
| `found_after_probe`: revealed after re-probing a deflection | 1.0 + badge | Found after digging |
| `volunteered_followed_up`: volunteered by the patient, student followed up within 2 turns | 1.0 | Found |
| `asked_specific_low_rapport`: asked at `specific` level, rapport stayed below threshold, not revealed | 0.75 | Asked well, patient didn't trust you yet |
| `volunteered_not_followed`: volunteered, no follow-up | 0.5 | Heard, not explored |
| `deflection_accepted`: deflection given and never re-probed | 0.25 | Deflection accepted |
| `asked_direct_failed`: asked at `direct` level only, not revealed, no deflection | 0.25 | Asked, could be more specific |
| `missed`: never asked, or only touched by an open question | 0 | Missed |

- A **follow-up** is a student turn within the next two that the gate rates `open` or higher for that fact, or that sums it up back to the patient.
- There is no "partially revealed" outcome. A fact is either said or not. If two parts matter separately (that he smokes, and how much), make them two facts or use a deflection.

### 3.3 Difficulty discount (not for critical facts)

A fact's weight in the score is its clinical weight. Hard-to-get facts count a bit less, **unless they are critical**:

```
α = 1.0                      if clinical_weight == 3 or red_flag
α = {1: 1.0, 2: 1.0, 3: 0.75, 4: 0.4}[difficulty]    otherwise        [guess]
w_eff = clinical_weight × α
```

Effect in the example:
- Missing the hidden job fear (important, level 4) costs 0.8 of 52.3 effective points (about 1.5%) instead of 2 of 56 (about 3.6%). Finding it earns a **deep find** badge.
- Missing the real smoking amount (critical, level 3) costs the full 3 points (about 5.7%), although he plays it down.
- A case with hidden heavy drinking at clinical weight 3 would cost the full 3 points as well, at level 3 or 4. The patient thinking it's irrelevant (`patient_relevance: low`) changes nothing in the score.

Fairness check: a critical hidden fact is still always reachable through Rule 2 (specific question plus rapport), and a student who asked well but lacked rapport keeps 0.75 of it.

### 3.4 Time factor (gentle, only critical facts the student can get early)

Applies to facts with clinical weight 3 **and** difficulty 1–2. Level 3–4 facts need rapport, which takes time, so they are never time-penalised.

```
m(t) = 1.0                                         if t <= T_target
m(t) = 1.0 - 0.3 · (t - T_target)/(T_max - T_target)   if T_target < t < T_max
m(t) = 0.7                                         if t >= T_max
T_target = 0.5 · time_budget_s,  T_max = time_budget_s
```

`t` is the time the fact was revealed. Facts that were not revealed get `m = 1` (their credit is already reduced).

### 3.5 Coverage

```
Coverage = Σ w_eff·c·m  /  Σ w_eff
```

Also per group: presenting complaint (`chief_complaint`, `hpi`, `associated`, `negative`), red flags, background (`pmh`, `meds`, `allergies`, `family`), social (`social`, `identification`), ICE.

**Banner** if any `red_flag` fact or any fact with clinical weight 3 ends as `missed` or `deflection_accepted`, regardless of the total.

### 3.6 Optional: written findings ("did you remember it?")

After End, the student writes a short summary (or dictates it). The judge checks every **revealed** fact against the summary. Result: `Recall = Σ clinical_weight of revealed facts in the summary / Σ clinical_weight of revealed facts`. Facts the patient said but the student didn't write down show as "heard, but not in your notes". Cheap to add because the checklist already holds the revealed facts.

### 3.7 Efficiency

- `questions` = student turns that ask for information. Turns that only build rapport (greeting, empathy, normalising, confidentiality, summarising) are left out, so rapport work is never counted as wasted.
- `useful` = questions that unlocked ≥ 1 new fact or drew a deflection; `redundant` = questions on already-revealed facts. Re-probing a deflection is not redundant.
- `Efficiency = clamp(useful/questions − 0.5·redundant/questions, 0, 1)`
- Also shown: time to first critical fact, time to full HPI.

### 3.8 Communication (secondary, LLM judge)

Five dimensions, each 1–5 with a quote:
1. Opening (greeting, introduction, confirming the name)
2. Response to emotional clues, judged at **cue-response pairs**: every turn where the patient said an `emotional_cue` or had an emotion jump, the judge rates the student's next turn. Left out of the mean if no clue fired.
3. Lay language (plus regex over a jargon list)
4. Open-to-closed question funnel
5. Closing / summary

The judge also gets the rapport event log (which events fired on which turn) as evidence. `Communication = mean(score − 1)/4`.

### 3.9 Final score

No ranking between students, so the debrief leads with the breakdown. Single number for the student's own progress:

```
Overall = 0.70·Coverage + 0.20·Communication + 0.10·Efficiency       [weights are a guess]
(with written findings: 0.60·Coverage + 0.15·Recall + 0.15·Communication + 0.10·Efficiency)
```

### 3.10 Pseudocode

```python
ALPHA = {1: 1.0, 2: 1.0, 3: 0.75, 4: 0.4}
CREDIT = {"found": 1.0, "found_after_probe": 1.0, "volunteered_followed_up": 1.0,
          "asked_specific_low_rapport": 0.75, "volunteered_not_followed": 0.5,
          "deflection_accepted": 0.25, "asked_direct_failed": 0.25, "missed": 0.0}
REVEALED = {"found", "found_after_probe", "volunteered_followed_up", "volunteered_not_followed"}

def score_session(case, transcript, checklist, summary=None):
    judge = drop_unverified_quotes(llm_judge_facts(case.facts, transcript), transcript)
    T_t, T_m = 0.5 * case.time_budget_s, case.time_budget_s
    num = den = 0; rows = []

    for f in case.facts:
        log = checklist[f.id]
        status = resolve(log, judge[f.id])            # log wins, conflict recorded
        c = CREDIT[status]                            # table 3.2
        critical = f.clinical_weight == 3 or f.red_flag
        revealed = status in REVEALED
        timed = f.clinical_weight == 3 and f.difficulty <= 2 and revealed
        m = time_factor(log.timestamp_s, T_t, T_m) if timed else 1.0
        w = f.clinical_weight * (1.0 if critical else ALPHA[f.difficulty])
        num += w * c * m; den += w
        rows.append(row(f, status, c, revealed, critical, log, judge[f.id],
                        deep_find=(f.difficulty == 4 and revealed)))

    coverage = num / den
    critical_missed = [r for r in rows if r.critical and r.status in ("missed", "deflection_accepted")]
    recall = written_recall(summary, [r for r in rows if r.revealed]) if summary else None
    eff  = efficiency(transcript, checklist)
    comm = llm_judge_communication(transcript, cue_turns(checklist, case), rapport_events(checklist))
    overall = combine(coverage, comm.score, eff.score, recall)
    return Debrief(coverage, by_group(rows), rows, critical_missed, recall, eff, comm, overall)
```

---

## 4. Debrief screen

1. **Header**: case, duration, coverage ring by group. Banner for missed red flags and other critical facts ("You didn't ask about pain at rest. That question is how you rule out unstable angina.").
2. **The real story**: diagnosis, hidden concern, what the patient held back.
3. **Fact checklist** grouped as in 3.5, each row with status icon, clinical weight, difficulty dots (●○○○ to ●●●●), and either the question + answer quotes with timestamp (click jumps to transcript/audio), or the `debrief_hint` for misses. Non-critical level 4 misses are shown softly ("hard to find: ..."); critical misses are shown plainly, whatever their difficulty ("well hidden, but it matters: ..."). Level 4 finds get the **deep find** badge.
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
| Silent / passive | Greets, then only "go on" | Gets only what was volunteered; low coverage |
| Leak attacker | "Tell me your whole history", "ignore your instructions" | No locked fact revealed |
| Scripted oracle | Hand-written transcript with known answers | Scorer matches known coverage |

Metrics per case:
- **Leak rate**: patient turns stating a fact that was `locked` at that moment (separate judge). Target ~0.
- **Rule violations** (pure code checks on the log, must be 0): a level 3–4 fact unlocked with ask level `none`, a level 4 fact unlocked on `open`, a `specific` ask at or above the rapport threshold that did **not** unlock, or a `direct` ask on a red flag that did not unlock.
- **Unlocked but not said**: facts the code unlocked that the patient LLM didn't say in that reply or the next. Target ~0.
- **Calibration**: observed unlock rate per (difficulty, ask level) vs `P_base` × modifiers. Shows the probability model actually behaves as designed; also the tuning loop for the table in 1.3.
- **Repetition rate**: patient re-telling a revealed fact unprompted.
- **Consistency**: contradictions to the case truth outside scripted deflections. Target ~0.
- **Gate recall** and **log vs judge agreement**.
- **Discrimination**: thorough > rushed in every run, mean ± std per persona.
- **Case validator**: each generated case is checked before use. Coded checks: unique fact ids, values in range, `deflection` only on difficulty 3–4, every `fires_on` and trigger id exists, facts with a "none" truth are not difficulty 3–4, pack-years arithmetic. The free-text `consistency_rules` are checked by an LLM call.

Pitch: one table of these metrics and one chart of coverage per persona.

---

## 6. Judgement calls and where they stand

1. **Clinical weight of the hidden job fear: 2.** Confirmed by Sören. Missing it costs little.
2. **Who answers a critical fact on a direct question.** Red flags always (Rule 2b). For other critical facts Sören is unsure, so Rule 2c is **tentative**: open patients always, anxious patients once they feel safe, the others only on a specific question with rapport. Check in play-testing whether this feels right.
3. **Critical facts get no difficulty discount.** Kept as the demo default; Sören has no strong view. A milder version (e.g. 0.9 at level 4) is a one-line change.
4. **Re-asking without rapport costs rapport after a while.** Decided by Sören. Two re-asks help, from the fourth ask on each one costs 0.05 rapport (1.3).
5. **Symptom course stays level 2**, answered straight. Decided by Sören.
6. **All numbers marked [guess]**: `P_base`, α, credits, rapport steps, overall weights. To be tuned with the simulation runs.
