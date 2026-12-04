export interface SessionRecord {
  pid: number
  sessionId: string
  cwd: string
  name?: string
  kind?: string
  entrypoint?: string
  startedAt: number
}

export interface SnapshotEntry {
  pid: number
  session_id: string
  launch_cwd: string
  name: string
  started_at: number
  cwd: string
  terminal: string
}
