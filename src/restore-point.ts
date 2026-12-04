import { renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { newestEntryPerSession } from './entries.js'
import { ensureDir, fileAgeSeconds, parseJson, readTextIfExists } from './files.js'
import type { SnapshotEntry } from './types.js'

export const RESTORE_POINT_MAX_AGE_SECONDS = 86_400

interface RestorePoint {
  snapshotTimestamp: number
  entries: SnapshotEntry[]
}

function readRestorePoint(file: string): RestorePoint | undefined {
  const parsed = parseJson(readTextIfExists(file) ?? '') as Partial<RestorePoint> | undefined
  return typeof parsed?.snapshotTimestamp === 'number' && Array.isArray(parsed.entries)
    ? { snapshotTimestamp: parsed.snapshotTimestamp, entries: parsed.entries }
    : undefined
}

// Written once per drop: rewriting it every minute while nothing runs would keep it fresh forever.
// A later drop merges into a fresh one, so quitting again after resuming one session keeps the rest.
export function saveRestorePoint(file: string, snapshotTimestamp: number, nowSeconds: number, entries: SnapshotEntry[]): boolean {
  const existing = readRestorePoint(file)
  if (entries.length === 0 || (existing !== undefined && existing.snapshotTimestamp >= snapshotTimestamp)) {
    return false
  }
  const merged = newestEntryPerSession([...freshRestorePointEntries(file, nowSeconds), ...entries])
  ensureDir(dirname(file))
  writeFileSync(`${file}.tmp`, JSON.stringify({ snapshotTimestamp, entries: merged }))
  renameSync(`${file}.tmp`, file)
  return true
}

export function freshRestorePointEntries(file: string, nowSeconds: number): SnapshotEntry[] {
  const age = fileAgeSeconds(file, nowSeconds)
  return age !== undefined && age < RESTORE_POINT_MAX_AGE_SECONDS ? (readRestorePoint(file)?.entries ?? []) : []
}
