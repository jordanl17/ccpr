#!/usr/bin/env node
import { Argument, Command } from 'commander'
import pkg from '../package.json' with { type: 'json' }
import type { AutoState } from './auto.js'
import { claimEntry, formatClaim } from './claim.js'
import { createSystemContext } from './context.js'
import { writeSnapshot } from './snapshots.js'
import { runArmCommand, runAuto, runDoctor, runInstall, runList, runResume, runUninstall } from './ui.js'

const program = new Command()
  .name('ccpr')
  .description('Restore Claude Code terminal sessions after a Mac restart')
  .version(pkg.version)

program
  .command('list', { isDefault: true })
  .description('Show sessions waiting to be restored')
  .action(async () => runList(createSystemContext()))

program
  .command('arm')
  .description('Queue all pending sessions for 10 minutes, then press Cmd-T once per session')
  .action(() => runArmCommand(createSystemContext()))

const currentFolder = (): string => {
  try {
    return process.cwd()
  } catch {
    return process.env.PWD ?? ''
  }
}

program
  .command('resume')
  .description('Resume a pending session that was launched from this folder')
  .action(async () => {
    process.exitCode = await runResume(createSystemContext(), currentFolder())
  })

program
  .command('auto')
  .description('Turn the offer to resume in a freshly started terminal on or off')
  .addArgument(new Argument('[state]', 'on or off; omit to show the current state').choices(['on', 'off']))
  .action((state: AutoState | undefined) => runAuto(createSystemContext(), state))

program
  .command('install')
  .description('Install the launch agent and shell hook')
  .action(async () => runInstall(createSystemContext()))

program
  .command('uninstall')
  .description('Remove the launch agent and shell hook')
  .option('--delete-data', 'also delete saved snapshots')
  .option('--keep-data', 'keep saved snapshots without asking')
  .action(async (options: { deleteData?: boolean; keepData?: boolean }) =>
    runUninstall(createSystemContext(), options.keepData ? false : options.deleteData),
  )

program
  .command('snapshot')
  .description('Save the live sessions (run by launchd every 60 seconds)')
  .action(() => {
    writeSnapshot(createSystemContext())
  })

program
  .command('doctor')
  .description('Check the installation and the Claude Code session format')
  .option('--fix', 'repair fixable problems without asking')
  .action(async (options: { fix?: boolean }) => {
    process.exitCode = await runDoctor(createSystemContext(), options.fix === true)
  })

program
  .command('claim <cwd>', { hidden: true })
  .option('--fresh', 'the terminal app just started')
  .action((cwd: string, options: { fresh?: boolean }) => {
    const entry = claimEntry(createSystemContext(), cwd, options.fresh === true)
    if (entry) {
      console.log(formatClaim(entry))
    }
  })

try {
  await program.parseAsync()
} catch (error) {
  console.error(`ccpr: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
