import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KEEP_COUNT, collectEntries, listSnapshots, pruneSnapshots, writeSnapshot } from '../src/snapshots.js'
import { NOW_SECONDS, makeContext, makeEntry, writeSessionFile, writeSnapshotFile } from './helpers.js'

describe('collectEntries', () => {
  it('keeps interactive cli sessions that have a real tty, sorted by start time', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001', 2: 'ttys002', 3: '??', 4: 'ttys004' } })
    writeSessionFile(context, { pid: 1, sessionId: 'late', startedAt: 3000 })
    writeSessionFile(context, { pid: 2, sessionId: 'early', startedAt: 1000, name: 'first' })
    writeSessionFile(context, { pid: 3, sessionId: 'no-tty' })
    writeSessionFile(context, { pid: 4, sessionId: 'sdk', entrypoint: 'sdk-cli' })
    writeSessionFile(context, { pid: 5, sessionId: 'gone' })
    expect(collectEntries(context).map((entry) => entry.session_id)).toEqual(['early', 'late'])
    expect(collectEntries(context)[0]).toMatchObject({ name: 'first', terminal: 'ttys002', launch_cwd: '/work/project' })
  })

  it('names sessions without a name "unnamed"', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc', name: undefined })
    expect(collectEntries(context)[0]?.name).toBe('unnamed')
  })
})

describe('writeSnapshot', () => {
  it('never writes an empty snapshot', () => {
    const { context } = makeContext()
    expect(writeSnapshot(context)).toEqual({ kind: 'empty' })
    expect(listSnapshots(context.paths.snapshotsDir)).toEqual([])
  })

  it('keeps the previous snapshot when every session has closed', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    writeSnapshot(context)
    const [before] = listSnapshots(context.paths.snapshotsDir)
    const { context: emptied } = makeContext({ paths: context.paths })
    expect(writeSnapshot(emptied)).toEqual({ kind: 'empty' })
    expect(listSnapshots(context.paths.snapshotsDir)).toEqual([before])
  })

  it('writes the first snapshot named after the current time', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    const outcome = writeSnapshot(context)
    expect(outcome).toEqual({ kind: 'written', file: join(context.paths.snapshotsDir, `${NOW_SECONDS}.jsonl`) })
    expect(readFileSync(join(context.paths.snapshotsDir, `${NOW_SECONDS}.jsonl`), 'utf8')).toContain('"session_id":"abc"')
  })

  it('renames the latest snapshot instead of writing when nothing changed', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    const entry = collectEntries(context)[0]
    if (entry === undefined) {
      throw new Error('expected an entry')
    }
    writeSnapshotFile(context, NOW_SECONDS - 120, [entry])
    expect(writeSnapshot(context).kind).toBe('unchanged')
    expect(readdirSync(context.paths.snapshotsDir)).toEqual([`${NOW_SECONDS}.jsonl`])
    expect(statSync(join(context.paths.snapshotsDir, `${NOW_SECONDS}.jsonl`)).mtimeMs / 1000).toBe(NOW_SECONDS)
  })

  it('writes a new snapshot when the sessions changed', () => {
    const { context } = makeContext({}, { ttys: { 1: 'ttys001', 2: 'ttys002' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    writeSnapshotFile(context, NOW_SECONDS - 120, [makeEntry('abc')])
    writeSessionFile(context, { pid: 2, sessionId: 'def' })
    expect(writeSnapshot(context).kind).toBe('written')
    expect(readdirSync(context.paths.snapshotsDir)).toHaveLength(2)
  })

  it('prunes the oldest snapshots beyond the keep count', () => {
    const { context } = makeContext()
    Array.from({ length: KEEP_COUNT + 3 }, (_unused, index) => index + 1).forEach((timestamp) =>
      writeSnapshotFile(context, timestamp, [makeEntry('abc')]),
    )
    pruneSnapshots(context.paths.snapshotsDir, KEEP_COUNT)
    const remaining = listSnapshots(context.paths.snapshotsDir)
    expect(remaining).toHaveLength(KEEP_COUNT)
    expect(remaining[0]?.timestamp).toBe(4)
  })
})
