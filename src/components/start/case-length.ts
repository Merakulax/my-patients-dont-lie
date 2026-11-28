import berger from '../../../cases/berger.json'

// Server only: the case file holds the answers, so it is read here and only
// these two numbers are passed on to the browser.
export function caseLength() {
  return {
    minutes: Math.round(berger.time_budget_s / 60),
    findings: berger.facts.length,
  }
}
