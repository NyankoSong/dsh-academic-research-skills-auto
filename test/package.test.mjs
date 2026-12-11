import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { lstat, readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REQUIRED_COMMANDS, REQUIRED_SKILLS } from '../tooling/lib/contract.mjs'
import { verifyManifest } from '../tooling/lib/manifest.mjs'
import { assertCatalogInventory, assertSourceLock } from '../tooling/lib/release.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

async function assertNoSymlinks(path) {
  const stat = await lstat(path)
  assert.equal(stat.isSymbolicLink(), false, `symlink not allowed: ${path}`)
  if (!stat.isDirectory()) return
  for (const entry of await readdir(path)) {
    if (entry === '__pycache__' || entry.endsWith('.pyc')) continue
    await assertNoSymlinks(join(path, entry))
  }
}

test('generated package contains the stable inventory and runtime core', async () => {
  const catalog = JSON.parse(await readFile(join(ROOT, 'catalog.json'), 'utf8'))
  assertCatalogInventory(catalog)
  const skills = catalog.skills.filter(entry => entry.kind === 'skill')
  const commands = catalog.skills.filter(entry => entry.kind === 'command')
  assert.ok(skills.length >= REQUIRED_SKILLS.length)
  assert.ok(commands.length >= REQUIRED_COMMANDS.length)
  for (const entry of skills) assert.ok(entry.description.length <= 480, `${entry.name} description exceeds DSH catalog cap`)

  for (const entry of catalog.skills) {
    const body = await readFile(join(ROOT, entry.file), 'utf8')
    assert.ok(body.trim().length > 0, `${entry.file} is empty`)
  }
  for (const path of ['scripts', 'shared', 'agents', 'docs', '.claude/CLAUDE.md', 'MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff', 'scripts/fixtures/claim_audit_calibration/gold_set.json', 'scripts/fixtures/transport_bodies/README.md', 'examples/benchmark_report_template.json', 'examples/passport_with_experiment_provenance.yaml']) {
    await lstat(join(ROOT, path))
  }
})

test('generated package records a consistent pinned upstream release', async () => {
  const lock = JSON.parse(await readFile(join(ROOT, 'source.lock.json'), 'utf8'))
  assertSourceLock(lock)
  assert.equal(lock.repository, 'https://github.com/Imbad0202/academic-research-skills')
})

test('generated package manifest hashes match and contains no symlinks', async () => {
  const { fileCount } = await verifyManifest(ROOT)
  assert.ok(fileCount > 100)
  for (const path of ['skills', 'commands', 'scripts', 'shared', 'agents', 'docs', '.claude']) {
    await assertNoSymlinks(join(ROOT, path))
  }
})

test('generated commands contain no Claude-only runtime tokens', async () => {
  for (const name of REQUIRED_COMMANDS) {
    const raw = await readFile(join(ROOT, 'commands', name, 'SKILL.md'), 'utf8')
    assert.doesNotMatch(raw, /\$\{CLAUDE_PLUGIN_ROOT\}/, name)
    assert.doesNotMatch(raw, /academic-research-skills:/, name)
    assert.doesNotMatch(raw, /Skill tool/, name)
    assert.doesNotMatch(raw, /^model:/m, name)
    assert.doesNotMatch(raw, /\$ARGUMENTS/, name)
    assert.doesNotMatch(raw, /python3 scripts\//, name)
    assert.doesNotMatch(raw, /`scripts\//, name)
    assert.doesNotMatch(raw, /`docs\/design\//, name)
    assert.match(raw, /user-invocable: true/, name)
    assert.match(raw, /disable-model-invocation: true/, name)
  }
})

test('package files whitelist includes every runtime asset group', async () => {
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
  for (const path of ['lib', 'catalog.json', 'source.lock.json', 'manifest.json', 'skills', 'commands', 'scripts', 'shared', 'agents', 'docs/*.md', 'docs/design', 'examples', '.claude', 'MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff', 'cordis.patch.yml', 'locale', 'icon.svg']) {
    assert.ok(pkg.files.includes(path), `package.files missing ${path}`)
  }
})

test('bundle patch mounts the package root so row metadata resolves', async () => {
  const patch = await readFile(join(ROOT, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /name: 'dsh-academic-research-skills-auto'/)
  assert.doesNotMatch(patch, /dsh-academic-research-skills-auto\/startup/)
})

test('packed tarball contains the complete runtime file set', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'ars-pack-test-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  const packed = spawnSync('pnpm', ['pack', '--pack-destination', temp], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 10 * 1024 * 1024,
  })
  assert.equal(packed.status, 0, packed.stderr)
  const tarball = join(temp, (await readdir(temp)).find(name => name.endsWith('.tgz')))
  const listed = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
  assert.equal(listed.status, 0, listed.stderr)
  const entries = new Set(listed.stdout.trim().split('\n'))
  const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'))
  for (const path of Object.keys(manifest.files)) {
    assert.ok(entries.has(`package/${path}`), `tarball missing manifest file: ${path}`)
  }
  for (const path of ['lib/startup.js', 'catalog.json', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'GOVERNANCE.md', 'examples/benchmark_report_template.json']) {
    assert.ok(entries.has(`package/${path}`), `tarball missing runtime file: ${path}`)
  }
  assert.equal([...entries].some(path => path.includes('node_modules/')), false)
})

test('README preserves upstream attribution and non-commercial license', async () => {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8')
  assert.match(readme, /Imbad0202\/academic-research-skills/)
  assert.match(readme, /Cheng-I Wu/)
  assert.match(readme, /CC-BY-NC-4\.0/)
})
