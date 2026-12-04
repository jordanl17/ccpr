import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { takeClaim } from '../src/claims.js'
import { runResume } from '../src/ui.js'
import { makeContext, makeEntry, makeTempDir, writeSnapshotFile } from './helpers.js'

const prompts = vi.hoisted(() => ({ pick: vi.fn() }))

vi.mock('@clack/prompts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@clack/prompts')>()),
  select: prompts.pick,
}))

const realClock = { nowSeconds: () => Math.floor(Date.now() / 1000) }

function setup(entries: (folder: string) => ReturnType<typeof makeEntry>[], overrides = {}) {
  const folder = makeTempDir()
  const fixture = makeContext({ ...realClock, ...overrides })
  writeSnapshotFile(fixture.context, fixture.context.nowSeconds(), entries(folder))
  return { ...fixture, folder }
}

const inFolder = (sessionId: string, folder: string, startedAt = 1) =>
  makeEntry(sessionId, { launch_cwd: folder, cwd: folder, started_at: startedAt })

function captureOutput() {
  const out = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  return {
    stdout: () => out.mock.calls.map(([line]) => String(line)).join('\n'),
    stderr: () => err.mock.calls.map(([line]) => String(line)).join('\n'),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  prompts.pick.mockReset()
})

describe('runResume', () => {
  it('resumes the one matching session without asking, from its own folder', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('abc', dir), makeEntry('other', { launch_cwd: '/elsewhere', cwd: '/elsewhere' })])
    state.interactiveExitCode = 3
    const output = captureOutput()
    const code = await runResume(context, folder, true)
    expect(code).toBe(3)
    expect(prompts.pick).not.toHaveBeenCalled()
    expect(state.interactiveRuns).toEqual([{ command: 'claude', args: ['--resume', 'abc'], cwd: folder }])
    expect(output.stdout()).toBe(`Resuming "name-abc" in ${folder}`)
    expect(takeClaim(context.paths.claimsDir, 'abc', context.nowSeconds())).toBe(false)
  })

  it('opens a picker newest first when several sessions match, and resumes the pick', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('older', dir, 1), inFolder('newer', dir, 9)])
    captureOutput()
    prompts.pick.mockImplementation(async ({ options }: { options: { value: string }[] }) => options.at(1)?.value)
    await runResume(context, folder, true)
    const [[pickerArgs]] = prompts.pick.mock.calls as [[{ options: { value: string }[] }]]
    expect(pickerArgs.options.map(({ value }) => value)).toEqual(['newer', 'older'])
    expect(state.interactiveRuns.map(({ args }) => args[1])).toEqual(['older'])
  })

  it('says nothing is pending for the folder and exits 1 when nothing matches', async () => {
    const { context, state, folder } = setup(() => [makeEntry('other', { launch_cwd: '/elsewhere', cwd: '/elsewhere' })])
    const output = captureOutput()
    expect(await runResume(context, folder, true)).toBe(1)
    expect(output.stderr()).toBe(`No pending session for ${folder}. Run 'ccpr list' to see all.`)
    expect(prompts.pick).not.toHaveBeenCalled()
    expect(state.interactiveRuns).toEqual([])
  })

  it('does not offer a session another tab has claimed', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('abc', dir)])
    takeClaim(context.paths.claimsDir, 'abc', context.nowSeconds())
    captureOutput()
    expect(await runResume(context, folder, true)).toBe(1)
    expect(state.interactiveRuns).toEqual([])
  })

  it('refuses inside Claude Code and claims nothing', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('abc', dir)], { env: { CLAUDECODE: '1' } })
    const output = captureOutput()
    expect(await runResume(context, folder, true)).toBe(1)
    expect(output.stderr()).toBe('Already inside Claude Code. Run this in a plain terminal tab.')
    expect(state.interactiveRuns).toEqual([])
    expect(takeClaim(context.paths.claimsDir, 'abc', context.nowSeconds())).toBe(true)
  })

  it('prints the resume lines without claiming or spawning when output is not a terminal', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('older', dir, 1), inFolder('newer', dir, 9)])
    const output = captureOutput()
    expect(await runResume(context, folder, false)).toBe(0)
    expect(output.stdout().split('\n')).toEqual([`cd '${folder}' && claude --resume newer`, `cd '${folder}' && claude --resume older`])
    expect(state.interactiveRuns).toEqual([])
    expect(existsSync(join(context.paths.claimsDir, 'newer'))).toBe(false)
  })

  it('releases the claim when claude cannot start', async () => {
    const { context, state, folder } = setup((dir) => [inFolder('abc', dir)])
    state.interactiveExitCode = 127
    captureOutput()
    expect(await runResume(context, folder, true)).toBe(127)
    expect(existsSync(join(context.paths.claimsDir, 'abc'))).toBe(false)
  })

  it('releases the claim and exits 1 when the session folder is gone', async () => {
    const gone = (folder: string) => join(folder, 'deleted')
    const { context, state, folder } = setup((dir) => [makeEntry('abc', { launch_cwd: dir, cwd: gone(dir) })])
    const output = captureOutput()
    expect(await runResume(context, folder, true)).toBe(1)
    expect(output.stderr()).toContain(`Folder ${gone(folder)} no longer exists`)
    expect(state.interactiveRuns).toEqual([])
    expect(existsSync(join(context.paths.claimsDir, 'abc'))).toBe(false)
  })
})
