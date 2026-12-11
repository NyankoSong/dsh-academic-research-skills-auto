#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { syncUpstream } from './lib/sync.mjs'

const { values } = parseArgs({
  options: {
    source: { type: 'string' },
    output: { type: 'string' },
    ref: { type: 'string' },
    revision: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})

if (values.help) {
  console.log('usage: node tooling/sync-upstream.mjs --source <dir> --ref <tag> --revision <40-hex-sha> [--output <dir>]')
  process.exit(0)
}

for (const key of ['source', 'ref', 'revision']) {
  if (!values[key]) {
    console.error(`missing required option: --${key}`)
    process.exit(2)
  }
}

try {
  const result = await syncUpstream({
    sourceDir: resolve(values.source),
    outputDir: resolve(values.output ?? process.cwd()),
    ref: values.ref,
    revision: values.revision,
  })
  console.log(`synced ${result.skillCount} skills, ${result.commandCount} commands, ${result.fileCount} files`)
} catch (error) {
  console.error(`sync failed: ${error.message}`)
  process.exit(1)
}
