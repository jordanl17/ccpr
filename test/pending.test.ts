import { readFileSync, rmSync, statSync, utimesSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pendingEntries } from '../src/pending.js'
import { SNAPSHOT_WINDOW_SECONDS, writeSnapshot } from '../src/snapshots.js'
import { RESTORE_POINT_MAX_AGE_SECONDS } from '../src/restore-point.js'
import { NOW_SECONDS, makeContext, makeEntry, writeSessionFile, writeSnapshotFile } from './helpers.js'

const ids = (entries: { session_id: string }[]): string[] => entries.map((entry) => entry.session_id)

describe('pendingEntries', () => {
  it('is empty without snapshots', () => {
    const { context } = makeContext()
    expect(pendingEntries(context)).toEqual([])
  })

  it('unions snapshots within the window of the newest and ignores older ones', () => {
    const { context } = makeContext()
    writeSnapshotFile(context, NOW_SECONDS - SNAPSHOT_WINDOW_SECONDS - 10, [makeEntry('ancient')])
    writeSnapshotFile(context, NOW_SECONDS - 100, [makeEntry('a', { started_at: 2 }), makeEntry('b', { started_at: 1 })])
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('c', { started_at: 3 }), makeEntry('a', { started_at: 2 })])
    expect(ids(pendingEntries(context))).toEqual(['b', 'a', 'c'])
  })

  it('treats the window boundary as inclusive', () => {
    const { context } = makeContext()
    writeSnapshotFile(context, NOW_SECONDS - SNAPSHOT_WINDOW_SECONDS, [makeEntry('edge')])
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('new', { started_at: 5 })])
    expect(ids(pendingEntries(context))).toContain('edge')
  })

  it('removes sessions that are alive', () => {
    const { context } = makeContext({}, { alive: [10] })
    writeSessionFile(context, { pid: 10, sessionId: 'live' })
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('live', { started_at: 1 }), makeEntry('dead', { started_at: 2 })])
    expect(ids(pendingEntries(context))).toEqual(['dead'])
  })

  it('keeps a session whose file is left over but whose process is gone', () => {
    const { context } = makeContext({}, { alive: [] })
    writeSessionFile(context, { pid: 10, sessionId: 'stale' })
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('stale')])
    expect(ids(pendingEntries(context))).toEqual(['stale'])
  })

  it('keeps the pre-restart sessions pending after one of them is resumed and snapshotted', () => {
    const bootTime = NOW_SECONDS - 600
    const { context } = makeContext({ bootTimeSeconds: () => bootTime }, { alive: [20] })
    writeSnapshotFile(context, bootTime - 3 * 86_400 - 400, [makeEntry('closed-long-before')])
    writeSnapshotFile(context, bootTime - 3 * 86_400, [
      makeEntry('a', { started_at: 1 }),
      makeEntry('b', { started_at: 2 }),
      makeEntry('c', { started_at: 3 }),
    ])
    writeSessionFile(context, { pid: 20, sessionId: 'a' })
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('a', { pid: 20, started_at: 1 })])
    expect(ids(pendingEntries(context))).toEqual(['b', 'c'])
  })

  it('prefers the newest snapshot entry for a repeated session id', () => {
    const { context } = makeContext()
    writeSnapshotFile(context, NOW_SECONDS - 30, [makeEntry('a', { cwd: '/old' })])
    writeSnapshotFile(context, NOW_SECONDS, [makeEntry('a', { cwd: '/new' })])
    expect(pendingEntries(context)[0]?.cwd).toBe('/new')
  })

  describe('after the terminal quits without a reboot', () => {
    const startedAt = Math.floor(Date.now() / 1000)

    function quitAndReopen() {
      const clock = { now: startedAt }
      const { context, state } = makeContext({ nowSeconds: () => clock.now }, { ttys: { 1: 'ttys001', 2: 'ttys002', 3: 'ttys003' } })
      const sessionFiles = ['a', 'b', 'c'].map((sessionId, index) => {
        writeSessionFile(context, { pid: index + 1, sessionId, startedAt: index + 1 })
        return join(context.paths.claudeSessionsDir, `${index + 1}.json`)
      })
      writeSnapshot(context)
      clock.now += 60
      writeSnapshot(context)
      sessionFiles.forEach((file) => rmSync(file))
      clock.now += 60
      expect(writeSnapshot(context).kind).toBe('empty')
      return { context, state, clock }
    }

    it('keeps the other sessions pending after one is resumed and snapshotted for a while', () => {
      const { context, state, clock } = quitAndReopen()
      clock.now += 600
      state.ttys = { 20: 'ttys004' }
      state.alive = [20]
      writeSessionFile(context, { pid: 20, sessionId: 'a', startedAt: 1 })
      expect(writeSnapshot(context).kind).toBe('written')
      clock.now += 1200
      expect(writeSnapshot(context).kind).toBe('unchanged')
      expect(ids(pendingEntries(context))).toEqual(['b', 'c'])
    })

    it('keeps the unresumed sessions when the terminal quits again after resuming one', () => {
      const { context, state, clock } = quitAndReopen()
      clock.now += 600
      state.ttys = { 20: 'ttys004' }
      writeSessionFile(context, { pid: 20, sessionId: 'a', startedAt: 1 })
      writeSnapshot(context)
      rmSync(join(context.paths.claudeSessionsDir, '20.json'))
      clock.now += 60
      expect(writeSnapshot(context).kind).toBe('empty')
      clock.now += 600
      expect(ids(pendingEntries(context))).toEqual(['a', 'b', 'c'])
    })

    it('writes the restore point once per drop, so idle minutes do not keep it fresh', () => {
      const { context, clock } = quitAndReopen()
      const first = readFileSync(context.paths.restorePointFile, 'utf8')
      utimesSync(context.paths.restorePointFile, clock.now - 100, clock.now - 100)
      clock.now += 60
      writeSnapshot(context)
      expect(readFileSync(context.paths.restorePointFile, 'utf8')).toBe(first)
      expect(Math.round(statSync(context.paths.restorePointFile).mtimeMs / 1000)).toBe(clock.now - 160)
    })

    it('ignores a restore point older than a day', () => {
      const { context, clock } = quitAndReopen()
      clock.now += RESTORE_POINT_MAX_AGE_SECONDS + 1
      writeSnapshotFile(context, clock.now, [makeEntry('later')])
      expect(ids(pendingEntries(context))).toEqual(['later'])
    })
  })
})
