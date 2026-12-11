import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm, symlink, mkdir, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUpstreamFixture } from './helpers.mjs'
import { syncUpstream } from '../tooling/lib/sync.mjs'
import { verifyManifest } from '../tooling/lib/manifest.mjs'

const REVISION = '74453f859a4625954e5d2a7dd30c5d716842d060'

async function outputDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ars-dsh-output-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

async function fixture(t) {
  const value = await createUpstreamFixture()
  t.after(() => value.cleanup())
  return value
}

test('syncUpstream generates five skills, sixteen commands, lock and hashes', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  const result = await syncUpstream({
    sourceDir: upstream.root,
    outputDir: output,
    ref: 'v3.24.5',
    revision: REVISION,
  })
  assert.equal(result.skillCount, 5)
  assert.equal(result.commandCount, 16)
  assert.equal(result.fileCount, 45)

  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'))
  assert.equal(catalog.skills.filter(entry => entry.kind === 'skill').length, 5)
  assert.equal(catalog.skills.filter(entry => entry.kind === 'command').length, 16)
  assert.equal(catalog.skills.find(entry => entry.name === 'ars-plan').kind, 'command')

  const lock = JSON.parse(await readFile(join(output, 'source.lock.json'), 'utf8'))
  assert.equal(lock.ref, 'v3.24.5')
  assert.equal(lock.revision, REVISION)
  assert.equal(lock.version, '3.24.5')

  const command = await readFile(join(output, 'commands/ars-plan/SKILL.md'), 'utf8')
  assert.doesNotMatch(command, /\$\{CLAUDE_PLUGIN_ROOT\}/)
  assert.match(command, /\$\{DSH_ARS_ROOT\}\/skills\/academic-paper\/SKILL\.md/)

  const verified = await verifyManifest(output)
  assert.equal(verified.fileCount, result.fileCount)
})

test('syncUpstream preserves non-managed repository sources', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await mkdir(join(output, 'tooling'), { recursive: true })
  await mkdir(join(output, 'docs/superpowers/plans'), { recursive: true })
  await writeFile(join(output, 'tooling/keep.mjs'), 'export const keep = true\n')
  await writeFile(join(output, 'docs/superpowers/plans/keep.md'), '# Keep plan\n')
  await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  assert.equal(await readFile(join(output, 'tooling/keep.mjs'), 'utf8'), 'export const keep = true\n')
  assert.equal(await readFile(join(output, 'docs/superpowers/plans/keep.md'), 'utf8'), '# Keep plan\n')
  const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'))
  assert.equal(Object.keys(manifest.files).some(path => path.startsWith('docs/superpowers/')), false)
})

test('verifyManifest detects modified vendored content', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  await writeFile(join(output, 'skills/deep-research/SKILL.md'), 'tampered\n')
  await assert.rejects(() => verifyManifest(output), /hash mismatch/)
})

test('verifyManifest rejects unlisted files in managed paths', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  await writeFile(join(output, 'skills/unlisted.md'), '# unexpected\n')
  await assert.rejects(() => verifyManifest(output, { managedPaths: ['skills'] }), /unlisted/)
})

test('syncUpstream fails closed when a required skill is missing', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await rm(join(upstream.root, 'sr-screener'), { recursive: true, force: true })
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
    /sr-screener/,
  )
})

test('syncUpstream fails closed when a required command is missing', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await rm(join(upstream.root, 'commands/ars-3w.md'))
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
    /ars-3w/,
  )
})

test('syncUpstream fails closed when required core layout is missing', async t => {
  for (const missing of ['shared', 'scripts', 'agents', 'docs', '.claude/CLAUDE.md']) {
    await t.test(missing, async t => {
      const upstream = await fixture(t)
      const output = await outputDir(t)
      await rm(join(upstream.root, missing), { recursive: true, force: true })
      await assert.rejects(
        () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
        new RegExp(missing.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      )
    })
  }
})

test('syncUpstream rejects symlinks in vendored content', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  const outside = join(upstream.root, 'outside.md')
  await writeFile(outside, '# outside\n')
  await rm(join(upstream.root, 'shared/example.md'))
  await symlink(outside, join(upstream.root, 'shared/example.md'))
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
    /symbolic link/,
  )
})

test('syncUpstream rejects symlinks in commands and metadata paths', async t => {
  for (const target of ['commands', '.claude', '.claude-plugin/plugin.json', 'commands/ars-plan.md']) {
    await t.test(target, async t => {
      const upstream = await fixture(t)
      const output = await outputDir(t)
      const outside = await outputDir(t)
      if (target === 'commands') {
        await rm(join(upstream.root, target), { recursive: true, force: true })
        await symlink(outside, join(upstream.root, target))
      } else if (target === '.claude') {
        await rm(join(upstream.root, target), { recursive: true, force: true })
        await symlink(outside, join(upstream.root, target))
      } else {
        const sourceFile = join(upstream.root, target)
        const content = await readFile(sourceFile)
        const outsideFile = join(outside, 'outside.md')
        await writeFile(outsideFile, content)
        await rm(sourceFile)
        await symlink(outsideFile, sourceFile)
      }
      await assert.rejects(
        () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
        /symbolic link|escapes/,
      )
    })
  }
})

test('syncUpstream rejects path escape entries and invalid revisions', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  const manifestPath = join(upstream.root, '.claude-plugin/plugin.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.skills.push('./../outside')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION }),
    /invalid upstream skill name/,
  )
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: 'abc' }),
    /revision/,
  )
})

test('syncUpstream rejects tag and manifest version mismatch', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await assert.rejects(
    () => syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v9.9.9', revision: REVISION }),
    /version/,
  )
})

test('syncUpstream excludes upstream tests fixtures and migration snapshots', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await mkdir(join(upstream.root, 'scripts/fixtures'), { recursive: true })
  await mkdir(join(upstream.root, 'scripts/adapters/tests'), { recursive: true })
  await mkdir(join(upstream.root, 'scripts/adapters/examples'), { recursive: true })
  await mkdir(join(upstream.root, 'docs/design/snapshots'), { recursive: true })
  await mkdir(join(upstream.root, 'docs/migration'), { recursive: true })
  await writeFile(join(upstream.root, 'scripts/test_dev.py'), 'test\n')
  await writeFile(join(upstream.root, 'scripts/fixtures/data.json'), '{}\n')
  await writeFile(join(upstream.root, 'scripts/adapters/tests/test_adapter.py'), 'test\n')
  await writeFile(join(upstream.root, 'scripts/adapters/examples/input.json'), '{}\n')
  await writeFile(join(upstream.root, 'docs/design/snapshots/page.html'), '<html></html>\n')
  await writeFile(join(upstream.root, 'docs/migration/old.md'), '# old\n')

  await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  for (const path of [
    'scripts/test_dev.py',
    'scripts/fixtures/data.json',
    'scripts/adapters/tests/test_adapter.py',
    'scripts/adapters/examples/input.json',
    'docs/design/snapshots/page.html',
    'docs/migration/old.md',
  ]) {
    await assert.rejects(() => access(join(output, path)), { code: 'ENOENT' })
  }
  await access(join(output, 'scripts/check.py'))
})

test('syncUpstream bounds catalog descriptions and preserves simplified Chinese triggers', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  const description = `${'Research methodology and evidence synthesis. '.repeat(30)}研究 文献综述 系统综述`
  await writeFile(
    join(upstream.root, 'deep-research/SKILL.md'),
    `---\nname: deep-research\ndescription: ${JSON.stringify(description)}\n---\n\n# Deep research\n`,
  )
  await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  const catalog = JSON.parse(await readFile(join(output, 'catalog.json'), 'utf8'))
  const normalized = catalog.skills.find(entry => entry.name === 'deep-research').description
  assert.ok(normalized.length <= 480)
  assert.match(normalized, /文献综述/)
  assert.match(normalized, /系统综述/)
})

test('syncUpstream includes additive skills and commands', async t => {
  const upstream = await fixture(t)
  const output = await outputDir(t)
  await mkdir(join(upstream.root, 'future-skill'), { recursive: true })
  await writeFile(join(upstream.root, 'future-skill/SKILL.md'), '---\nname: future-skill\ndescription: Future skill\n---\n\n# Future\n')
  await writeFile(join(upstream.root, 'commands/ars-future.md'), '---\nname: ars-future\ndescription: Future command\n---\n\nTrigger the `future-skill` skill in `future` mode.\n')
  const manifestPath = join(upstream.root, '.claude-plugin/plugin.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  manifest.skills.push('./future-skill')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

  const result = await syncUpstream({ sourceDir: upstream.root, outputDir: output, ref: 'v3.24.5', revision: REVISION })
  assert.equal(result.skillCount, 6)
  assert.equal(result.commandCount, 17)
})
