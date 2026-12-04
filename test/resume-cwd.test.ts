import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cachedResumeCwd, findResumeCwd, slugify, transcriptCwds } from '../src/resume-cwd.js'
import { makeTempDir } from './helpers.js'

function writeTranscript(projectsDir: string, projectDir: string, sessionId: string, lines: string[]): void {
  mkdirSync(join(projectsDir, projectDir), { recursive: true })
  writeFileSync(join(projectsDir, projectDir, `${sessionId}.jsonl`), lines.join('\n'))
}

describe('slugify', () => {
  it('replaces every non-alphanumeric character with a dash', () => {
    expect(slugify('/Users/jo.hn/my repo_v2')).toBe('-Users-jo-hn-my-repo-v2')
  })
})

describe('transcriptCwds', () => {
  it('returns unique decoded cwd values', () => {
    const text = ['{"cwd":"/a/b","x":1}', '{"cwd":"/a/b"}', '{"cwd":"/c\\\\d"}', 'garbage'].join('\n')
    expect(transcriptCwds(text)).toEqual(['/a/b', '/c\\d'])
  })
})

describe('findResumeCwd', () => {
  it('uses the launch cwd when no transcript exists', () => {
    const projectsDir = makeTempDir()
    expect(findResumeCwd({ projectsDir, sessionId: 'abc', launchCwd: '/x/y' })).toEqual({
      cwd: '/x/y',
      transcriptFound: false,
    })
  })

  it('uses the launch cwd when it slugifies to the project dir', () => {
    const projectsDir = makeTempDir()
    writeTranscript(projectsDir, '-x-y', 'abc', ['{"cwd":"/x/y/sub"}'])
    expect(findResumeCwd({ projectsDir, sessionId: 'abc', launchCwd: '/x/y' }).cwd).toBe('/x/y')
  })

  it('falls back to a transcript cwd that slugifies to the project dir', () => {
    const projectsDir = makeTempDir()
    writeTranscript(projectsDir, '-repo-worktree', 'abc', ['{"cwd":"/elsewhere"}', '{"cwd":"/repo/worktree"}'])
    expect(findResumeCwd({ projectsDir, sessionId: 'abc', launchCwd: '/repo' })).toEqual({
      cwd: '/repo/worktree',
      transcriptFound: true,
    })
  })

  it('returns the launch cwd when no candidate matches', () => {
    const projectsDir = makeTempDir()
    writeTranscript(projectsDir, '-other', 'abc', ['{"cwd":"/nope"}'])
    expect(findResumeCwd({ projectsDir, sessionId: 'abc', launchCwd: '/repo' }).cwd).toBe('/repo')
  })
})

describe('cachedResumeCwd', () => {
  it('caches the result once a transcript exists and reuses it', () => {
    const projectsDir = makeTempDir()
    const cacheDir = join(makeTempDir(), 'cache')
    writeTranscript(projectsDir, '-repo-worktree', 'abc', ['{"cwd":"/repo/worktree"}'])
    const input = { projectsDir, sessionId: 'abc', launchCwd: '/repo' }
    expect(cachedResumeCwd(cacheDir, input)).toBe('/repo/worktree')
    expect(cachedResumeCwd(cacheDir, { ...input, launchCwd: '/changed' })).toBe('/repo/worktree')
  })

  it('does not cache while the transcript is missing', () => {
    const projectsDir = makeTempDir()
    const cacheDir = join(makeTempDir(), 'cache')
    const input = { projectsDir, sessionId: 'abc', launchCwd: '/repo' }
    expect(cachedResumeCwd(cacheDir, input)).toBe('/repo')
    expect(existsSync(join(cacheDir, 'abc'))).toBe(false)
  })
})
