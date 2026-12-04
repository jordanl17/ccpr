import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { ensureDir } from './files.js'
import type { Paths } from './paths.js'

export type AutoState = 'on' | 'off'

export const isAutoOff = (paths: Paths): boolean => existsSync(paths.autoOffFile)

export const autoState = (paths: Paths): AutoState => (isAutoOff(paths) ? 'off' : 'on')

export function setAuto(paths: Paths, on: boolean): void {
  if (on) {
    rmSync(paths.autoOffFile, { force: true })
    return
  }
  ensureDir(paths.dataDir)
  writeFileSync(paths.autoOffFile, '')
}
