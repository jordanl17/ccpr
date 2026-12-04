import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { singleLineName } from './format.js'
import { armedScope, isArmed } from './arming.js'
import { takeClaim } from './claims.js'
import { pendingEntries } from './pending.js'
import type { Context } from './system.js'
import type { SnapshotEntry } from './types.js'

export type ClaimMode = 'armed' | 'cwd-match' | 'off'

export function claimMode(armed: boolean, terminalFresh: boolean): ClaimMode {
  if (armed) {
    return 'armed'
  }
  return terminalFresh ? 'cwd-match' : 'off'
}

function resolveDirectory(directory: string): string {
  try {
    return realpathSync(directory)
  } catch {
    return resolve(directory)
  }
}

export const sameDirectory = (first: string, second: string): boolean =>
  resolveDirectory(first) === resolveDirectory(second)

export function claimEntry(context: Context, tabCwd: string, terminalFresh: boolean): SnapshotEntry | undefined {
  const { paths } = context
  const mode = claimMode(isArmed(paths, context.nowSeconds()), terminalFresh)
  if (mode === 'off') {
    return undefined
  }
  const scope = mode === 'armed' ? armedScope(paths) : undefined
  return pendingEntries(context)
    .filter((entry) => scope === undefined || scope.has(entry.session_id))
    .filter((entry) => mode === 'armed' || sameDirectory(entry.launch_cwd, tabCwd))
    .find((entry) => takeClaim(paths.claimsDir, entry.session_id, context.nowSeconds()))
}

export const formatClaim = (entry: SnapshotEntry): string =>
  [singleLineName(entry), entry.session_id, entry.cwd].join('\n')
