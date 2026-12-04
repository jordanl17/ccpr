import { newestEntryPerSession } from './entries.js'
import { freshRestorePointEntries } from './restore-point.js'
import { entriesOf, listSnapshots, snapshotsNear } from './snapshots.js'
import { readSessionRecords } from './sessions.js'
import type { Context } from './system.js'
import type { SnapshotEntry } from './types.js'

export const liveSessionIds = (context: Context): Set<string> =>
  new Set(
    readSessionRecords(context.paths.claudeSessionsDir)
      .filter((record) => context.processes.isAlive(record.pid))
      .map((record) => record.sessionId),
  )

// The restore point covers a terminal quit; the pre-boot window covers a terminal that reclaims tabs before the job sees zero sessions.
export function pendingEntries(context: Context): SnapshotEntry[] {
  const { paths } = context
  const live = liveSessionIds(context)
  const snapshots = listSnapshots(paths.snapshotsDir)
  const newestBeforeBoot = snapshots.filter(({ timestamp }) => timestamp < context.bootTimeSeconds()).at(-1)
  const oldestFirst = [
    ...freshRestorePointEntries(paths.restorePointFile, context.nowSeconds()),
    ...entriesOf(snapshotsNear(snapshots, [newestBeforeBoot, snapshots.at(-1)])),
  ]
  return newestEntryPerSession(oldestFirst)
    .filter((entry) => live.has(entry.session_id) === false)
    .sort((first, second) => first.started_at - second.started_at)
}
