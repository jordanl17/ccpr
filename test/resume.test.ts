import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { takeClaim } from '../src/claims.js'
import { claimResumeEntry, resumeCandidates } from '../src/resume.js'
import { makeContext, makeEntry, writeSnapshotFile } from './helpers.js'

const realClock = { nowSeconds: () => Math.floor(Date.now() / 1000) }

function contextWithPending(entries = [makeEntry('old', { started_at: 1 }), makeEntry('new', { started_at: 5 }), makeEntry('elsewhere', { launch_cwd: '/other', cwd: '/other' })]) {
  const { context } = makeContext(realClock)
  writeSnapshotFile(context, context.nowSeconds(), entries)
  return context
}

const sessionIds = (entries: { session_id: string }[]): string[] => entries.map((entry) => entry.session_id)

describe('resumeCandidates', () => {
  it('matches the launch folder, newest first', () => {
    expect(sessionIds(resumeCandidates(contextWithPending(), '/work/project'))).toEqual(['new', 'old'])
  })

  it('matches the resume folder when the launch folder differs', () => {
    const context = contextWithPending([makeEntry('moved', { launch_cwd: '/launched', cwd: '/work/project' })])
    expect(sessionIds(resumeCandidates(context, '/work/project'))).toEqual(['moved'])
  })

  it('returns nothing when no pending session belongs to the folder', () => {
    expect(resumeCandidates(contextWithPending(), '/nowhere')).toEqual([])
  })

  it('skips sessions whose claim is held and offers them again once the claim expires', () => {
    const context = contextWithPending()
    takeClaim(context.paths.claimsDir, 'new', context.nowSeconds())
    expect(sessionIds(resumeCandidates(context, '/work/project'))).toEqual(['old'])
    const later = { ...context, nowSeconds: () => context.nowSeconds() + 901 }
    expect(sessionIds(resumeCandidates(later, '/work/project'))).toEqual(['new', 'old'])
  })
})

describe('claimResumeEntry', () => {
  it('claims a single candidate without asking', async () => {
    const context = contextWithPending([makeEntry('only')])
    const choose = async () => {
      throw new Error('should not ask')
    }
    const entry = await claimResumeEntry(context, resumeCandidates(context, '/work/project'), choose)
    expect(entry?.session_id).toBe('only')
    expect(takeClaim(context.paths.claimsDir, 'only', context.nowSeconds())).toBe(false)
  })

  it('claims the entry the user picks from several', async () => {
    const context = contextWithPending()
    const entry = await claimResumeEntry(context, resumeCandidates(context, '/work/project'), async (entries) => entries.at(-1))
    expect(entry?.session_id).toBe('old')
  })

  it('returns undefined when the user cancels, claiming nothing', async () => {
    const context = contextWithPending()
    const entry = await claimResumeEntry(context, resumeCandidates(context, '/work/project'), async () => undefined)
    expect(entry).toBeUndefined()
    expect(takeClaim(context.paths.claimsDir, 'new', context.nowSeconds())).toBe(true)
  })

  it('drops a candidate that another tab claimed first and offers the rest', async () => {
    const context = contextWithPending()
    const candidates = resumeCandidates(context, '/work/project')
    mkdirSync(join(context.paths.claimsDir, 'new'), { recursive: true })
    const offered: string[][] = []
    const entry = await claimResumeEntry(context, candidates, async (entries) => {
      offered.push(sessionIds(entries))
      return entries[0]
    })
    expect(offered).toEqual([['new', 'old']])
    expect(entry?.session_id).toBe('old')
  })

  it('never shows an empty picker after losing the race on the last candidate', async () => {
    const context = contextWithPending()
    const candidates = resumeCandidates(context, '/work/project')
    candidates.forEach(({ session_id }) => mkdirSync(join(context.paths.claimsDir, session_id), { recursive: true }))
    const offered: string[][] = []
    const entry = await claimResumeEntry(context, candidates, async (entries) => {
      offered.push(sessionIds(entries))
      return entries[0]
    })
    expect(entry).toBeUndefined()
    expect(offered).toEqual([['new', 'old']])
  })

  it('returns undefined when every candidate was claimed elsewhere', async () => {
    const context = contextWithPending([makeEntry('only')])
    const candidates = resumeCandidates(context, '/work/project')
    mkdirSync(join(context.paths.claimsDir, 'only'), { recursive: true })
    expect(await claimResumeEntry(context, candidates, async (entries) => entries[0])).toBeUndefined()
  })
})
