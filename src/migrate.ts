import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ensureDir, listDir } from './files.js'
import type { Paths } from './paths.js'

export interface MigrationResult {
  legacyFound: boolean
  copied: number
}

function copyMissing(sourceDir: string, targetDir: string): number {
  ensureDir(targetDir)
  const missing = listDir(sourceDir).filter((name) => existsSync(join(targetDir, name)) === false)
  missing.forEach((name) => copyFileSync(join(sourceDir, name), join(targetDir, name)))
  return missing.length
}

export function migrateLegacy(paths: Paths): MigrationResult {
  const legacySnapshots = join(paths.legacyDir, 'snapshots')
  if (existsSync(legacySnapshots) === false) {
    return { legacyFound: false, copied: 0 }
  }
  const copied = copyMissing(legacySnapshots, paths.snapshotsDir)
  const legacyCache = join(paths.legacyDir, 'cwd-cache')
  if (existsSync(legacyCache)) {
    copyMissing(legacyCache, paths.cwdCacheDir)
  }
  return { legacyFound: true, copied }
}
