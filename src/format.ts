import type { SnapshotEntry } from './types.js'

export const shellQuote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

export const singleLineName = (entry: SnapshotEntry): string => entry.name.replace(/[\r\n]+/g, ' ')

export const resumeCommand = (entry: SnapshotEntry): string =>
  `cd ${shellQuote(entry.cwd)} && claude --resume ${entry.session_id}`

export const formatPendingEntry = (entry: SnapshotEntry): string =>
  `${entry.name}\n  ${resumeCommand(entry)}\n`

export function formatPendingList(entries: SnapshotEntry[]): string {
  if (entries.length === 0) {
    return 'No saved sessions waiting to be restored (everything saved is already running).'
  }
  return entries.map(formatPendingEntry).join('\n')
}
