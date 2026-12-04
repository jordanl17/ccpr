import { homedir, uptime } from 'node:os'
import { fileURLToPath } from 'node:url'
import { stableNodePath } from './node-path.js'
import { resolvePaths } from './paths.js'
import { systemLaunchctl, systemProcessTable, systemRunInteractive, type Context } from './system.js'

export function createSystemContext(env: NodeJS.ProcessEnv = process.env): Context {
  return {
    paths: resolvePaths(env.HOME || homedir(), env),
    nowSeconds: () => Math.floor(Date.now() / 1000),
    bootTimeSeconds: () => Math.floor(Date.now() / 1000 - uptime()),
    processes: systemProcessTable,
    launchctl: systemLaunchctl(process.getuid?.() ?? 0),
    nodePath: stableNodePath(process.execPath, env.PATH),
    // The build inlines every module into one file, so this URL is the CLI bundle itself.
    cliEntry: fileURLToPath(import.meta.url),
    hookSource: fileURLToPath(new URL('hook.zsh', import.meta.url)),
    env,
    runInteractive: systemRunInteractive,
  }
}
