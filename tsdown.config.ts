import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/cli.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  clean: true,
  dts: false,
  fixedExtension: false,
  copy: ['shell/hook.zsh'],
  deps: { onlyImport: [] },
})
