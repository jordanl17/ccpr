import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { resolvePaths } from '../src/paths.js'
import type { Context, Launchctl, ProcessTable } from '../src/system.js'
import type { SnapshotEntry } from '../src/types.js'

const temporaryDirs: string[] = []

afterEach(() => {
  temporaryDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

export function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ccpr-test-'))
  temporaryDirs.push(dir)
  return dir
}

export const NOW_SECONDS = 1_800_000_000

export interface FakeSystem {
  ttys: Record<number, string>
  alive: number[]
  loaded: boolean
  claudeProcessCount: number
  launchctlCalls: string[]
  interactiveRuns: { command: string; args: string[]; cwd: string }[]
  interactiveExitCode: number
}

export function makeContext(overrides: Partial<Context> = {}, system: Partial<FakeSystem> = {}) {
  const home = makeTempDir()
  const state: FakeSystem = { ttys: {}, alive: [], loaded: false, claudeProcessCount: 0, launchctlCalls: [], interactiveRuns: [], interactiveExitCode: 0, ...system }
  const processes: ProcessTable = {
    ttyByPid: (pids) => new Map(pids.flatMap((pid) => (state.ttys[pid] === undefined ? [] : [[pid, state.ttys[pid]] as [number, string]]))),
    isAlive: (pid) => state.alive.includes(pid),
    claudeProcesses: () => Array.from({ length: state.claudeProcessCount }, (_unused, index) => ({ pid: index + 1, tty: 'ttys001' })),
  }
  const launchctl: Launchctl = {
    isLoaded: () => state.loaded,
    bootstrap: (plistFile) => {
      state.launchctlCalls.push(`bootstrap ${plistFile}`)
      state.loaded = true
    },
    bootout: (label) => {
      state.launchctlCalls.push(`bootout ${label}`)
      state.loaded = false
    },
  }
  const context: Context = {
    paths: resolvePaths(home, {}),
    nowSeconds: () => NOW_SECONDS,
    bootTimeSeconds: () => 0,
    processes,
    launchctl,
    nodePath: process.execPath,
    cliEntry: join(home, 'cli.js'),
    hookSource: join(import.meta.dirname, '..', 'shell', 'hook.zsh'),
    env: {},
    runInteractive: (command, args, cwd) => {
      state.interactiveRuns.push({ command, args, cwd })
      return state.interactiveExitCode
    },
    ...overrides,
  }
  writeFileSync(context.cliEntry, '')
  return { context, state, home }
}

export function writeSessionFile(
  context: Context,
  fields: { pid: number; sessionId: string; cwd?: string; name?: string; kind?: string; entrypoint?: string; startedAt?: number },
): void {
  mkdirSync(context.paths.claudeSessionsDir, { recursive: true })
  const record = {
    cwd: '/work/project',
    name: 'session',
    kind: 'interactive',
    entrypoint: 'cli',
    startedAt: 1000,
    ...fields,
  }
  writeFileSync(join(context.paths.claudeSessionsDir, `${fields.pid}.json`), JSON.stringify(record))
}

export function writeSnapshotFile(context: Context, timestamp: number, entries: SnapshotEntry[]): string {
  mkdirSync(context.paths.snapshotsDir, { recursive: true })
  const file = join(context.paths.snapshotsDir, `${timestamp}.jsonl`)
  writeFileSync(file, entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n')
  return file
}

export const makeEntry = (sessionId: string, overrides: Partial<SnapshotEntry> = {}): SnapshotEntry => ({
  pid: 100,
  session_id: sessionId,
  launch_cwd: '/work/project',
  name: `name-${sessionId}`,
  started_at: 1000,
  cwd: '/work/project',
  terminal: 'ttys001',
  ...overrides,
})

export function ageFile(file: string, ageSeconds: number): void {
  const when = new Date((Date.now() / 1000 - ageSeconds) * 1000)
  utimesSync(file, when, when)
}
