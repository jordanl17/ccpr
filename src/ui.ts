import { existsSync } from 'node:fs'
import { cancel, confirm, intro, isCancel, log, multiselect, outro, select } from '@clack/prompts'
import { arm } from './arming.js'
import { isAutoOff, setAuto } from './auto.js'
import { repair, runChecks, type Check, type CheckStatus } from './doctor.js'
import { releaseClaim } from './claims.js'
import { formatPendingList, resumeCommand, singleLineName } from './format.js'
import { install, uninstall } from './install.js'
import { pendingEntries } from './pending.js'
import { claimResumeEntry, resumeCandidates } from './resume.js'
import type { Context } from './system.js'
import type { SnapshotEntry } from './types.js'

export const isInteractive = (): boolean => Boolean(process.stdin.isTTY && process.stdout.isTTY)

const ARM_HINT = 'Open a new tab (Cmd-T) once per queued session within 10 minutes; each tab offers to resume the next one.'

export function runArm(context: Context, sessionIds?: string[]): number {
  const pending = pendingEntries(context)
  const queued = sessionIds === undefined ? pending : pending.filter((entry) => sessionIds.includes(entry.session_id))
  arm(context.paths, queued.map((entry) => entry.session_id))
  return queued.length
}

async function chooseSessions(entries: SnapshotEntry[]): Promise<string[] | undefined> {
  const choice = await multiselect({
    message: 'Queue which sessions? (space to toggle, enter to confirm)',
    options: entries.map((entry) => ({
      value: entry.session_id,
      label: entry.name,
      hint: entry.cwd,
    })),
    initialValues: entries.map((entry) => entry.session_id),
    required: false,
  })
  return isCancel(choice) ? undefined : choice
}

export async function runList(context: Context): Promise<void> {
  const entries = pendingEntries(context)
  console.log(formatPendingList(entries))
  if (entries.length === 0 || isInteractive() === false) {
    if (entries.length > 0) {
      console.log("\nTo reopen them: run 'ccpr arm', then press Cmd-T once per session, or run 'ccpr resume' in a session's folder.")
    }
    return
  }
  const chosen = await chooseSessions(entries)
  if (chosen === undefined || chosen.length === 0) {
    return
  }
  const count = runArm(context, chosen)
  console.log(`\n${count} sessions queued. ${ARM_HINT}`)
}

export function runArmCommand(context: Context): void {
  const count = runArm(context)
  console.log(`${count} sessions queued. ${ARM_HINT}`)
}

export type AutoState = 'on' | 'off'

const AUTO_MESSAGES: Record<AutoState, string> = {
  on: 'New tabs in a freshly started terminal will offer to resume again.',
  off: "New tabs will no longer offer to resume on their own. Run 'ccpr resume' in a folder, or 'ccpr arm' for several tabs.",
}

export function runAuto(context: Context, state: AutoState | undefined): void {
  if (state === undefined) {
    console.log(`Automatic resume offer: ${isAutoOff(context.paths) ? 'off' : 'on'}`)
    return
  }
  setAuto(context.paths, state === 'on')
  console.log(AUTO_MESSAGES[state])
}

async function chooseEntry(entries: SnapshotEntry[]): Promise<SnapshotEntry | undefined> {
  const choice = await select({
    message: 'Resume which session?',
    options: entries.map((entry) => ({ value: entry.session_id, label: entry.name, hint: entry.cwd })),
  })
  return isCancel(choice) ? undefined : entries.find((entry) => entry.session_id === choice)
}

const CLAUDE_NOT_STARTED = 127

export async function runResume(context: Context, tabCwd: string, interactive = isInteractive()): Promise<number> {
  if (context.env.CLAUDECODE === '1') {
    console.error('Already inside Claude Code. Run this in a plain terminal tab.')
    return 1
  }
  const candidates = resumeCandidates(context, tabCwd)
  if (candidates.length === 0) {
    console.error(`No pending session for ${tabCwd}. Run 'ccpr list' to see all.`)
    return 1
  }
  if (interactive === false) {
    console.log(candidates.map(resumeCommand).join('\n'))
    return 0
  }
  const entry = await claimResumeEntry(context, candidates, chooseEntry)
  if (entry === undefined) {
    console.error('No session was resumed.')
    return 1
  }
  if (existsSync(entry.cwd) === false) {
    releaseClaim(context.paths.claimsDir, entry.session_id)
    console.error(`Folder ${entry.cwd} no longer exists. claude --resume only finds a session from its own folder.`)
    return 1
  }
  console.log(`Resuming "${singleLineName(entry)}" in ${entry.cwd}`)
  const exitCode = context.runInteractive('claude', ['--resume', entry.session_id], entry.cwd)
  if (exitCode === CLAUDE_NOT_STARTED) {
    releaseClaim(context.paths.claimsDir, entry.session_id)
  }
  return exitCode
}

const STATUS_LABEL: Record<CheckStatus, string> = { ok: 'ok  ', warn: 'warn', fail: 'FAIL' }

const printCheck = ({ status, message }: Check): void => {
  const line = `${STATUS_LABEL[status]} ${message}`
  if (status === 'ok') {
    log.success(line)
  } else if (status === 'warn') {
    log.warn(line)
  } else {
    log.error(line)
  }
}

export async function runDoctor(context: Context, autoFix: boolean): Promise<number> {
  intro('ccpr doctor')
  const checks = runChecks(context)
  checks.forEach(printCheck)
  const failed = checks.filter(({ status }) => status === 'fail')
  const fixable = failed.some(({ fixable }) => fixable)
  if (fixable) {
    const shouldFix = autoFix || (isInteractive() && (await confirmFix()))
    if (shouldFix) {
      repair(context)
      log.success('Rewrote the launch agent and helper files with the current node path, then reloaded the job.')
    }
  }
  outro(failed.length === 0 ? 'All good.' : 'Problems found.')
  return failed.length === 0 ? 0 : 1
}

async function confirmFix(): Promise<boolean> {
  const answer = await confirm({ message: 'Rewrite the launch agent with the current node path and reload it?' })
  return isCancel(answer) ? false : answer
}

export async function runInstall(context: Context): Promise<void> {
  intro('ccpr install')
  const report = install(context)
  const { migrated, firstSnapshot } = report
  log.success(`Installed ccpr to ${context.paths.bundleFile}, run every 60s by ${context.nodePath}.`)
  if (migrated.legacyFound) {
    log.info(`Copied ${migrated.copied} snapshots from the old cc-sessions prototype. Remove the prototype's launch agent and zshrc lines by hand.`)
  }
  log.info(
    firstSnapshot.kind === 'empty'
      ? 'No running sessions to snapshot yet.'
      : `First snapshot saved: ${firstSnapshot.file}`,
  )
  outro('Open a new terminal tab to load the shell hook and the ccpr command.')
}

async function confirmDelete(): Promise<boolean | undefined> {
  const answer = await confirm({ message: 'Also delete saved snapshots and data?', initialValue: false })
  return isCancel(answer) ? undefined : answer
}

export async function runUninstall(context: Context, deleteData: boolean | undefined): Promise<void> {
  intro('ccpr uninstall')
  const shouldDelete = deleteData ?? (isInteractive() ? await confirmDelete() : false)
  if (shouldDelete === undefined) {
    cancel('Cancelled.')
    return
  }
  const report = uninstall(context, shouldDelete)
  log.success('Removed the launch agent, helper files and the zshrc line.')
  log.info(report.dataDeleted ? 'Deleted saved data.' : `Kept saved data in ${context.paths.dataDir}.`)
  outro('Done.')
}
