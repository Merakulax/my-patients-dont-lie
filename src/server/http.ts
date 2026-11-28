import { NextResponse } from 'next/server'
import { RequestError } from './records'

export function result(value: unknown) {
  return NextResponse.json(value, { headers: { 'Cache-Control': 'no-store' } })
}
export function failure(error: unknown) {
  if (!(error instanceof RequestError))
    console.error(
      'Session request failed',
      error instanceof Error ? error.name : 'UnknownError',
    )
  return NextResponse.json(
    {
      error:
        error instanceof RequestError
          ? error.message
          : 'The session could not be saved. Please try again.',
    },
    {
      status: error instanceof RequestError ? error.status : 500,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
export async function body(req: Request): Promise<Record<string, unknown>> {
  const origin = req.headers.get('origin')
  if (origin) {
    let host: string | undefined
    try {
      host = new URL(origin).host
    } catch {}
    if (
      host === undefined ||
      (new URL(req.url).host !== host && req.headers.get('host') !== host)
    )
      throw new RequestError(
        403,
        'Use the interview page to make this request.',
      )
  }
  if (!req.headers.get('content-type')?.includes('application/json'))
    throw new RequestError(415, 'Expected JSON.')
  const raw = await req.text()
  if (raw.length > 80_000) throw new RequestError(413, 'Input is too long.')
  try {
    const value = JSON.parse(raw)
    if (!value || Array.isArray(value) || typeof value !== 'object')
      throw new Error()
    return value
  } catch {
    throw new RequestError(400, 'Invalid JSON request.')
  }
}
export function field(value: unknown, max: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new RequestError(400, 'Invalid ' + label + '.')
  return value.trim()
}
