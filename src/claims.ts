import { mkdirSync, rmSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { ensureDir, fileAgeSeconds } from './files.js'

export const CLAIM_TTL_SECONDS = 900

export function takeClaim(claimsDir: string, sessionId: string, nowSeconds: number): boolean {
  const claim = join(claimsDir, sessionId)
  ensureDir(claimsDir)
  const age = fileAgeSeconds(claim, nowSeconds)
  if (age !== undefined && age >= CLAIM_TTL_SECONDS) {
    try {
      rmdirSync(claim)
    } catch {
      return false
    }
  }
  try {
    mkdirSync(claim)
    return true
  } catch {
    return false
  }
}

export function isClaimHeld(claimsDir: string, sessionId: string, nowSeconds: number): boolean {
  const age = fileAgeSeconds(join(claimsDir, sessionId), nowSeconds)
  return age !== undefined && age < CLAIM_TTL_SECONDS
}

export const releaseClaim = (claimsDir: string, sessionId: string): void => {
  rmSync(join(claimsDir, sessionId), { recursive: true, force: true })
}
