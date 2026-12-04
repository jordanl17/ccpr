import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'

export const readTextIfExists = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined

export const listDir = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir) : [])

export const ensureDir = (dir: string): void => {
  mkdirSync(dir, { recursive: true })
}

export function fileAgeSeconds(file: string, nowSeconds: number): number | undefined {
  try {
    return nowSeconds - statSync(file).mtimeMs / 1000
  } catch {
    return undefined
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
