import { copyFileSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { ensureDir } from './files.js'
import { migrateLegacy } from './migrate.js'
import { LAUNCHD_LABEL } from './paths.js'
import { buildPlist } from './plist.js'
import { writeSnapshot, type SnapshotOutcome } from './snapshots.js'
import type { Context } from './system.js'
import { addHookLine, removeHookLine } from './zshrc.js'
import { updateZshrc } from './zshrc-file.js'

export const BOOTSTRAP_ATTEMPTS = 5
const BOOTSTRAP_RETRY_MS = 250

export interface InstallReport {
  migrated: { legacyFound: boolean; copied: number }
  zshrcChanged: boolean
  firstSnapshot: SnapshotOutcome
}

// The launch job may run the copy at any moment, so it must never see a half-written file.
function copyAtomically(source: string, target: string): void {
  if (resolve(source) === resolve(target)) {
    return
  }
  const temporaryFile = `${target}.tmp`
  copyFileSync(source, temporaryFile)
  renameSync(temporaryFile, target)
}

export function writeSupportFiles(context: Context): void {
  const { paths, nodePath, cliEntry, hookSource } = context
  ensureDir(paths.dataDir)
  copyAtomically(cliEntry, paths.bundleFile)
  copyAtomically(hookSource, paths.hookFile)
  writeFileSync(paths.runnerFile, `${nodePath}\n${paths.bundleFile}\n`)
}

export function writePlist(context: Context): void {
  const { paths, nodePath, env } = context
  mkdirSync(dirname(paths.plistFile), { recursive: true })
  mkdirSync(dirname(paths.logFile), { recursive: true })
  writeFileSync(paths.plistFile, buildPlist({ nodePath, cliEntry: paths.bundleFile, paths, env }))
}

function bootoutQuietly(context: Context): void {
  try {
    context.launchctl.bootout(LAUNCHD_LABEL)
  } catch {
    return
  }
}

const pause = (milliseconds: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

// launchd tears a booted-out job down asynchronously, so an immediate bootstrap can fail with an I/O error.
function bootstrapWithRetry(context: Context, attemptsLeft: number): void {
  try {
    context.launchctl.bootstrap(context.paths.plistFile)
  } catch (error) {
    if (attemptsLeft > 1) {
      pause(BOOTSTRAP_RETRY_MS)
      bootstrapWithRetry(context, attemptsLeft - 1)
      return
    }
    throw error
  }
}

export function reloadLaunchJob(context: Context): void {
  bootoutQuietly(context)
  bootstrapWithRetry(context, BOOTSTRAP_ATTEMPTS)
}

export function install(context: Context): InstallReport {
  const { paths } = context
  ensureDir(paths.snapshotsDir)
  const migrated = migrateLegacy(paths)
  writeSupportFiles(context)
  writePlist(context)
  reloadLaunchJob(context)
  const zshrcChanged = updateZshrc(paths.zshrcFile, (content) => addHookLine(content, paths.hookFile))
  const firstSnapshot = writeSnapshot(context)
  return { migrated, zshrcChanged, firstSnapshot }
}

export interface UninstallReport {
  zshrcChanged: boolean
  dataDeleted: boolean
}

export function uninstall(context: Context, deleteData: boolean): UninstallReport {
  const { paths } = context
  bootoutQuietly(context)
  rmSync(paths.plistFile, { force: true })
  const zshrcChanged = updateZshrc(paths.zshrcFile, removeHookLine)
  rmSync(paths.hookFile, { force: true })
  rmSync(paths.runnerFile, { force: true })
  rmSync(paths.bundleFile, { force: true })
  rmSync(paths.armedFile, { force: true })
  if (deleteData) {
    rmSync(paths.dataDir, { recursive: true, force: true })
  }
  return { zshrcChanged, dataDeleted: deleteData }
}
