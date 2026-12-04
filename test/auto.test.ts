import { existsSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { isAutoOff, setAuto } from '../src/auto.js'
import { runChecks } from '../src/doctor.js'
import { runAuto } from '../src/ui.js'
import { makeContext } from './helpers.js'

function captureOutput(action: () => void): string {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
  try {
    action()
    return log.mock.calls.map(([line]) => String(line)).join('\n')
  } finally {
    log.mockRestore()
  }
}

describe('auto toggle', () => {
  it('is on by default', () => {
    const { context } = makeContext()
    expect(isAutoOff(context.paths)).toBe(false)
  })

  it('turns off by creating the marker file, even before the data dir exists', () => {
    const { context } = makeContext()
    setAuto(context.paths, false)
    expect(existsSync(context.paths.autoOffFile)).toBe(true)
    expect(isAutoOff(context.paths)).toBe(true)
  })

  it('turns back on by removing the marker, and tolerates it already being gone', () => {
    const { context } = makeContext()
    setAuto(context.paths, false)
    setAuto(context.paths, true)
    setAuto(context.paths, true)
    expect(isAutoOff(context.paths)).toBe(false)
  })
})

describe('runAuto', () => {
  it('prints the current state when no state is given', () => {
    const { context } = makeContext()
    expect(captureOutput(() => runAuto(context, undefined))).toBe('Automatic resume offer: on')
    setAuto(context.paths, false)
    expect(captureOutput(() => runAuto(context, undefined))).toBe('Automatic resume offer: off')
  })

  it('off writes the marker and points to resume and arm', () => {
    const { context } = makeContext()
    const output = captureOutput(() => runAuto(context, 'off'))
    expect(isAutoOff(context.paths)).toBe(true)
    expect(output).toContain("'ccpr resume'")
    expect(output).toContain("'ccpr arm'")
  })

  it('on removes the marker', () => {
    const { context } = makeContext()
    setAuto(context.paths, false)
    captureOutput(() => runAuto(context, 'on'))
    expect(isAutoOff(context.paths)).toBe(false)
  })
})

describe('doctor', () => {
  it('reports the automatic resume offer state', () => {
    const { context } = makeContext()
    const autoCheck = () => runChecks(context).find(({ id }) => id === 'auto-offer')
    expect(autoCheck()).toMatchObject({ status: 'ok', message: 'Automatic resume offer: on.' })
    setAuto(context.paths, false)
    expect(autoCheck()).toMatchObject({ status: 'ok', message: 'Automatic resume offer: off.' })
  })
})
