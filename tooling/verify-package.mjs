#!/usr/bin/env node
import assert from 'node:assert/strict'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyManifest } from './lib/manifest.mjs'
import { assertCatalogInventory, assertSourceLock } from './lib/release.mjs'
import { verifyResourceReferences } from './lib/resources.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

async function assertNoSymlinks(path) {
  const stat = await lstat(path)
  assert.equal(stat.isSymbolicLink(), false, `symbolic link is not allowed: ${path}`)
  if (!stat.isDirectory()) return
  for (const entry of await readdir(path)) {
    if (entry === '__pycache__' || entry.endsWith('.pyc')) continue
    await assertNoSymlinks(join(path, entry))
  }
}

async function main() {
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'dsh-academic-research-skills-auto')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  for (const path of ['lib', 'catalog.json', 'source.lock.json', 'manifest.json', 'skills', 'commands', 'scripts', 'shared', 'agents', 'docs/*.md', 'docs/design', 'examples', '.claude', 'MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff', 'cordis.patch.yml', 'locale', 'icon.svg']) {
    assert.ok(pkg.files.includes(path), `package.files missing ${path}`)
  }

  const catalog = JSON.parse(await readFile(join(ROOT, 'catalog.json'), 'utf8'))
  assertCatalogInventory(catalog)
  const skillCount = catalog.skills.filter(entry => entry.kind === 'skill').length
  const commandCount = catalog.skills.filter(entry => entry.kind === 'command').length

  for (const entry of catalog.skills) {
    const body = await readFile(join(ROOT, entry.file), 'utf8')
    assert.ok(body.trim().length > 0, `${entry.file} is empty`)
    if (entry.kind === 'skill') assert.ok(entry.description.length <= 480, `${entry.name} description exceeds DSH catalog cap`)
    if (entry.kind === 'command') {
      assert.doesNotMatch(body, /\$\{CLAUDE_PLUGIN_ROOT\}/, entry.file)
      assert.doesNotMatch(body, /academic-research-skills:/, entry.file)
      assert.doesNotMatch(body, /Skill tool/, entry.file)
      assert.doesNotMatch(body, /^model:/m, entry.file)
      assert.doesNotMatch(body, /\$ARGUMENTS/, entry.file)
      assert.doesNotMatch(body, /python3 scripts\//, entry.file)
      assert.doesNotMatch(body, /`scripts\//, entry.file)
      assert.doesNotMatch(body, /`docs\/design\//, entry.file)
    }
  }

  for (const path of ['scripts', 'shared', 'agents', 'docs', 'examples', '.claude/CLAUDE.md', 'MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff', 'icon.svg', 'scripts/fixtures/claim_audit_calibration/gold_set.json', 'scripts/fixtures/transport_bodies/README.md', 'examples/benchmark_report_template.json', 'examples/passport_with_experiment_provenance.yaml']) {
    await lstat(join(ROOT, path))
  }
  for (const path of ['skills', 'commands', 'scripts', 'shared', 'agents', 'docs', '.claude']) {
    await assertNoSymlinks(join(ROOT, path))
  }
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(await readFile(join(ROOT, 'locale', `${locale}.json`), 'utf8')).meta
    assert.ok(meta.title && meta.description, `locale ${locale} metadata is incomplete`)
    assert.match(meta.description, /\/ars-plan/, `locale ${locale} lacks a starting command`)
  }
  const icon = await readFile(join(ROOT, 'icon.svg'), 'utf8')
  assert.match(icon, /<svg[\s>]/)
  assert.match(icon, /width="36"/)
  assert.match(icon, /height="36"/)
  assert.doesNotMatch(icon, /<rect[\s>]/)
  const patch = await readFile(join(ROOT, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /name: 'dsh-academic-research-skills-auto'/)
  const resources = await verifyResourceReferences(ROOT)
  assert.deepEqual(resources.missing, [], `missing skill resources: ${resources.missing.join(', ')}`)

  const rootFiles = ['MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff']
  const requirements = (await readdir(ROOT)).filter(name => /^requirements.*\.txt$/.test(name)).sort()
  const docsEntries = (await readdir(join(ROOT, 'docs'))).filter(name => name !== 'superpowers').sort()
  const managedPaths = [
    'catalog.json',
    'source.lock.json',
    'skills',
    'commands',
    'scripts',
    'shared',
    'agents',
    'examples',
    '.claude',
    ...rootFiles,
    ...requirements,
    ...docsEntries.map(name => `docs/${name}`),
  ]

  const lock = JSON.parse(await readFile(join(ROOT, 'source.lock.json'), 'utf8'))
  assertSourceLock(lock)
  const { fileCount } = await verifyManifest(ROOT, { managedPaths })
  console.log(`package verified: ${skillCount} skills, ${commandCount} commands, ${fileCount} hashed files`)
}

main().catch(error => {
  console.error(`package verification failed: ${error.message}`)
  process.exit(1)
})
