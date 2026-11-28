import { NextRequest } from 'next/server'
import { debugEnabled, debugView } from '@/server/debug'
import { body, failure, field, result } from '@/server/http'
import {
  active,
  addTurn,
  answerQuiz,
  authorize,
  confirm,
  exportRecord,
  finish,
  readSession,
  RequestError,
  save,
  snapshot,
} from '@/server/records'
import {
  endVoice,
  connectVoice,
  heardVoice,
  readyVoice,
} from '@/server/realtime'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Context = { params: Promise<{ parts: string[] }> }
async function target(req: NextRequest, ctx: Context) {
  const { parts } = await ctx.params
  if (parts.length > 2) throw new RequestError(404, 'Unknown action.')
  const s = readSession(parts[0])
  authorize(s, req.cookies.get('patient_session')?.value || '')
  return { s, action: parts[1] }
}
export async function GET(req: NextRequest, ctx: Context) {
  try {
    const { s, action } = await target(req, ctx)
    if (!action) return result(snapshot(s))
    if (action === 'debug') {
      if (!debugEnabled()) throw new RequestError(404, 'Unknown action.')
      return result(debugView(s))
    }
    if (action !== 'export') throw new RequestError(404, 'Unknown action.')
    const res = result(exportRecord(s))
    res.headers.set(
      'Content-Disposition',
      'attachment; filename="rounds-' + s.id + '.json"',
    )
    return res
  } catch (e) {
    return failure(e)
  }
}
export async function POST(req: NextRequest, ctx: Context) {
  try {
    const data = await body(req)
    const { s, action } = await target(req, ctx)
    if (
      s.mode === 'text' &&
      s.endedAt === null &&
      ['end', 'turn'].includes(action) &&
      Array.isArray(data.displayed)
    ) {
      const displayed = new Set(data.displayed)
      for (const turn of s.turns) if (displayed.has(turn.id)) confirm(s, turn)
    }
    if (action === 'end') {
      if (s.mode === 'voice')
        return result(
          snapshot(await endVoice(s, data.playback, data.inputItemId)),
        )
      finish(s)
      return result(snapshot(s))
    }
    if (action === 'quiz') {
      answerQuiz(s, data)
      return result(snapshot(s))
    }
    active(s)
    if (action === 'turn' && s.mode === 'text') {
      const question = field(data.text, 2000, 'question')
      const id = field(data.id, 128, 'turn identifier')
      if (id === 'opening')
        throw new RequestError(400, 'Reserved turn identifier.')
      const existing = s.turns.find((t) => t.id === id)
      if (existing && existing.question !== question)
        throw new RequestError(409, 'Turn identifier already used.')
      addTurn(s, id, question, 'typed')
      save(s)
    } else if (action === 'display' && s.mode === 'text') {
      const t = s.turns.find((t) => t.id === data.id)
      if (!t) throw new RequestError(404, 'Unknown turn.')
      confirm(s, t)
      save(s)
    } else if (action === 'connect' && s.mode === 'voice') {
      const offer = field(data.sdp, 72000, 'audio offer') + '\r\n'
      return result({ sdp: await connectVoice(s.id, offer) })
    } else if (action === 'ready' && s.mode === 'voice') {
      await readyVoice(s.id)
      return result(snapshot(readSession(s.id)))
    } else if (action === 'heard' && s.mode === 'voice') {
      heardVoice(
        s,
        field(data.responseId, 180, 'response identifier'),
        data.latencyMs,
      )
    } else throw new RequestError(404, 'Unknown action.')
    return result(snapshot(s))
  } catch (e) {
    return failure(e)
  }
}
