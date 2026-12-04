import { join } from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import { ensureDir, listDir, readTextIfExists } from './files.js'

const CWD_FIELD = /"cwd":"((?:[^"\\]|\\.)*)"/g

export const slugify = (value: string): string => value.replace(/[^A-Za-z0-9]/g, '-')

export function findTranscriptFile(projectsDir: string, sessionId: string): string | undefined {
  return listDir(projectsDir)
    .map((projectDir) => join(projectsDir, projectDir, `${sessionId}.jsonl`))
    .find((candidate) => existsSync(candidate))
}

export function transcriptCwds(transcriptText: string): string[] {
  const decoded = [...transcriptText.matchAll(CWD_FIELD)].flatMap(([, raw]) => {
    try {
      return [JSON.parse(`"${raw}"`) as string]
    } catch {
      return []
    }
  })
  return [...new Set(decoded)]
}

export interface ResumeCwdInput {
  projectsDir: string
  sessionId: string
  launchCwd: string
}

export interface ResumeCwdResult {
  cwd: string
  transcriptFound: boolean
}

export function findResumeCwd({ projectsDir, sessionId, launchCwd }: ResumeCwdInput): ResumeCwdResult {
  const transcript = findTranscriptFile(projectsDir, sessionId)
  if (transcript === undefined) {
    return { cwd: launchCwd, transcriptFound: false }
  }
  const projectSlug = transcript.split('/').slice(-2, -1)[0] ?? ''
  const candidates = [launchCwd, ...transcriptCwds(readTextIfExists(transcript) ?? '')]
  const match = candidates.find((candidate) => slugify(candidate) === projectSlug)
  return { cwd: match ?? launchCwd, transcriptFound: true }
}

export function cachedResumeCwd(cacheDir: string, input: ResumeCwdInput): string {
  const cacheFile = join(cacheDir, input.sessionId)
  const cached = readTextIfExists(cacheFile)
  if (cached !== undefined && cached !== '') {
    return cached
  }
  const { cwd, transcriptFound } = findResumeCwd(input)
  if (transcriptFound) {
    ensureDir(cacheDir)
    writeFileSync(cacheFile, cwd)
  }
  return cwd
}
