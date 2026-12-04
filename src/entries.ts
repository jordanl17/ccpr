import type { SnapshotEntry } from './types.js'

export const newestEntryPerSession = (oldestFirst: SnapshotEntry[]): SnapshotEntry[] => [
  ...new Map(oldestFirst.map((entry): [string, SnapshotEntry] => [entry.session_id, entry])).values(),
]
