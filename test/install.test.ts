import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setAuto } from '../src/auto.js'
import { runChecks, repair } from '../src/doctor.js'
import { install, reloadLaunchJob, uninstall } from '../src/install.js'
import { buildPlist, parseProgramArguments } from '../src/plist.js'
import { hasHookLine } from '../src/zshrc.js'
import { makeContext, makeEntry, writeSessionFile } from './helpers.js'

describe('install', () => {
  it('writes the plist, hook files and zshrc line, then bootstraps the job', () => {
    const { context, state } = makeContext({}, { ttys: { 1: 'ttys001' } })
    writeFileSync(context.paths.zshrcFile, 'export KEEP=1\n')
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    const report = install(context)
    const plist = readFileSync(context.paths.plistFile, 'utf8')
    expect(parseProgramArguments(plist)).toEqual([context.nodePath, context.paths.bundleFile, 'snapshot'])
    expect(readFileSync(context.paths.runnerFile, 'utf8')).toBe(`${context.nodePath}\n${context.paths.bundleFile}\n`)
    expect(readFileSync(context.paths.bundleFile, 'utf8')).toBe(readFileSync(context.cliEntry, 'utf8'))
    expect(existsSync(context.paths.hookFile)).toBe(true)
    expect(hasHookLine(readFileSync(context.paths.zshrcFile, 'utf8'), context.paths.hookFile)).toBe(true)
    expect(state.launchctlCalls.at(-1)).toBe(`bootstrap ${context.paths.plistFile}`)
    expect(report.zshrcChanged).toBe(true)
    expect(report.firstSnapshot.kind).toBe('written')
  })

  it('upgrades the installed copy when run again from a newer package', () => {
    const { context } = makeContext()
    install(context)
    writeFileSync(context.cliEntry, '// v2')
    install(context)
    expect(readFileSync(context.paths.bundleFile, 'utf8')).toBe('// v2')
    expect(existsSync(`${context.paths.bundleFile}.tmp`)).toBe(false)
  })

  it('keeps an existing auto-off marker on reinstall and on uninstall', () => {
    const { context } = makeContext()
    install(context)
    setAuto(context.paths, false)
    install(context)
    expect(existsSync(context.paths.autoOffFile)).toBe(true)
    uninstall(context, false)
    expect(existsSync(context.paths.autoOffFile)).toBe(true)
  })

  it('deletes the auto-off marker with the rest of the data on uninstall --delete-data', () => {
    const { context } = makeContext()
    install(context)
    setAuto(context.paths, false)
    uninstall(context, true)
    expect(existsSync(context.paths.autoOffFile)).toBe(false)
  })

  it('keeps working when run from the installed copy itself', () => {
    const { context } = makeContext()
    install(context)
    const fromCopy = { ...context, cliEntry: context.paths.bundleFile, hookSource: context.paths.hookFile }
    expect(() => install(fromCopy)).not.toThrow()
    expect(readFileSync(context.paths.bundleFile, 'utf8')).toBe(readFileSync(context.cliEntry, 'utf8'))
  })

  it('retries the bootstrap while launchd is still tearing the old job down', () => {
    const { context, state } = makeContext()
    const failures = { left: 2 }
    const launchctl = {
      ...context.launchctl,
      bootstrap: (plistFile: string) => {
        state.launchctlCalls.push(`bootstrap ${plistFile}`)
        failures.left -= 1
        if (failures.left >= 0) {
          throw new Error('Bootstrap failed: 5: Input/output error')
        }
      },
    }
    install({ ...context, launchctl })
    expect(state.launchctlCalls.filter((call) => call.startsWith('bootstrap'))).toHaveLength(3)
  })

  it('gives up with the launchctl error after the last attempt', () => {
    const { context } = makeContext()
    const launchctl = {
      ...context.launchctl,
      bootstrap: () => {
        throw new Error('Bootstrap failed: 5: Input/output error')
      },
    }
    expect(() => reloadLaunchJob({ ...context, launchctl })).toThrow('Input/output error')
  })

  it('is idempotent for the zshrc line', () => {
    const { context } = makeContext()
    install(context)
    const report = install(context)
    const lines = readFileSync(context.paths.zshrcFile, 'utf8').split('\n').filter((line) => line.includes('ccpr:managed'))
    expect(lines).toHaveLength(1)
    expect(report.zshrcChanged).toBe(false)
  })

  it('copies snapshots from the old prototype without overwriting', () => {
    const { context } = makeContext()
    const legacySnapshots = join(context.paths.legacyDir, 'snapshots')
    mkdirSync(legacySnapshots, { recursive: true })
    writeFileSync(join(legacySnapshots, '100.jsonl'), JSON.stringify(makeEntry('old')))
    writeFileSync(join(legacySnapshots, '200.jsonl'), JSON.stringify(makeEntry('older')))
    mkdirSync(context.paths.snapshotsDir, { recursive: true })
    writeFileSync(join(context.paths.snapshotsDir, '200.jsonl'), 'kept')
    const report = install(context)
    expect(report.migrated).toEqual({ legacyFound: true, copied: 1 })
    expect(readFileSync(join(context.paths.snapshotsDir, '200.jsonl'), 'utf8')).toBe('kept')
    expect(existsSync(join(legacySnapshots, '100.jsonl'))).toBe(true)
  })

  it('reports when there is no prototype to migrate', () => {
    const { context } = makeContext()
    expect(install(context).migrated).toEqual({ legacyFound: false, copied: 0 })
  })
})

describe('uninstall', () => {
  it('reverses the install and keeps data by default', () => {
    const { context, state } = makeContext()
    writeFileSync(context.paths.zshrcFile, 'export KEEP=1\n')
    install(context)
    const report = uninstall(context, false)
    expect(existsSync(context.paths.plistFile)).toBe(false)
    expect(existsSync(context.paths.hookFile)).toBe(false)
    expect(existsSync(context.paths.runnerFile)).toBe(false)
    expect(existsSync(context.paths.bundleFile)).toBe(false)
    expect(readFileSync(context.paths.zshrcFile, 'utf8')).toBe('export KEEP=1\n')
    expect(existsSync(context.paths.snapshotsDir)).toBe(true)
    expect(state.loaded).toBe(false)
    expect(report).toEqual({ zshrcChanged: true, dataDeleted: false })
  })

  it('deletes the data directory when asked', () => {
    const { context } = makeContext()
    install(context)
    uninstall(context, true)
    expect(existsSync(context.paths.dataDir)).toBe(false)
  })

  it('works when nothing was installed', () => {
    const { context } = makeContext()
    expect(() => uninstall(context, false)).not.toThrow()
  })
})

describe('doctor', () => {
  const statusOf = (checks: ReturnType<typeof runChecks>, id: string) => checks.find((entry) => entry.id === id)?.status

  it('passes on a fresh install with sessions', () => {
    const { context } = makeContext({ nowSeconds: () => Math.floor(Date.now() / 1000) }, { ttys: { 1: 'ttys001' }, claudeProcessCount: 1 })
    writeSessionFile(context, { pid: 1, sessionId: 'abc' })
    install(context)
    const checks = runChecks(context)
    expect(checks.map((entry) => entry.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'])
  })

  it('fails when the plist is missing', () => {
    const { context } = makeContext()
    mkdirSync(context.paths.claudeSessionsDir, { recursive: true })
    expect(statusOf(runChecks(context), 'launchd')).toBe('fail')
  })

  it('flags a node path that no longer exists and repairs it', () => {
    const { context } = makeContext()
    install(context)
    const moved = { ...context, nodePath: join(context.paths.dataDir, 'missing-node') }
    install(moved)
    const broken = runChecks(context).find((entry) => entry.id === 'plist-paths')
    expect(broken).toMatchObject({ status: 'fail', fixable: true })
    repair(context)
    expect(statusOf(runChecks(context), 'plist-paths')).toBe('ok')
  })

  it('flags a plist that still runs a package-manager cache path and repairs it', () => {
    const { context } = makeContext()
    install(context)
    const npxCopy = join(context.paths.home, '.npm', '_npx', 'abc', 'cli.js')
    mkdirSync(join(npxCopy, '..'), { recursive: true })
    writeFileSync(npxCopy, '')
    writeFileSync(context.paths.plistFile, buildPlist({ nodePath: context.nodePath, cliEntry: npxCopy, paths: context.paths, env: {} }))
    expect(runChecks(context).find((entry) => entry.id === 'plist-paths')).toMatchObject({ status: 'fail', fixable: true })
    repair(context)
    expect(statusOf(runChecks(context), 'plist-paths')).toBe('ok')
  })

  it('fails when the zshrc line is missing', () => {
    const { context } = makeContext()
    install(context)
    writeFileSync(context.paths.zshrcFile, '')
    expect(statusOf(runChecks(context), 'zshrc')).toBe('fail')
  })

  it('raises the loud warning when claude runs with a tty but no session files are readable', () => {
    const { context } = makeContext({}, { claudeProcessCount: 3 })
    mkdirSync(context.paths.claudeSessionsDir, { recursive: true })
    const check = runChecks(context).find((entry) => entry.id === 'session-format')
    expect(check?.status).toBe('fail')
    expect(check?.message).toContain('changed its session file format')
  })

  it('raises the loud warning when session files exist but none can be saved', () => {
    const { context } = makeContext({}, { claudeProcessCount: 2, ttys: { 1: 'ttys001' } })
    writeSessionFile(context, { pid: 1, sessionId: 'abc', kind: 'renamed-kind' })
    expect(statusOf(runChecks(context), 'session-format')).toBe('fail')
  })

  it('does not warn when no claude process is running', () => {
    const { context } = makeContext()
    mkdirSync(context.paths.claudeSessionsDir, { recursive: true })
    expect(statusOf(runChecks(context), 'session-format')).toBe('ok')
  })

  it('warns on a stale snapshot', () => {
    const { context } = makeContext({ nowSeconds: () => Math.floor(Date.now() / 1000) + 3600 })
    install(context)
    mkdirSync(context.paths.snapshotsDir, { recursive: true })
    writeFileSync(join(context.paths.snapshotsDir, '1.jsonl'), JSON.stringify(makeEntry('abc')))
    expect(statusOf(runChecks(context), 'snapshot-age')).toBe('warn')
  })
})
