import { shellQuote } from './format.js'

export const ZSHRC_MARKER = '# ccpr:managed'

export const hookLine = (hookFile: string): string =>
  `[[ -r ${shellQuote(hookFile)} ]] && source ${shellQuote(hookFile)} ${ZSHRC_MARKER}`

const isManagedLine = (line: string): boolean => line.includes(ZSHRC_MARKER)

export const hasHookLine = (zshrc: string, hookFile: string): boolean => zshrc.split('\n').includes(hookLine(hookFile))

export const removeHookLine = (zshrc: string): string =>
  zshrc
    .split('\n')
    .filter((line) => isManagedLine(line) === false)
    .join('\n')

export function addHookLine(zshrc: string, hookFile: string): string {
  if (hasHookLine(zshrc, hookFile)) {
    return zshrc
  }
  const withoutStaleLine = removeHookLine(zshrc)
  const separator = withoutStaleLine === '' || withoutStaleLine.endsWith('\n') ? '' : '\n'
  return `${withoutStaleLine}${separator}${hookLine(hookFile)}\n`
}
