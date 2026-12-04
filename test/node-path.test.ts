import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stableNodePath } from '../src/node-path.js'
import { makeTempDir } from './helpers.js'

describe('stableNodePath', () => {
  it('prefers a PATH symlink that resolves to the running binary', () => {
    const root = makeTempDir()
    const cellarBinary = join(root, 'Cellar', 'node', '22.12.0', 'bin', 'node')
    const brewBin = join(root, 'bin')
    mkdirSync(join(cellarBinary, '..'), { recursive: true })
    mkdirSync(brewBin)
    writeFileSync(cellarBinary, '')
    symlinkSync(cellarBinary, join(brewBin, 'node'))
    expect(stableNodePath(cellarBinary, `/nowhere:${brewBin}`)).toBe(join(brewBin, 'node'))
  })

  it('keeps the running binary when no PATH entry resolves to it', () => {
    const root = makeTempDir()
    const binary = join(root, 'node')
    writeFileSync(binary, '')
    expect(stableNodePath(binary, '/usr/bin:/bin')).toBe(binary)
    expect(stableNodePath(binary, undefined)).toBe(binary)
  })
})
