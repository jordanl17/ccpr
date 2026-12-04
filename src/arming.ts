import { writeFileSync } from 'node:fs'
import { ensureDir, fileAgeSeconds, parseJson, readTextIfExists } from './files.js'
import type { Paths } from './paths.js'

export const ARMED_SECONDS = 600

export function isArmed(paths: Paths, nowSeconds: number): boolean {
  const age = fileAgeSeconds(paths.armedFile, nowSeconds)
  return age !== undefined && age < ARMED_SECONDS
}

export function arm(paths: Paths, sessionIds: string[] | undefined): void {
  ensureDir(paths.dataDir)
  writeFileSync(paths.armedFile, JSON.stringify(sessionIds === undefined ? {} : { sessionIds }))
}

export function armedScope(paths: Paths): Set<string> | undefined {
  const parsed = parseJson(readTextIfExists(paths.armedFile) ?? '') as { sessionIds?: unknown } | undefined
  const ids = parsed?.sessionIds
  return Array.isArray(ids) ? new Set(ids.filter((id): id is string => typeof id === 'string')) : undefined
}
