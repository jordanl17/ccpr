import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLAIM_TTL_SECONDS, takeClaim } from '../src/claims.js'
import { ageFile, makeTempDir } from './helpers.js'

const nowSeconds = (): number => Math.floor(Date.now() / 1000)

describe('takeClaim', () => {
  it('grants a claim once', () => {
    const claimsDir = join(makeTempDir(), 'claims')
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(true)
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(false)
  })

  it('grants independent claims for different sessions', () => {
    const claimsDir = join(makeTempDir(), 'claims')
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(true)
    expect(takeClaim(claimsDir, 'def', nowSeconds())).toBe(true)
  })

  it('keeps a claim that is younger than the ttl', () => {
    const claimsDir = makeTempDir()
    mkdirSync(join(claimsDir, 'abc'))
    ageFile(join(claimsDir, 'abc'), CLAIM_TTL_SECONDS - 60)
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(false)
  })

  it('reclaims a session once the claim is older than the ttl', () => {
    const claimsDir = makeTempDir()
    mkdirSync(join(claimsDir, 'abc'))
    ageFile(join(claimsDir, 'abc'), CLAIM_TTL_SECONDS + 60)
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(true)
    expect(takeClaim(claimsDir, 'abc', nowSeconds())).toBe(false)
  })
})
