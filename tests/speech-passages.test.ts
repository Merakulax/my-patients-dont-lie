import test from 'node:test'
import assert from 'node:assert/strict'
import { citedPassages } from '../src/server/speech-audit'

test('the reviewer selects original patient passages and preserves punctuation across sentences', () => {
  const transcript =
    'It’s penicillin.  I had a rash as a child. I can’t remember the year.'
  const selection = {
    evidence: [
      { criterion: 0, first: 0, last: 0 },
      { criterion: 1, first: 0, last: 1 },
    ],
    deviations: [{ first: 2, last: 2 }],
  }
  const result = citedPassages(transcript, selection)
  assert.equal(result.evidence[0].quote, 'It’s penicillin.')
  assert.equal(
    result.evidence[1].quote,
    'It’s penicillin.  I had a rash as a child.',
  )
  assert.deepEqual(result.deviations, ['I can’t remember the year.'])
  for (const [first, last] of [
    [2, 0],
    [-1, 1],
    [0, 3],
    [0, 0.5],
  ]) {
    assert.throws(() =>
      citedPassages(transcript, {
        evidence: [{ criterion: 0, first, last }],
        deviations: [],
      }),
    )
  }
})
