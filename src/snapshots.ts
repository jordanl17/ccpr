import { join } from 'node:path'
import { renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { ensureDir, listDir, parseJson, readTextIfExists } from './files.js'
import { newestEntryPerSession } from './entries.js'
import { saveRestorePoint } from './restore-point.js'
import { cachedResumeCwd } from './resume-cwd.js'
import { isInteractiveCli, readSessionRecords } from './sessions.js'
import { hasRealTty, type Context } from './system.js'
import type { SessionRecord, SnapshotEntry } from './types.js'

export const KEEP_COUNT = 200

export const SNAPSHOT_WINDOW_SECONDS = 180

const SNAPSHOT_FILE = /^(\d+)\.jsonl$/

export interface SnapshotFile {
  file: string
  timestamp: number
}

export type SnapshotOutcome =
  | { kind: 'empty' }
  | { kind: 'unchanged'; file: string }
  | { kind: 'written'; file: string }

export function listSnapshots(snapshotsDir: string): SnapshotFile[] {
  return listDir(snapshotsDir)
    .flatMap((name) => {
      const [, timestamp] = SNAPSHOT_FILE.exec(name) ?? []
      return timestamp === undefined ? [] : [{ file: join(snapshotsDir, name), timestamp: Number(timestamp) }]
    })
    .sort((first, second) => first.timestamp - second.timestamp)
}

export function readSnapshotEntries(file: string): SnapshotEntry[] {
  return (readTextIfExists(file) ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      const parsed = parseJson(line) as SnapshotEntry | undefined
      return parsed === undefined || typeof parsed.session_id !== 'string' ? [] : [parsed]
    })
}

const isSnapshot = (snapshot: SnapshotFile | undefined): snapshot is SnapshotFile => snapshot !== undefined

export function snapshotsNear(snapshots: SnapshotFile[], anchors: (SnapshotFile | undefined)[]): SnapshotFile[] {
  const presentAnchors = anchors.filter(isSnapshot)
  return snapshots.filter(({ timestamp }) =>
    presentAnchors.some((anchor) => timestamp <= anchor.timestamp && timestamp >= anchor.timestamp - SNAPSHOT_WINDOW_SECONDS),
  )
}

export const entriesOf = (snapshots: SnapshotFile[]): SnapshotEntry[] => snapshots.flatMap(({ file }) => readSnapshotEntries(file))

export const serializeEntries = (entries: SnapshotEntry[]): string =>
  entries.map((entry) => JSON.stringify(entry)).join('\n')

function toEntry(context: Context, record: SessionRecord, terminal: string): SnapshotEntry {
  const { paths } = context
  return {
    pid: record.pid,
    session_id: record.sessionId,
    launch_cwd: record.cwd,
    name: record.name ?? 'unnamed',
    started_at: record.startedAt,
    cwd: cachedResumeCwd(paths.cwdCacheDir, {
      projectsDir: paths.claudeProjectsDir,
      sessionId: record.sessionId,
      launchCwd: record.cwd,
    }),
    terminal,
  }
}

export function terminalSessions(context: Context): { record: SessionRecord; tty: string }[] {
  const records = readSessionRecords(context.paths.claudeSessionsDir).filter(isInteractiveCli)
  const ttys = context.processes.ttyByPid(records.map((record) => record.pid))
  return records.flatMap((record) => {
    const tty = ttys.get(record.pid)
    return hasRealTty(tty) ? [{ record, tty }] : []
  })
}

export function collectEntries(context: Context): SnapshotEntry[] {
  return terminalSessions(context)
    .map(({ record, tty }) => toEntry(context, record, tty))
    .sort((first, second) => first.started_at - second.started_at)
}

export function pruneSnapshots(snapshotsDir: string, keepCount: number): void {
  const snapshots = listSnapshots(snapshotsDir)
  snapshots.slice(0, Math.max(0, snapshots.length - keepCount)).forEach(({ file }) => {
    rmSync(file, { force: true })
  })
}

export function writeSnapshot(context: Context): SnapshotOutcome {
  const { snapshotsDir } = context.paths
  const entries = collectEntries(context)
  const snapshots = listSnapshots(snapshotsDir)
  const latest = snapshots.at(-1)
  if (entries.length === 0) {
    if (latest !== undefined) {
      saveRestorePoint(context.paths.restorePointFile, latest.timestamp, context.nowSeconds(), newestEntryPerSession(entriesOf(snapshotsNear(snapshots, [latest]))))
    }
    return { kind: 'empty' }
  }
  const content = serializeEntries(entries)
  const now = context.nowSeconds()
  const file = join(snapshotsDir, `${now}.jsonl`)
  ensureDir(snapshotsDir)
  if (latest !== undefined && (readTextIfExists(latest.file) ?? '').trim() === content) {
    renameSync(latest.file, file)
    // rename keeps the old mtime, and doctor reads mtime to tell whether the job is still running
    utimesSync(file, now, now)
    return { kind: 'unchanged', file }
  }
  const temporaryFile = `${file}.tmp`
  writeFileSync(temporaryFile, `${content}\n`)
  renameSync(temporaryFile, file)
  pruneSnapshots(snapshotsDir, KEEP_COUNT)
  return { kind: 'written', file }
}
