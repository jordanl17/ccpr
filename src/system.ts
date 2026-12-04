import { execFileSync, spawnSync } from 'node:child_process'
import { constants } from 'node:os'
import { basename } from 'node:path'
import type { Paths } from './paths.js'

export interface ClaudeProcess {
  pid: number
  tty: string
}

export interface ProcessTable {
  ttyByPid(pids: number[]): Map<number, string>
  isAlive(pid: number): boolean
  claudeProcesses(): ClaudeProcess[]
}

export interface Launchctl {
  isLoaded(label: string): boolean
  bootstrap(plistFile: string): void
  bootout(label: string): void
}

export interface Context {
  paths: Paths
  nowSeconds(): number
  bootTimeSeconds(): number
  processes: ProcessTable
  launchctl: Launchctl
  nodePath: string
  cliEntry: string
  hookSource: string
  env: NodeJS.ProcessEnv
  runInteractive(command: string, args: string[], cwd: string): number
}

const NO_TTY = '??'

export const hasRealTty = (tty: string | undefined): tty is string =>
  tty !== undefined && tty !== '' && tty !== NO_TTY

function runCapturing(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch (error) {
    const { stdout } = error as { stdout?: string | Buffer }
    return stdout === undefined ? '' : stdout.toString()
  }
}

export function parsePsPidTty(output: string): Map<number, string> {
  const pairs = output
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((fields) => fields.length >= 2)
    .map(([pid, tty]): [number, string] => [Number(pid), tty ?? NO_TTY])
  return new Map(pairs)
}

export function parseClaudeProcesses(output: string): ClaudeProcess[] {
  return output
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([, tty, command]) => hasRealTty(tty) && basename(command ?? '') === 'claude')
    .map(([pid, tty]) => ({ pid: Number(pid), tty: tty ?? NO_TTY }))
}

export const systemProcessTable: ProcessTable = {
  ttyByPid(pids) {
    if (pids.length === 0) {
      return new Map()
    }
    return parsePsPidTty(runCapturing('ps', ['-o', 'pid=,tty=', '-p', pids.join(',')]))
  },
  isAlive(pid) {
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM'
    }
  },
  claudeProcesses() {
    return parseClaudeProcesses(runCapturing('ps', ['-axo', 'pid=,tty=,command=']))
  },
}

const IGNORED_WHILE_CHILD_RUNS = ['SIGINT', 'SIGQUIT'] as const

export function systemRunInteractive(command: string, args: string[], cwd: string): number {
  const ignore = (): void => undefined
  IGNORED_WHILE_CHILD_RUNS.forEach((signal) => process.on(signal, ignore))
  try {
    const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
    if (result.error) {
      console.error(`ccpr: could not start ${command}: ${result.error.message}`)
      return 127
    }
    if (result.signal === null) {
      return result.status ?? 1
    }
    return 128 + (constants.signals[result.signal] ?? 0)
  } finally {
    IGNORED_WHILE_CHILD_RUNS.forEach((signal) => process.off(signal, ignore))
  }
}

export function systemLaunchctl(uid: number): Launchctl {
  const domain = `gui/${uid}`
  return {
    isLoaded(label) {
      try {
        execFileSync('launchctl', ['print', `${domain}/${label}`], { stdio: 'ignore' })
        return true
      } catch {
        return false
      }
    },
    bootstrap(plistFile) {
      try {
        execFileSync('launchctl', ['bootstrap', domain, plistFile], { stdio: ['ignore', 'ignore', 'pipe'] })
      } catch (error) {
        const { stderr } = error as { stderr?: string | Buffer }
        throw new Error(`launchctl bootstrap ${domain} ${plistFile} failed: ${stderr?.toString().trim() ?? 'unknown error'}`)
      }
    },
    bootout(label) {
      execFileSync('launchctl', ['bootout', `${domain}/${label}`], { stdio: 'ignore' })
    },
  }
}
