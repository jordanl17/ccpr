import { join } from 'node:path'

export interface Paths {
  home: string
  claudeSessionsDir: string
  claudeProjectsDir: string
  dataDir: string
  snapshotsDir: string
  cwdCacheDir: string
  claimsDir: string
  armedFile: string
  autoOffFile: string
  restorePointFile: string
  runnerFile: string
  bundleFile: string
  hookFile: string
  plistFile: string
  logFile: string
  zshrcFile: string
  legacyDir: string
}

export const LAUNCHD_LABEL = 'dev.ccpr.snapshot'

export function resolvePaths(home: string, env: NodeJS.ProcessEnv): Paths {
  const dataRoot = env.XDG_DATA_HOME || join(home, '.local', 'share')
  const dataDir = join(dataRoot, 'ccpr')
  return {
    home,
    claudeSessionsDir: join(home, '.claude', 'sessions'),
    claudeProjectsDir: join(home, '.claude', 'projects'),
    dataDir,
    snapshotsDir: join(dataDir, 'snapshots'),
    cwdCacheDir: join(dataDir, 'cwd-cache'),
    claimsDir: join(dataDir, 'claims'),
    armedFile: join(dataDir, 'armed'),
    autoOffFile: join(dataDir, 'auto-off'),
    restorePointFile: join(dataDir, 'restore-point.json'),
    runnerFile: join(dataDir, 'runner'),
    bundleFile: join(dataDir, 'ccpr.mjs'),
    hookFile: join(dataDir, 'hook.zsh'),
    plistFile: join(home, 'Library', 'LaunchAgents', `${LAUNCHD_LABEL}.plist`),
    logFile: join(home, 'Library', 'Logs', 'ccpr.log'),
    zshrcFile: join(env.ZDOTDIR || home, '.zshrc'),
    legacyDir: join(dataRoot, 'cc-sessions'),
  }
}
