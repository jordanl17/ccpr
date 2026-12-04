import { LAUNCHD_LABEL, type Paths } from './paths.js'

export const SNAPSHOT_INTERVAL_SECONDS = 60

const DEFAULT_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'

export interface PlistInput {
  nodePath: string
  cliEntry: string
  paths: Paths
  env: NodeJS.ProcessEnv
}

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}

export const escapeXml = (value: string): string => value.replace(/[&<>"]/g, (char) => XML_ESCAPES[char] ?? char)

const unescapeXml = (value: string): string =>
  value.replace(/&(amp|lt|gt|quot);/g, (_match, name: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"' })[name] ?? '')

const stringElement = (value: string): string => `<string>${escapeXml(value)}</string>`

export function buildPlist({ nodePath, cliEntry, paths, env }: PlistInput): string {
  const environment = [
    ['PATH', DEFAULT_PATH],
    ...(env.XDG_DATA_HOME ? [['XDG_DATA_HOME', env.XDG_DATA_HOME]] : []),
  ]
  const environmentLines = environment.map(
    ([key, value]) => `    <key>${escapeXml(key ?? '')}</key>${stringElement(value ?? '')}`,
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0"><dict>',
    `  <key>Label</key>${stringElement(LAUNCHD_LABEL)}`,
    `  <key>ProgramArguments</key><array>${[nodePath, cliEntry, 'snapshot'].map(stringElement).join('')}</array>`,
    `  <key>StartInterval</key><integer>${SNAPSHOT_INTERVAL_SECONDS}</integer>`,
    '  <key>RunAtLoad</key><true/>',
    '  <key>EnvironmentVariables</key><dict>',
    ...environmentLines,
    '  </dict>',
    `  <key>StandardOutPath</key>${stringElement(paths.logFile)}`,
    `  <key>StandardErrorPath</key>${stringElement(paths.logFile)}`,
    '</dict></plist>',
    '',
  ].join('\n')
}

export function parseProgramArguments(plist: string): string[] {
  const [, arrayBody] = /<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist) ?? []
  return [...(arrayBody ?? '').matchAll(/<string>([\s\S]*?)<\/string>/g)].map(([, value]) => unescapeXml(value ?? ''))
}
