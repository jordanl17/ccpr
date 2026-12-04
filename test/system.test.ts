import { describe, expect, it } from 'vitest'
import { hasRealTty, parseClaudeProcesses, parsePsPidTty } from '../src/system.js'

describe('parsePsPidTty', () => {
  it('maps pids to ttys', () => {
    expect(parsePsPidTty('  101 ttys003\n  102 ??\n\n')).toEqual(
      new Map([
        [101, 'ttys003'],
        [102, '??'],
      ]),
    )
  })
})

describe('parseClaudeProcesses', () => {
  it('keeps claude commands that have a tty', () => {
    const output = [
      '  1 ttys001  claude',
      '  2 ??  claude',
      '  3 ttys002  /usr/local/bin/claude --resume abc',
      '  4 ttys003  vim claude.md',
    ].join('\n')
    expect(parseClaudeProcesses(output)).toEqual([
      { pid: 1, tty: 'ttys001' },
      { pid: 3, tty: 'ttys002' },
    ])
  })
})

describe('hasRealTty', () => {
  it.each([
    ['ttys001', true],
    ['??', false],
    ['', false],
    [undefined, false],
  ])('%s -> %s', (tty, expected) => {
    expect(hasRealTty(tty)).toBe(expected)
  })
})
