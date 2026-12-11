import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const inject = ['skills']

const DEFAULT_PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function resolveInside(root, path) {
  if (typeof path !== 'string' || path.trim() === '') throw new Error('catalog file path is required')
  const target = resolve(root, path)
  const rel = relative(resolve(root), target)
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`path escapes package root: ${path}`)
  }
  return target
}

function loadCatalog(packageRoot) {
  let catalog
  try {
    catalog = JSON.parse(readFileSync(resolveInside(packageRoot, 'catalog.json'), 'utf8'))
  } catch (error) {
    throw new Error(`unable to read ARS catalog; reinstall the bundle: ${error.message}`)
  }
  if (catalog === null || typeof catalog !== 'object' || !Array.isArray(catalog.skills)) {
    throw new Error('ARS catalog must contain a skills array')
  }

  const names = new Set()
  const definitions = []
  for (const entry of catalog.skills) {
    if (entry === null || typeof entry !== 'object') throw new Error('invalid ARS catalog entry')
    const { name, description, file, kind, skillDir } = entry
    if (typeof name !== 'string' || !SKILL_NAME.test(name)) {
      throw new Error(`invalid ARS skill name: ${String(name)}`)
    }
    if (names.has(name)) throw new Error(`duplicate ARS skill name: ${name}`)
    names.add(name)
    if (typeof description !== 'string' || description.trim() === '') {
      throw new Error(`ARS skill ${name} requires a description`)
    }
    if (kind !== 'skill' && kind !== 'command') {
      throw new Error(`ARS skill ${name} has invalid kind: ${String(kind)}`)
    }
    if (kind === 'skill' && (typeof skillDir !== 'string' || skillDir !== `skills/${name}`)) {
      throw new Error(`ARS skill ${name} has invalid skillDir`)
    }
    if (kind === 'skill' && file !== `${skillDir}/SKILL.md`) {
      throw new Error(`ARS skill ${name} instruction file escapes or mismatches its skillDir`)
    }
    if (kind === 'command' && file !== `commands/${name}/SKILL.md`) {
      throw new Error(`ARS command ${name} instruction file escapes or mismatches its name`)
    }

    const fullFile = resolveInside(packageRoot, file)
    let body
    try {
      body = readFileSync(fullFile, 'utf8')
    } catch (error) {
      throw new Error(`unable to load ARS skill ${name}; reinstall the bundle: ${error.message}`)
    }
    if (body.trim() === '') throw new Error(`ARS skill ${name} is empty`)

    const localRoot = kind === 'skill' ? resolveInside(packageRoot, skillDir) : undefined
    const pathNote = [
      '## DSH ARS resource roots',
      `DSH_ARS_ROOT=${packageRoot}`,
      localRoot === undefined
        ? `Vendored skills are under ${join(packageRoot, 'skills')}.`
        : `This skill's local resources are under ${localRoot}.`,
      'Resolve references/, agents/, templates/, examples/, and skill-local scripts/ against this skill directory when present.',
      'Resolve shared/, root scripts/, root agents/, docs/, and MODE_REGISTRY.md against DSH_ARS_ROOT.',
      'Sibling skill references written as <skill>/... resolve to ${DSH_ARS_ROOT}/skills/<skill>/... .',
      'Quote DSH_ARS_ROOT and resource paths in shell commands, especially when they contain spaces or non-ASCII characters.',
    ].join('\n')

    definitions.push({
      name,
      description,
      source: 'runtime',
      path: fullFile,
      content: `${pathNote}\n\n${body}`,
      resourceBase: { kind: 'directory', path: packageRoot },
      invocation: kind === 'skill'
        ? { modelInvocable: true, userInvocable: true }
        : { modelInvocable: false, userInvocable: true },
    })
  }
  return definitions
}

export function createRegistrar({ packageRoot = DEFAULT_PACKAGE_ROOT } = {}) {
  const root = resolve(packageRoot)
  return function register(ctx) {
    if (ctx?.skills === undefined) throw new Error('ARS registrar requires the skills service')
    const definitions = loadCatalog(root)
    const previousArsRoot = process.env.DSH_ARS_ROOT
    const setArsRoot = previousArsRoot === undefined
    if (setArsRoot) process.env.DSH_ARS_ROOT = root

    const disposers = []
    try {
      for (const definition of definitions) {
        disposers.push(ctx.skills.register(definition))
      }
    } catch (error) {
      for (const dispose of disposers.reverse()) dispose()
      throw error
    }

    return ctx.effect(() => () => {
      for (const dispose of disposers.reverse()) dispose()
      if (setArsRoot && process.env.DSH_ARS_ROOT === root) delete process.env.DSH_ARS_ROOT
    }, 'ars-auto-skills')
  }
}

export function apply(ctx) {
  return createRegistrar()(ctx)
}
