import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { createPatient } from "../src/engine";
import { loadCase } from "../src/engine/case/load";
import {
  decideVoice,
  HELD_BACK_GUIDANCE,
  UNKNOWN_DETAIL_GUIDANCE,
} from "../src/engine/disclosure";
import { openingGuidance } from "../src/engine/opening";

// Words that, if they reach the speaker's brief, tend to come back out loud as
// "that hasn't been part of my story" or "from what I've said so far".
const metaPriming = /\b(?:story|script|so far|what you have said)\b/i;

const cases = readdirSync("cases")
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(`cases/${f}`, "utf8")).case_id as string);

test("a question outside the case history gets an in-character brief", () => {
  for (const id of cases) {
    const { release } = decideVoice(
      createPatient("meta", id),
      "Do you have a history of heart transplants?",
      [],
      false,
      {
        question: "Do you have a history of heart transplants?",
        mode: "inquiry",
        topics: [],
      },
    );
    assert.equal(release.permissions.length, 0, id);
    assert.equal(release.guidance, UNKNOWN_DETAIL_GUIDANCE, id);
    assert.match(release.guidance, /not that I know of/i);
  }
});

test("no voice or opening guidance primes the patient to talk about its own story", () => {
  assert.doesNotMatch(UNKNOWN_DETAIL_GUIDANCE, metaPriming);
  assert.doesNotMatch(HELD_BACK_GUIDANCE, metaPriming);
  for (const id of cases) {
    const patientCase = loadCase(id);
    const lines = [
      patientCase.persona.voice.opening_guidance,
      patientCase.persona.voice.short_opening_guidance ?? "",
      openingGuidance(patientCase, "short"),
      openingGuidance(patientCase, "classic"),
      decideVoice(createPatient("meta", id), "", [], true).release.guidance,
      ...patientCase.facts.map((f) => f.voice_guidance ?? ""),
    ];
    for (const line of lines) assert.doesNotMatch(line, metaPriming, id);
  }
});
