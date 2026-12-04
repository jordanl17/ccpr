import { realpathSync } from 'node:fs'
import { delimiter, join } from 'node:path'

function realpathIfExists(file: string): string | undefined {
  try {
    return realpathSync(file)
  } catch {
    return undefined
  }
}

// process.execPath is the resolved binary, e.g. a Homebrew Cellar path that disappears on the next upgrade.
export function stableNodePath(execPath: string, searchPath: string | undefined): string {
  const binary = realpathIfExists(execPath) ?? execPath
  return (
    (searchPath ?? '')
      .split(delimiter)
      .filter((dir) => dir !== '')
      .map((dir) => join(dir, 'node'))
      .find((candidate) => realpathIfExists(candidate) === binary) ?? execPath
  )
}
