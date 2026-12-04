import { describe, expect, it } from 'vitest'
import { formatPendingList, resumeCommand, shellQuote } from '../src/format.js'
import { makeEntry } from './helpers.js'

describe('format', () => {
  it('quotes single quotes for the shell', () => {
    expect(shellQuote("a'b c")).toBe(`'a'\\''b c'`)
  })

  it('builds a copy-paste resume command from the resume cwd', () => {
    expect(resumeCommand(makeEntry('abc', { cwd: '/my dir' }))).toBe("cd '/my dir' && claude --resume abc")
  })

  it('lists each pending session with its command', () => {
    expect(formatPendingList([makeEntry('abc', { name: 'alpha' })])).toBe("alpha\n  cd '/work/project' && claude --resume abc\n")
  })

  it('explains an empty list', () => {
    expect(formatPendingList([])).toContain('No saved sessions')
  })
})
