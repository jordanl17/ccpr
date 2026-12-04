import { lstatSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shellQuote } from '../src/format.js'
import { ZSHRC_MARKER, addHookLine, hasHookLine, hookLine, removeHookLine } from '../src/zshrc.js'
import { updateZshrc } from '../src/zshrc-file.js'
import { makeTempDir } from './helpers.js'

const hookFile = '/Users/test/.local/share/ccpr/hook.zsh'

describe('zshrc editing', () => {
  it('appends one marked line', () => {
    const result = addHookLine('export A=1\n', hookFile)
    expect(result).toBe(`export A=1\n${hookLine(hookFile)}\n`)
    expect(result).toContain(ZSHRC_MARKER)
  })

  it('adds a newline first when the file does not end with one', () => {
    expect(addHookLine('export A=1', hookFile)).toBe(`export A=1\n${hookLine(hookFile)}\n`)
  })

  it('handles an empty file', () => {
    expect(addHookLine('', hookFile)).toBe(`${hookLine(hookFile)}\n`)
  })

  it('is idempotent', () => {
    const once = addHookLine('export A=1\n', hookFile)
    expect(addHookLine(once, hookFile)).toBe(once)
    expect(hasHookLine(once, hookFile)).toBe(true)
  })

  it('removes only the marked line and restores the original content', () => {
    const original = 'export A=1\nalias x=y\n'
    expect(removeHookLine(addHookLine(original, hookFile))).toBe(original)
  })

  it('replaces a managed line that points at an old hook path', () => {
    const stale = addHookLine('export A=1\n', '/old/data/ccpr/hook.zsh')
    const result = addHookLine(stale, hookFile)
    expect(result).toBe(`export A=1\n${hookLine(hookFile)}\n`)
  })

  it('quotes paths with spaces and quotes', () => {
    expect(hookLine("/Users/o'neil/ccpr dir/hook.zsh")).toContain(shellQuote("/Users/o'neil/ccpr dir/hook.zsh"))
  })
})

describe('updateZshrc', () => {
  it('creates a missing file, then leaves it untouched on the second run', () => {
    const zshrc = join(makeTempDir(), '.zshrc')
    expect(updateZshrc(zshrc, (content) => addHookLine(content, hookFile))).toBe(true)
    const first = readFileSync(zshrc, 'utf8')
    expect(updateZshrc(zshrc, (content) => addHookLine(content, hookFile))).toBe(false)
    expect(readFileSync(zshrc, 'utf8')).toBe(first)
  })

  it('preserves existing content', () => {
    const zshrc = join(makeTempDir(), '.zshrc')
    writeFileSync(zshrc, 'export KEEP=1\n')
    updateZshrc(zshrc, (content) => addHookLine(content, hookFile))
    expect(readFileSync(zshrc, 'utf8').startsWith('export KEEP=1\n')).toBe(true)
  })

  it('writes through a dotfiles symlink and keeps the file mode', () => {
    const dir = makeTempDir()
    const target = join(dir, 'dotfiles-zshrc')
    const zshrc = join(dir, '.zshrc')
    writeFileSync(target, 'export KEEP=1\n', { mode: 0o600 })
    symlinkSync(target, zshrc)
    updateZshrc(zshrc, (content) => addHookLine(content, hookFile))
    expect(lstatSync(zshrc).isSymbolicLink()).toBe(true)
    expect(readFileSync(target, 'utf8')).toContain(hookLine(hookFile))
    expect(statSync(target).mode & 0o777).toBe(0o600)
  })
})
