import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ARMED_SECONDS, arm, armedScope, isArmed } from '../src/arming.js'
import { claimEntry, claimMode, formatClaim, sameDirectory } from '../src/claim.js'
import { ageFile, makeContext, makeEntry, makeTempDir, writeSnapshotFile } from './helpers.js'

const realClock = { nowSeconds: () => Math.floor(Date.now() / 1000) }

function contextWithPending(entries = [makeEntry('a', { started_at: 1 }), makeEntry('b', { started_at: 2, launch_cwd: '/other', cwd: '/other' })]) {
  const { context } = makeContext(realClock)
  writeSnapshotFile(context, context.nowSeconds(), entries)
  return context
}

describe('claimMode', () => {
  it.each([
    [true, true, 'armed'],
    [true, false, 'armed'],
    [false, true, 'cwd-match'],
    [false, false, 'off'],
  ] as const)('armed=%s fresh=%s -> %s', (armed, fresh, expected) => {
    expect(claimMode(armed, fresh)).toBe(expected)
  })
})

describe('arming', () => {
  it('is armed only within ten minutes of the armed file', () => {
    const { context } = makeContext(realClock)
    expect(isArmed(context.paths, context.nowSeconds())).toBe(false)
    arm(context.paths, undefined)
    expect(isArmed(context.paths, context.nowSeconds())).toBe(true)
    ageFile(context.paths.armedFile, ARMED_SECONDS + 5)
    expect(isArmed(context.paths, context.nowSeconds())).toBe(false)
  })

  it('stores the selected session ids, or everything when none are given', () => {
    const { context } = makeContext(realClock)
    arm(context.paths, ['a', 'b'])
    expect(armedScope(context.paths)).toEqual(new Set(['a', 'b']))
    arm(context.paths, undefined)
    expect(armedScope(context.paths)).toBeUndefined()
  })
})

describe('claimEntry', () => {
  it('claims nothing when not armed and the terminal is not fresh', () => {
    expect(claimEntry(contextWithPending(), '/work/project', false)).toBeUndefined()
  })

  it('claims any pending entry in oldest-first order when armed', () => {
    const context = contextWithPending()
    arm(context.paths, undefined)
    expect(claimEntry(context, '/anywhere', false)?.session_id).toBe('a')
    expect(claimEntry(context, '/anywhere', false)?.session_id).toBe('b')
    expect(claimEntry(context, '/anywhere', false)).toBeUndefined()
  })

  it('restricts an armed claim to the selected sessions', () => {
    const context = contextWithPending()
    arm(context.paths, ['b'])
    expect(claimEntry(context, '/anywhere', false)?.session_id).toBe('b')
    expect(claimEntry(context, '/anywhere', false)).toBeUndefined()
  })

  it('matches only the entry whose launch cwd equals the tab cwd when the terminal is fresh', () => {
    const context = contextWithPending()
    expect(claimEntry(context, '/other', true)?.session_id).toBe('b')
    expect(claimEntry(context, '/nowhere', true)).toBeUndefined()
  })

  it('ignores an expired armed file', () => {
    const context = contextWithPending()
    arm(context.paths, undefined)
    ageFile(context.paths.armedFile, ARMED_SECONDS + 5)
    expect(claimEntry(context, '/work/project', false)).toBeUndefined()
  })
})

describe('sameDirectory', () => {
  it('resolves symlinks before comparing', async () => {
    const { symlinkSync } = await import('node:fs')
    const root = makeTempDir()
    const real = join(root, 'real')
    mkdirSync(real)
    symlinkSync(real, join(root, 'link'))
    expect(sameDirectory(join(root, 'link'), real)).toBe(true)
    expect(sameDirectory(real, join(root, 'missing'))).toBe(false)
  })
})

describe('formatClaim', () => {
  it('prints name, session id and cwd on three lines with newlines in the name flattened', () => {
    expect(formatClaim(makeEntry('abc', { name: 'two\nlines', cwd: '/x' }))).toBe('two lines\nabc\n/x')
  })
})
