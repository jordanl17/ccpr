import { describe, expect, it } from 'vitest'
import { resolvePaths } from '../src/paths.js'
import { buildPlist, escapeXml, parseProgramArguments } from '../src/plist.js'

const paths = resolvePaths('/Users/test', {})

describe('buildPlist', () => {
  it('runs the absolute node binary with the cli entry and the snapshot command', () => {
    const plist = buildPlist({ nodePath: '/opt/node/bin/node', cliEntry: '/opt/ccpr/dist/cli.js', paths, env: {} })
    expect(plist).toContain('<key>Label</key><string>dev.ccpr.snapshot</string>')
    expect(plist).toContain('<string>/opt/node/bin/node</string><string>/opt/ccpr/dist/cli.js</string><string>snapshot</string>')
    expect(plist).toContain('<key>StartInterval</key><integer>60</integer>')
    expect(plist).toContain('<key>RunAtLoad</key><true/>')
    expect(plist).toContain('/Users/test/Library/Logs/ccpr.log')
  })

  it('escapes xml in paths and round-trips the program arguments', () => {
    const nodePath = '/odd & <path>/node'
    const plist = buildPlist({ nodePath, cliEntry: '/a/cli.js', paths, env: {} })
    expect(plist).not.toContain('<path>')
    expect(parseProgramArguments(plist)).toEqual([nodePath, '/a/cli.js', 'snapshot'])
  })

  it('passes XDG_DATA_HOME through only when set', () => {
    const base = { nodePath: '/n', cliEntry: '/c', paths }
    expect(buildPlist({ ...base, env: {} })).not.toContain('XDG_DATA_HOME')
    expect(buildPlist({ ...base, env: { XDG_DATA_HOME: '/data' } })).toContain('<key>XDG_DATA_HOME</key><string>/data</string>')
  })
})

describe('escapeXml', () => {
  it('escapes the xml special characters', () => {
    expect(escapeXml('a&b<c>"d')).toBe('a&amp;b&lt;c&gt;&quot;d')
  })
})

describe('resolvePaths', () => {
  it('respects XDG_DATA_HOME and ZDOTDIR', () => {
    const resolved = resolvePaths('/Users/test', { XDG_DATA_HOME: '/xdg', ZDOTDIR: '/zdot' })
    expect(resolved.dataDir).toBe('/xdg/ccpr')
    expect(resolved.legacyDir).toBe('/xdg/cc-sessions')
    expect(resolved.zshrcFile).toBe('/zdot/.zshrc')
  })

  it('defaults to ~/.local/share/ccpr and ~/.zshrc', () => {
    const resolved = resolvePaths('/Users/test', {})
    expect(resolved.dataDir).toBe('/Users/test/.local/share/ccpr')
    expect(resolved.zshrcFile).toBe('/Users/test/.zshrc')
  })
})
