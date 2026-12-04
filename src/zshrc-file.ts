import { chmodSync, existsSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { readTextIfExists } from './files.js'

const DEFAULT_MODE = 0o644

// Write through a dotfiles symlink to its target, and never leave a half-written zshrc behind.
function writeAtomically(file: string, content: string): void {
  const target = existsSync(file) ? realpathSync(file) : file
  const mode = existsSync(target) ? statSync(target).mode & 0o777 : DEFAULT_MODE
  const temporaryFile = `${target}.ccpr-tmp`
  writeFileSync(temporaryFile, content)
  chmodSync(temporaryFile, mode)
  renameSync(temporaryFile, target)
}

export function updateZshrc(zshrcFile: string, transform: (content: string) => string): boolean {
  const before = readTextIfExists(zshrcFile) ?? ''
  const after = transform(before)
  if (after === before) {
    return false
  }
  writeAtomically(zshrcFile, after)
  return true
}
