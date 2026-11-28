# Build plan

The Realtime app "Rounds" is on `main`: spoken or typed interviews with four fictional patients, a server-side gate that decides what each patient may reveal, and a debrief with transcript evidence.
The work below improves it in small steps. Each step is one issue, one branch and one small pull request. [Architecture](design/architecture.md) · [GitHub issues](https://github.com/Merakulax/my-patients-dont-lie/issues)

1. **Foundation.**
   Run tests, type check, build and browser checks on every pull request (#27), and split the interview page into components so later tasks touch one file each (#28).
2. **See and hear what happens.**
   Serve per-turn decisions and timings (#29) and show them in a debug drawer (#30).
   Put the status indicator on the stage (#31), show the patient's words as he speaks (#32), smooth the start of each reply (#33), and hide name and age until he has said them (#34).
   Add push-to-talk (#9) and measure and tune voice latency with the new debug data (#18).
   Fix the confirmed findings from the code review: small correctness bugs (#46), lost credit when playback is not detected (#47), recovery from a stuck response or a failed End (#48), and the turn's permissions reaching the browser (#49).
3. **Finish the session.**
   Offer an optional five-question quiz about the encounter, then score the interview and any completed quiz (#62).
   Show what the student did well and what to practise next, using a research-backed history-taking and communication rubric (#71).
   Explain in the debrief why each missed item matters, from checked sources (#38).
4. **Redesign.**
   Design tokens (#4), interview stage (#13), debrief (#14) and start screen (#16) follow the design mock once it is approved.
   Give the portrait more expressions (#35) and try video portraits (#36, #19).
   Match the patient’s facial reactions to the unfolding conversation (#68).
   Open each session with a patient draw and close it with an interactive finish (#69).
   #69 is built in seven steps from the [student model design](design/student-model.md): skill levels from a report (#74), lesson recommendation (#75), the stored model with reset (#76), the start screen with the recommended patient (#77), the sound check pop-up (#78), session rings and skill progress on the results page (#79) and findings grouped by skill (#81).
5. **Demo cases.**
   Drive the engine from the case file instead of cardiology-specific code (#3), add a quick case of about 10 findings in 3 minutes (#39), add two more patients who talk more or less freely (#22), and reconcile the engine with the design document (#40).
   Expand the playable library with patients from different backgrounds and with different presenting complaints (#70).
6. **Prove and present.**
   Run simulated interviews and compare the text and voice paths (#17), report disclosure and scoring errors (#20), add the results page (#21), rehearse a short scripted demo (#23), and prepare the Devpost entry (#11) and video (#24).

Issues #1, #2, #5, #6, #7, #8, #10, #12 and #15 are closed: the merged app covers them, and #2 (a frozen contract) no longer applies.
Live voice needs an OpenAI key and a microphone, so voice changes are checked by a person before they merge.
Use the [contribution guide](../CONTRIBUTING.md) to claim work.
