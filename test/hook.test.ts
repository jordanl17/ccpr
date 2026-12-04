import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { ARMED_SECONDS } from '../src/arming.js'
import { ageFile, makeTempDir } from './helpers.js'

const hookSource = join(import.meta.dirname, '..', 'shell', 'hook.zsh')

function hasZsh(): boolean {
  try {
    execFileSync('zsh', ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function writeScript(file: string, body: string): void {
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
}

interface Sandbox {
  dataDir: string
  runnerLog: string
  claudeLog: string
  run(options: { etime: string; reply: string; termProgram?: string; preamble?: string; command?: string }): { stderr: string; stdout: string }
}

function makeSandbox(): Sandbox {
  const root = makeTempDir()
  const bin = join(root, 'bin')
  const dataDir = join(root, 'data')
  mkdirSync(bin)
  mkdirSync(dataDir)
  const runnerLog = join(root, 'runner.log')
  const claudeLog = join(root, 'claude.log')
  writeScript(join(bin, 'pgrep'), 'echo 4242')
  writeScript(join(bin, 'ps'), 'echo "  $FAKE_ETIME"')
  writeScript(join(bin, 'claude'), `echo "$PWD $@" >> ${claudeLog}`)
  writeScript(join(root, 'fake-ccpr'), `echo "$@" >> ${runnerLog}\nprintf 'my session\\nabc-123\\n${root}\\n'`)
  writeFileSync(join(dataDir, 'runner'), `/bin/sh\n${join(root, 'fake-ccpr')}\n`)
  copyFileSync(hookSource, join(dataDir, 'hook.zsh'))
  return {
    dataDir,
    runnerLog,
    claudeLog,
    run({ etime, reply, termProgram = 'ghostty', preamble = '', command = '_ccpr_claim_on_first_prompt' }) {
      const result = spawnSync('zsh', ['-c', `${preamble}\nsource ${join(dataDir, 'hook.zsh')}; ${command}`], {
        input: `${reply}\n`,
        env: { PATH: `${bin}:/usr/bin:/bin`, FAKE_ETIME: etime, TERM_PROGRAM: termProgram, HOME: root },
        cwd: root,
        encoding: 'utf8',
      })
      return { stderr: result.stderr, stdout: result.stdout }
    },
  }
}

const readLog = (file: string): string => (existsSync(file) ? readFileSync(file, 'utf8') : '')

describe.skipIf(hasZsh() === false)('shell hook', () => {
  beforeAll(() => {
    expect(existsSync(hookSource)).toBe(true)
  })

  it('does nothing and never starts node when not armed and the terminal is old', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '2-03:04:05', reply: '' })
    expect(readLog(sandbox.runnerLog)).toBe('')
  })

  it('does nothing for an unknown terminal program', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '00:30', reply: '', termProgram: 'mystery' })
    expect(readLog(sandbox.runnerLog)).toBe('')
  })

  it('treats a terminal started under five minutes ago as fresh and passes --fresh', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '04:59', reply: '' })
    expect(readLog(sandbox.runnerLog)).toContain('--fresh')
    expect(readLog(sandbox.claudeLog)).toContain('--resume abc-123')
  })

  it('skips fresh mode without starting node when auto-off exists', () => {
    const sandbox = makeSandbox()
    writeFileSync(join(sandbox.dataDir, 'auto-off'), '')
    sandbox.run({ etime: '00:10', reply: '' })
    expect(readLog(sandbox.runnerLog)).toBe('')
    expect(readLog(sandbox.claudeLog)).toBe('')
  })

  it('still prompts when armed and auto-off exists', () => {
    const sandbox = makeSandbox()
    writeFileSync(join(sandbox.dataDir, 'auto-off'), '')
    writeFileSync(join(sandbox.dataDir, 'armed'), '{}')
    sandbox.run({ etime: '3-00:00:00', reply: '' })
    expect(readLog(sandbox.runnerLog)).toContain('claim')
    expect(readLog(sandbox.claudeLog)).toContain('--resume abc-123')
  })

  it('treats a terminal started five minutes ago as old', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '05:00', reply: '' })
    expect(readLog(sandbox.runnerLog)).toBe('')
  })

  it('invokes the runner without --fresh when armed', () => {
    const sandbox = makeSandbox()
    writeFileSync(join(sandbox.dataDir, 'armed'), '{}')
    sandbox.run({ etime: '3-00:00:00', reply: '' })
    const log = readLog(sandbox.runnerLog)
    expect(log).toContain('claim')
    expect(log).not.toContain('--fresh')
  })

  it('ignores an expired armed file', () => {
    const sandbox = makeSandbox()
    const armedFile = join(sandbox.dataDir, 'armed')
    writeFileSync(armedFile, '{}')
    ageFile(armedFile, ARMED_SECONDS + 30)
    sandbox.run({ etime: '3-00:00:00', reply: '' })
    expect(readLog(sandbox.runnerLog)).toBe('')
  })

  it('skips the resume when the reply is n', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '00:10', reply: 'n' })
    expect(readLog(sandbox.runnerLog)).toContain('claim')
    expect(readLog(sandbox.claudeLog)).toBe('')
  })

  it('releases the claim when the reply is n, and keeps it otherwise', () => {
    const sandbox = makeSandbox()
    const claimDir = join(sandbox.dataDir, 'claims', 'abc-123')
    mkdirSync(claimDir, { recursive: true })
    sandbox.run({ etime: '00:10', reply: 'n' })
    expect(existsSync(claimDir)).toBe(false)
    mkdirSync(claimDir, { recursive: true })
    sandbox.run({ etime: '00:10', reply: '' })
    expect(existsSync(claimDir)).toBe(true)
  })

  it('keeps the claim when the reply is n in an armed tab', () => {
    const sandbox = makeSandbox()
    const claimDir = join(sandbox.dataDir, 'claims', 'abc-123')
    mkdirSync(claimDir, { recursive: true })
    writeFileSync(join(sandbox.dataDir, 'armed'), '{}')
    sandbox.run({ etime: '3-00:00:00', reply: 'n' })
    expect(existsSync(claimDir)).toBe(true)
  })

  it('keeps working under user options that change regex and array behaviour', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '12:34', reply: '', preamble: 'setopt BASH_REMATCH KSH_ARRAYS NO_UNSET' })
    expect(readLog(sandbox.runnerLog)).toBe('')
  })

  it('does not register the prompt hook in a non-interactive shell', () => {
    const result = spawnSync('zsh', ['-c', `source ${hookSource}; print -r -- "hooks:\${precmd_functions[*]}"`], { encoding: 'utf8' })
    expect(result.stdout.trim()).toBe('hooks:')
    expect(result.stderr).toBe('')
  })

  it('warns loudly and skips the claim when the saved node binary is gone', () => {
    const sandbox = makeSandbox()
    writeFileSync(join(sandbox.dataDir, 'runner'), `/nonexistent/node\n${join(sandbox.dataDir, 'hook.zsh')}\n`)
    const { stderr } = sandbox.run({ etime: '00:10', reply: '' })
    expect(stderr).toContain('npx ccpr-tool doctor --fix')
    expect(readLog(sandbox.claudeLog)).toBe('')
  })

  it('provides a ccpr command that runs the installed copy', () => {
    const sandbox = makeSandbox()
    sandbox.run({ etime: '3-00:00:00', reply: '', command: 'ccpr arm' })
    expect(readLog(sandbox.runnerLog)).toContain('arm')
  })
})
