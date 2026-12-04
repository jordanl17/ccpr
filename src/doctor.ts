import { existsSync } from 'node:fs'
import { fileAgeSeconds, readTextIfExists } from './files.js'
import { reloadLaunchJob, writePlist, writeSupportFiles } from './install.js'
import { isAutoOff } from './auto.js'
import { LAUNCHD_LABEL } from './paths.js'
import { parseProgramArguments } from './plist.js'
import { listSnapshots, terminalSessions } from './snapshots.js'
import type { Context } from './system.js'
import { hasHookLine } from './zshrc.js'

export type CheckStatus = 'ok' | 'warn' | 'fail'

export interface Check {
  id: string
  status: CheckStatus
  message: string
  fixable?: boolean
}

export const STALE_SNAPSHOT_SECONDS = 300

const check = (id: string, status: CheckStatus, message: string, fixable = false): Check => ({
  id,
  status,
  message,
  fixable,
})

export function checkLaunchJob(context: Context): Check {
  if (existsSync(context.paths.plistFile) === false) {
    return check('launchd', 'fail', `Launch agent plist is missing (${context.paths.plistFile}). Run npx ccpr-tool install.`)
  }
  return context.launchctl.isLoaded(LAUNCHD_LABEL)
    ? check('launchd', 'ok', `Launch agent ${LAUNCHD_LABEL} is loaded.`)
    : check('launchd', 'fail', `Launch agent ${LAUNCHD_LABEL} is not loaded.`, true)
}

export function checkPlistPaths(context: Context): Check {
  const plist = readTextIfExists(context.paths.plistFile)
  if (plist === undefined) {
    return check('plist-paths', 'fail', 'Cannot read the launch agent plist.')
  }
  const [nodePath, cliEntry] = parseProgramArguments(plist)
  if (nodePath === undefined || existsSync(nodePath) === false) {
    return check('plist-paths', 'fail', `Node binary in the plist no longer exists (${nodePath ?? 'none'}).`, true)
  }
  if (cliEntry !== context.paths.bundleFile || existsSync(cliEntry) === false) {
    return check('plist-paths', 'fail', `The plist must run the installed copy at ${context.paths.bundleFile}, not ${cliEntry ?? 'nothing'}.`, true)
  }
  return check('plist-paths', 'ok', `Plist runs ${nodePath} ${cliEntry}.`)
}

export function checkZshrc(context: Context): Check {
  const zshrc = readTextIfExists(context.paths.zshrcFile) ?? ''
  if (hasHookLine(zshrc, context.paths.hookFile) === false) {
    return check('zshrc', 'fail', `Shell hook line is missing from ${context.paths.zshrcFile}. Run npx ccpr-tool install.`)
  }
  const missing = [context.paths.hookFile, context.paths.runnerFile].filter((file) => existsSync(file) === false)
  return missing.length === 0
    ? check('zshrc', 'ok', 'Shell hook line is present.')
    : check('zshrc', 'fail', `Shell hook files are missing (${missing.join(', ')}).`, true)
}

export function checkSessionsDir(context: Context): Check {
  return existsSync(context.paths.claudeSessionsDir)
    ? check('sessions-dir', 'ok', `${context.paths.claudeSessionsDir} exists.`)
    : check('sessions-dir', 'fail', `${context.paths.claudeSessionsDir} does not exist. Claude Code may have changed where it keeps sessions.`)
}

export function checkLatestSnapshot(context: Context): Check {
  const latest = listSnapshots(context.paths.snapshotsDir).at(-1)
  if (latest === undefined) {
    return check('snapshot-age', 'warn', 'No snapshots yet.')
  }
  const age = fileAgeSeconds(latest.file, context.nowSeconds())
  const seconds = Math.round(age ?? 0)
  return seconds > STALE_SNAPSHOT_SECONDS
    ? check('snapshot-age', 'warn', `Latest snapshot is ${seconds}s old (it is refreshed every 60s while sessions run).`)
    : check('snapshot-age', 'ok', `Latest snapshot is ${seconds}s old.`)
}

export function checkSessionFormat(context: Context): Check {
  const running = context.processes.claudeProcesses().length
  const saveable = terminalSessions(context).length
  if (running > 0 && saveable === 0) {
    return check(
      'session-format',
      'fail',
      `${running} claude processes with a terminal are running but none of them can be saved. Claude Code probably changed its session file format, so ccpr is saving nothing.`,
    )
  }
  return check('session-format', 'ok', `${saveable} saveable sessions, ${running} claude processes with a terminal.`)
}

export const checkAutoOffer = (context: Context): Check =>
  check('auto-offer', 'ok', `Automatic resume offer: ${isAutoOff(context.paths) ? 'off' : 'on'}.`)

export function runChecks(context: Context): Check[] {
  const plistChecks = existsSync(context.paths.plistFile) ? [checkPlistPaths(context)] : []
  return [
    checkLaunchJob(context),
    ...plistChecks,
    checkZshrc(context),
    checkSessionsDir(context),
    checkLatestSnapshot(context),
    checkSessionFormat(context),
    checkAutoOffer(context),
  ]
}

export function repair(context: Context): void {
  writeSupportFiles(context)
  writePlist(context)
  reloadLaunchJob(context)
}
