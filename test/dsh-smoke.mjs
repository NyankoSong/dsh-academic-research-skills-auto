import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DSH_CLI = process.env.DSH_CLI ?? 'dsh'
const PROFILE = 'ars-smoke'

function run(args, env, timeoutMs = 120_000) {
  const result = spawnSync(DSH_CLI, args, {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  })
  if (result.error) throw new Error(`dsh ${args.join(' ')} failed: ${result.error.message}`)
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim()
    throw new Error(`dsh ${args.join(' ')} exited ${result.status}:\n${output}`)
  }
  return result
}

function pack(env, destination) {
  const result = spawnSync('pnpm', ['pack', '--pack-destination', destination], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 10 * 1024 * 1024,
  })
  if (result.error) throw new Error(`pnpm pack failed: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`pnpm pack exited ${result.status}:\n${result.stdout}\n${result.stderr}`)
  }
}

function probeSource(expected) {
  return `import { writeFileSync } from 'node:fs'

export const inject = ['skills']

export async function apply(ctx) {
  const expected = ${JSON.stringify(expected, null, 2)}
  const resultPath = process.env.ARS_SMOKE_RESULT
  try {
    const snapshot = await ctx.skills.snapshot({ cwd: process.cwd() })
    const loaded = []
    for (const entry of expected) {
      const summary = snapshot.skills.find(skill => skill.name === entry.name)
      if (!summary) throw new Error('missing summary: ' + entry.name)
      const definition = await ctx.skills.get(entry.name, { cwd: process.cwd() })
      if (!definition) throw new Error('missing definition: ' + entry.name)
      if (definition.content.trim().length === 0) throw new Error('empty definition: ' + entry.name)
      if (definition.invocation.modelInvocable !== entry.modelInvocable) throw new Error('model policy mismatch: ' + entry.name)
      if (definition.invocation.userInvocable !== entry.userInvocable) throw new Error('user policy mismatch: ' + entry.name)
      if (definition.resourceBase?.kind !== 'directory') throw new Error('missing resource base: ' + entry.name)
      loaded.push(entry.name)
    }
    writeFileSync(resultPath, JSON.stringify({ ok: true, complete: snapshot.complete, loaded }))
    process.exit(0)
  } catch (error) {
    writeFileSync(resultPath, JSON.stringify({ ok: false, error: error.stack ?? String(error) }))
    process.exit(1)
  }
}
`
}

async function main() {
  const catalog = JSON.parse(await readFile(join(ROOT, 'catalog.json'), 'utf8'))
  const expected = catalog.skills.map(entry => ({
    name: entry.name,
    modelInvocable: entry.kind === 'skill',
    userInvocable: true,
  }))
  const skills = expected.filter(entry => entry.modelInvocable).length
  const commands = expected.filter(entry => !entry.modelInvocable).length
  if (skills < 5 || commands < 16) throw new Error(`catalog is missing required entries: ${skills} skills, ${commands} commands`)

  const tempRoot = await mkdtemp(join(tmpdir(), 'ars-dsh-smoke-'))
  const resolvedTemp = await realpath(tempRoot)
  if (basename(resolvedTemp) !== basename(tempRoot) || !basename(resolvedTemp).startsWith('ars-dsh-smoke-')) {
    throw new Error(`unsafe temporary directory: ${resolvedTemp}`)
  }

  let succeeded = false
  try {
    const dshHome = join(resolvedTemp, 'home')
    const runtimeDir = join(resolvedTemp, 'runtime')
    const distDir = join(resolvedTemp, 'dist')
    const resultPath = join(resolvedTemp, 'result.json')
    await mkdir(dshHome, { recursive: true })
    await mkdir(runtimeDir, { recursive: true })
    await mkdir(distDir, { recursive: true })
    const env = {
      ...process.env,
      DSH_HOME: dshHome,
      DSH_PROFILE: PROFILE,
      XDG_RUNTIME_DIR: runtimeDir,
      ARS_SMOKE_RESULT: resultPath,
      CI: 'true',
    }
    delete env.DSH_PROFILE_DIR

    pack(env, distDir)
    const tarball = join(distDir, (await readdir(distDir)).find(name => name.endsWith('.tgz')))
    run(['--profile', PROFILE, '--from-default-profile', 'sdk', '--dump-config'], env)
    run(['plugin', '--profile', PROFILE, 'add', `file:${tarball}`], env)

    const probeDir = join(resolvedTemp, 'probe')
    await mkdir(probeDir, { recursive: true })
    await writeFile(join(probeDir, 'package.json'), `${JSON.stringify({
      name: '@local/ars-smoke-probe',
      version: '1.0.0',
      private: true,
      type: 'module',
      exports: { '.': './index.js' },
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    }, null, 2)}\n`)
    await writeFile(join(probeDir, 'index.js'), probeSource(expected))
    await writeFile(join(probeDir, 'cordis.patch.yml'), "- insert:\n    - id: ars-smoke-probe\n      name: '@local/ars-smoke-probe'\n")
    run(['plugin', '--profile', PROFILE, 'add', `link:${probeDir}`], env)

    run(['--profile', PROFILE], env, 30_000)
    const result = JSON.parse(await readFile(resultPath, 'utf8'))
    if (!result.ok) throw new Error(`DSH probe failed: ${result.error}`)
    if (result.complete !== true) throw new Error('DSH skill snapshot was incomplete')
    if (result.loaded.length !== skills + commands) throw new Error('DSH probe did not load every entry')
    console.log(`ARS_DSH_SMOKE_OK skills=${skills} commands=${commands} loaded=${result.loaded.length}`)
    succeeded = true
  } finally {
    if (succeeded) {
      const target = await realpath(tempRoot)
      if (!basename(target).startsWith('ars-dsh-smoke-')) throw new Error(`refusing to remove unexpected path: ${target}`)
      await rm(target, { recursive: true, force: true })
    } else {
      console.error(`ARS_DSH_SMOKE_DIAGNOSTICS=${tempRoot}`)
    }
  }
}

main().catch(error => {
  console.error(`ARS_DSH_SMOKE_FAILED: ${error.message}`)
  process.exit(1)
})
