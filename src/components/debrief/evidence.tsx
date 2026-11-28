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

export function QuestionEvidence({ turn }: { turn: ReviewTurn }) {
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
      {turn.interpretation && (
        <p>
          <b>
            {empty
              ? 'Model interpretation'
              : turn.gateInterpretation
                ? 'Question sent to Thomas'
                : 'Thomas understood'}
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

export function Transcript({ turns }: { turns: ReviewTurn[] }) {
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
          {turn.input !== 'opening' && <QuestionEvidence turn={turn} />}
          {turn.say && (
            <p>
              <b>Thomas{turn.input === 'opening' && ' · Opening'}</b> {turn.say}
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
