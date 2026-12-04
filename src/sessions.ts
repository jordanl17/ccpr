import { join } from 'node:path'
import { listDir, parseJson, readTextIfExists } from './files.js'
import type { SessionRecord } from './types.js'

const SAFE_SESSION_ID = /^[A-Za-z0-9-]+$/

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const optionalString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

export function toSessionRecord(value: unknown): SessionRecord | undefined {
  if (isObject(value) === false) {
    return undefined
  }
  const fields = value as Record<string, unknown>
  const { pid, sessionId, cwd, startedAt } = fields
  if (typeof pid !== 'number' || typeof sessionId !== 'string' || typeof cwd !== 'string') {
    return undefined
  }
  if (SAFE_SESSION_ID.test(sessionId) === false) {
    return undefined
  }
  return {
    pid,
    sessionId,
    cwd,
    name: optionalString(fields.name),
    kind: optionalString(fields.kind),
    entrypoint: optionalString(fields.entrypoint),
    startedAt: typeof startedAt === 'number' ? startedAt : 0,
  }
}

export function readSessionRecords(sessionsDir: string): SessionRecord[] {
  return listDir(sessionsDir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => {
      const text = readTextIfExists(join(sessionsDir, file))
      const record = text === undefined ? undefined : toSessionRecord(parseJson(text))
      return record === undefined ? [] : [record]
    })
}

export const isInteractiveCli = (record: SessionRecord): boolean =>
  record.kind === 'interactive' && record.entrypoint === 'cli'
