# Build plan

The first milestone is one spoken conversation with Berger using `gpt-realtime-2.1` and the server-side patient tool.
Use the scope below for existing issue numbers whose original descriptions assumed separate speech services. [Architecture](design/architecture.md) · [GitHub issues](https://github.com/Merakulax/my-patients-dont-lie/issues)

1. **Talk to Berger.**
   Scaffold the app (#1), agree on the tool and session evidence (#2), and load the case (#3).
   Match the question to case cues and apply rapport and reveal rules (#5, #6).
   Connect the mic to Realtime (#7), play the returned audio (#8), and wire the patient tool into that session (#12).
   The first demo passes when a guarded smoking answer gives way to the authored quantity after a specific follow-up with enough rapport.
2. **Finish an interview.**
   Add push-to-talk and interruption (#9), the start and interview screens (#4, #13, #16), and scoring and debrief (#10, #14, #15).
   Check that a student can type, end mid-answer and see which disclosures reached them.
3. **Prove reliability.**
   Run simulated interviews (#17), measure voice latency (#18), report disclosure and scoring errors (#20), compare two personas (#22), and rehearse the demo (#23).
   Include an unknown condition, a duplicate tool call and an interrupted reply.
4. **Present.**
   Prepare the Devpost entry (#11) and video (#24).
   Add the avatar (#19), results page (#21) and written findings (#25) as time allows.

After the shared contract (#2), the case and rules can be tested with a fixed seed while the browser uses a stub returning the same tool result.
The first live test joins those paths and measures the delay introduced by the tool call.
Use the [contribution guide](../CONTRIBUTING.md) to claim work.
