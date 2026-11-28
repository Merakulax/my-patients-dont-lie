import {
  hasWords,
  playbackNote,
  type Grade,
  type VisibleTurn,
} from '../../shared/session'

export type ReviewTurn = Grade['timeline'][number] & {
  number: number
  status?: VisibleTurn['status']
}

// What the patient model or the case tool took the student to mean, when it
// differs from the words that were captured.
export function Interpretations({
  turn,
  patient,
}: {
  turn: ReviewTurn
  patient: string
}) {
  const empty =
    turn.inputTranscriptStatus === 'completed' && !hasWords(turn.question)
  return (
    <>
      {turn.interpretation && (
        <p>
          <b>
            {empty
              ? 'Model interpretation'
              : turn.gateInterpretation
                ? `Question sent to ${patient}`
                : `${patient} understood`}
          </b>{' '}
          {turn.interpretation}
        </p>
      )}
      {turn.gateInterpretation && (
        <p>
          <b>The case tool understood</b> {turn.gateInterpretation}
        </p>
      )}
    </>
  )
}

export function QuestionEvidence({
  turn,
  patient,
}: {
  turn: ReviewTurn
  patient: string
}) {
  const empty =
    turn.inputTranscriptStatus === 'completed' && !hasWords(turn.question)
  const label = empty
    ? 'No speech recognized'
    : turn.input === 'voice' && !turn.inputTranscriptStatus
      ? 'Model interpretation'
      : turn.questionLabel
  return (
    <>
      <p>
        <b>
          Turn {turn.number} · {label}
        </b>{' '}
        {turn.question}
      </p>
      <Interpretations turn={turn} patient={patient} />
    </>
  )
}

export function Transcript({
  turns,
  patient,
}: {
  turns: ReviewTurn[]
  patient: string
}) {
  return (
    <>
      {turns.some((t) => t.interpretation || t.gateInterpretation) && (
        <p>
          Inquiry and communication scores reflect the interpretation used
          during the interview.
        </p>
      )}
      {turns.map((turn) => (
        <div key={turn.id}>
          {turn.input !== 'opening' && (
            <QuestionEvidence turn={turn} patient={patient} />
          )}
          {turn.say && (
            <p>
              <b>
                {patient}
                {turn.input === 'opening' && ' · Opening'}
              </b>{' '}
              {turn.say}
            </p>
          )}
          {turn.status && playbackNote(turn.status) && (
            <small>{playbackNote(turn.status)}</small>
          )}
        </div>
      ))}
    </>
  )
}
