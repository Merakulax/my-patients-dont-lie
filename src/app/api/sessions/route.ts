import { body, failure, result } from '@/server/http'
import { createSession, RequestError, snapshot } from '@/server/records'
export const runtime = 'nodejs'
export async function POST(req: Request) {
  try {
    const { mode, length = 'full', caseId } = await body(req)
    if (mode !== 'voice' && mode !== 'text')
      throw new RequestError(400, 'Choose voice or text.')
    if (length !== 'quick' && length !== 'full')
      throw new RequestError(400, 'Choose a quick or full interview.')
    if (caseId !== undefined && typeof caseId !== 'string')
      throw new RequestError(400, 'This case is not available.')
    const { s, token } = createSession(mode, length, caseId)
    const res = result(snapshot(s))
    res.cookies.set('patient_session', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: new URL(req.url).protocol === 'https:',
      path: '/api/sessions/' + s.id,
      maxAge: 86400 * 30,
    })
    return res
  } catch (e) {
    return failure(e)
  }
}
