import { chmod, copyFile, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { assertUpstreamContract } from './contract.mjs'
import { convertCommand } from './commands.mjs'
import { parseFrontmatter } from './frontmatter.mjs'
import { resolveInside, writeManifest } from './manifest.mjs'

const MANAGED_DIRS = ['skills', 'commands', 'scripts', 'shared', 'agents', 'docs', 'examples', '.claude']
const CORE_DIRS = ['scripts', 'shared', 'agents', 'docs']
const ROOT_FILES = ['MODE_REGISTRY.md', 'THIRD_PARTY.md', 'GOVERNANCE.md', 'LICENSE', 'NOTICE.md', 'CITATION.cff']
const REFERENCED_EXAMPLES = [
  'examples/benchmark_report_template.json',
  'examples/passport_with_experiment_provenance.yaml',
]
const REQUIRED_CORE = [...CORE_DIRS, '.claude/CLAUDE.md', ...ROOT_FILES, ...REFERENCED_EXAMPLES]
const REVISION = /^[0-9a-f]{40}$/
const MAX_CATALOG_DESCRIPTION = 480
const SIMPLIFIED_CHINESE_TRIGGERS = {
  'deep-research': '研究、深度研究、文献综述、系统综述、事实查核、引导研究',
  'academic-paper': '写论文、论文写作、审稿意见、修改论文、摘要、格式转换、引用核查、披露声明',
  'academic-paper-reviewer': '审稿、同行评审、论文评审、方法审查、修改后再审',
  'academic-pipeline': '学术流水线、从研究到论文、完整论文流程',
  'sr-screener': '系统综述筛选、文献筛选、资格筛查、PRISMA',
}

function normalizeDescription(name, description) {
  const base = description.replace(/\s+/g, ' ').trim()
  const triggers = SIMPLIFIED_CHINESE_TRIGGERS[name]
  const suffix = triggers === undefined ? '' : ` 中文触发：${triggers}。`
  if (base.length + suffix.length <= MAX_CATALOG_DESCRIPTION) return `${base}${suffix}`
  const budget = MAX_CATALOG_DESCRIPTION - suffix.length - 1
  let shortened = base.slice(0, budget)
  const lastSpace = shortened.lastIndexOf(' ')
  if (lastSpace > budget * 0.6) shortened = shortened.slice(0, lastSpace)
  return `${shortened.trimEnd()}…${suffix}`
}

function isExcludedUpstreamPath(path) {
  const parts = path.split('/')
  if (parts[0] === 'scripts') {
    if (parts[1] === 'fixtures') {
      if (parts.length === 2) return false
      if (parts[2] === 'claim_audit_calibration') {
        if (parts.length === 3) return false
        return parts[3] !== 'gold_set.json'
      }
      if (parts[2] === 'transport_bodies') return false
      if (parts[2] === 'review_target_context') return false
      return true
    }
    if (parts[1] === 'adapters' && (parts[2] === 'tests' || parts[2] === 'examples')) return true
    if (parts.length === 2) {
      const name = parts[1]
      if (/^test_.*\.py$/.test(name)) return true
      if (/^migrate_.*\.py$/.test(name)) return true
      if (/_smoke_test.*\.sh$/.test(name)) return true
      if ([
        'run_evals.py',
        'make_table2.py',
        'render_eval_comment.py',
        '_ci_pytest_manifest.toml',
        'run_ci_pytest_manifest.py',
        'check_ci_pytest_manifest.py',
      ].includes(name)) return true
    }
  }
  if (parts[0] === 'docs') {
    if (parts[1] === 'superpowers') return true
    if (parts[1] === 'migration' || parts[1] === 'changelog-archive') return true
    if (parts[1] === 'design' && parts[2] === 'snapshots') return true
  }
  return false
}

async function assertSafeSourcePath(sourceRoot, realSourceRoot, path) {
  const full = resolveInside(sourceRoot, path)
  let current = sourceRoot
  for (const part of path.split('/')) {
    current = join(current, part)
    const stat = await lstat(current)
    if (stat.isSymbolicLink()) throw new Error(`symbolic link is not allowed: ${path}`)
  }
  const realFull = await realpath(full)
  if (realFull !== realSourceRoot && !realFull.startsWith(`${realSourceRoot}${sep}`)) {
    throw new Error(`path escapes upstream root: ${path}`)
  }
  return full
}

async function assertNoSymlinks(root, path) {
  if (isExcludedUpstreamPath(path)) return
  const full = resolveInside(root, path)
  const stat = await lstat(full)
  if (stat.isSymbolicLink()) throw new Error(`symbolic link is not allowed: ${path}`)
  if (!stat.isDirectory()) return
  for (const entry of await readdir(full, { withFileTypes: true })) {
    if (entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue
    await assertNoSymlinks(root, `${path}/${entry.name}`)
  }
}

async function copyTree(sourceRoot, outputRoot, sourcePath, outputPath) {
  if (isExcludedUpstreamPath(sourcePath)) return
  const source = resolveInside(sourceRoot, sourcePath)
  const destination = resolveInside(outputRoot, outputPath)
  const stat = await lstat(source)
  if (stat.isSymbolicLink()) throw new Error(`symbolic link is not allowed: ${sourcePath}`)
  if (stat.isDirectory()) {
    await mkdir(destination, { recursive: true })
    for (const entry of await readdir(source, { withFileTypes: true })) {
      if (entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue
      await copyTree(sourceRoot, outputRoot, `${sourcePath}/${entry.name}`, `${outputPath}/${entry.name}`)
    }
    return
  }
  if (!stat.isFile()) throw new Error(`unsupported file type: ${sourcePath}`)
  await mkdir(dirname(destination), { recursive: true })
  await copyFile(source, destination)
  await chmod(destination, stat.mode & 0o777)
}

function isInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child))
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !rel.startsWith(sep))
}

export async function syncUpstream({ sourceDir, outputDir, ref, revision }) {
  if (typeof ref !== 'string' || ref.trim() === '') throw new Error('ref is required')
  if (typeof revision !== 'string' || !REVISION.test(revision)) {
    throw new Error('revision must be a full 40-character lowercase commit SHA')
  }
  const source = resolve(sourceDir)
  const output = resolve(outputDir)
  const realSource = await realpath(source)
  if (isInside(source, output)) throw new Error('output directory must not be inside the upstream checkout')
  if (output === resolve(output, sep)) throw new Error('refusing to use filesystem root as output')

  const manifestPath = await assertSafeSourcePath(source, realSource, '.claude-plugin/plugin.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (ref.replace(/^v/, '') !== manifest.version) {
    throw new Error(`ref ${ref} does not match upstream manifest version ${manifest.version}`)
  }

  for (const required of REQUIRED_CORE) {
    await assertSafeSourcePath(source, realSource, required)
  }
  const rootEntries = await readdir(source, { withFileTypes: true })
  const requirements = rootEntries
    .map(entry => entry.name)
    .filter(name => /^requirements.*\.txt$/.test(name))
    .sort()
  if (requirements.length === 0) throw new Error('upstream release has no requirements*.txt files')

  const commandsDir = await assertSafeSourcePath(source, realSource, 'commands')
  const commandEntries = await readdir(commandsDir, { withFileTypes: true })
  for (const entry of commandEntries) {
    if (/^ars-.*\.md$/.test(entry.name) && entry.isSymbolicLink()) {
      throw new Error(`symbolic link is not allowed: commands/${entry.name}`)
    }
  }
  const commandFiles = commandEntries
    .filter(entry => entry.isFile() && /^ars-.*\.md$/.test(entry.name))
    .map(entry => entry.name)
    .sort()
  const commandNames = commandFiles.map(file => file.replace(/\.md$/, ''))
  assertUpstreamContract(manifest, commandNames)

  const skillNames = manifest.skills.map(entry => entry.replace(/^\.\//, ''))
  const catalog = []
  const convertedCommands = []
  for (const name of skillNames) {
    const sourceSkillFile = `${name}/SKILL.md`
    const parsed = parseFrontmatter(await readFile(await assertSafeSourcePath(source, realSource, sourceSkillFile), 'utf8'))
    if (parsed.data.name !== name) {
      throw new Error(`skill directory ${name} does not match frontmatter name ${String(parsed.data.name)}`)
    }
    if (typeof parsed.data.description !== 'string' || parsed.data.description.trim() === '') {
      throw new Error(`skill ${name} requires a non-empty description`)
    }
    catalog.push({
      name,
      description: normalizeDescription(name, parsed.data.description),
      file: `skills/${name}/SKILL.md`,
      kind: 'skill',
      skillDir: `skills/${name}`,
    })
  }

  for (const file of commandFiles) {
    const name = file.replace(/\.md$/, '')
    const converted = convertCommand(await readFile(await assertSafeSourcePath(source, realSource, `commands/${file}`), 'utf8'), { skillNames })
    convertedCommands.push([name, converted])
    catalog.push({
      name: converted.name,
      description: converted.description,
      file: `commands/${name}/SKILL.md`,
      kind: 'command',
    })
  }

  for (const path of [...skillNames, ...CORE_DIRS, '.claude/CLAUDE.md', ...ROOT_FILES, ...REFERENCED_EXAMPLES, ...requirements]) {
    await assertNoSymlinks(source, path)
  }

  for (const dir of MANAGED_DIRS) {
    if (dir === 'docs') {
      const docsDir = resolveInside(output, dir)
      let entries
      try {
        entries = await readdir(docsDir)
      } catch (error) {
        if (error.code === 'ENOENT') continue
        throw error
      }
      for (const entry of entries) {
        if (entry === 'superpowers') continue
        await rm(resolveInside(docsDir, entry), { recursive: true, force: true })
      }
      continue
    }
    await rm(resolveInside(output, dir), { recursive: true, force: true })
  }

  for (const name of skillNames) {
    await copyTree(source, output, name, `skills/${name}`)
  }
  for (const dir of CORE_DIRS) {
    await copyTree(source, output, dir, dir)
  }
  for (const file of REFERENCED_EXAMPLES) {
    await copyTree(source, output, file, file)
  }
  await copyTree(source, output, '.claude/CLAUDE.md', '.claude/CLAUDE.md')
  for (const file of [...ROOT_FILES, ...requirements]) {
    await copyTree(source, output, file, file)
  }

  for (const [name, converted] of convertedCommands) {
    const destination = resolveInside(output, `commands/${name}/SKILL.md`)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, converted.markdown)
  }

  catalog.sort((a, b) => a.name.localeCompare(b.name))
  await writeFile(resolveInside(output, 'catalog.json'), `${JSON.stringify({ skills: catalog }, null, 2)}\n`)
  await writeFile(resolveInside(output, 'source.lock.json'), `${JSON.stringify({
    repository: 'https://github.com/Imbad0202/academic-research-skills',
    ref,
    revision,
    version: manifest.version,
    generator: 'dsh-academic-research-skills-auto/0.1.0',
  }, null, 2)}\n`)

  const docsEntries = await readdir(resolveInside(output, 'docs'))
  const managedDocs = docsEntries
    .filter(entry => entry !== 'superpowers')
    .sort()
    .map(entry => `docs/${entry}`)
  const managedPaths = [
    'catalog.json',
    'source.lock.json',
    'skills',
    'commands',
    ...CORE_DIRS.filter(dir => dir !== 'docs'),
    ...managedDocs,
    'examples',
    '.claude',
    ...ROOT_FILES,
    ...requirements,
  ]
  const { fileCount } = await writeManifest(output, managedPaths)
  return { skillCount: skillNames.length, commandCount: commandNames.length, fileCount }
}
