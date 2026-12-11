import { access, readFile, readdir } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'

const SKILL_NAMES = ['academic-paper', 'academic-paper-reviewer', 'academic-pipeline', 'deep-research', 'sr-screener']
const SIBLING_RE = new RegExp('`(' + SKILL_NAMES.join('|') + ')/([A-Za-z0-9_./-]+)`', 'g')
const LOCAL_RE = /`(references|agents|templates|examples|scripts)\/([A-Za-z0-9_./-]+)`/g

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function existsWithMarkdown(path) {
  return await exists(path) || await exists(`${path}.md`)
}

async function walkMarkdown(dir, visit) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) await walkMarkdown(path, visit)
    else if (entry.name.endsWith('.md')) await visit(path)
  }
}

export async function verifyResourceReferences(root) {
  const base = resolve(root)
  const skillsRoot = join(base, 'skills')
  const skillNames = (await readdir(skillsRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
  const missing = new Set()
  let checked = 0

  for (const skill of skillNames) {
    const skillDir = join(skillsRoot, skill)
    const text = await readFile(join(skillDir, 'SKILL.md'), 'utf8')
    for (const match of text.matchAll(SIBLING_RE)) {
      checked += 1
      const target = join(skillsRoot, match[1], match[2])
      if (!await existsWithMarkdown(target)) missing.add(`skills/${match[1]}/${match[2]}`)
    }
    for (const match of text.matchAll(LOCAL_RE)) {
      checked += 1
      const [, prefix, rest] = match
      let target
      if (prefix === 'scripts' && await exists(join(skillDir, 'scripts'))) {
        target = join(skillDir, 'scripts', rest)
      } else if (prefix === 'scripts') {
        target = join(base, 'scripts', rest)
      } else {
        target = join(skillDir, prefix, rest)
      }
      if (!await existsWithMarkdown(target)) missing.add(`${skill}/${prefix}/${rest}`)
    }
  }

  for (const dir of ['skills', 'shared']) {
    await walkMarkdown(join(base, dir), async path => {
      const text = await readFile(path, 'utf8')
      for (const match of text.matchAll(/`scripts\/fixtures\/([A-Za-z0-9_./-]+)`/g)) {
        checked += 1
        const target = join(base, 'scripts', 'fixtures', match[1])
        if (!await existsWithMarkdown(target)) missing.add(`scripts/fixtures/${match[1]}`)
      }
      for (const match of text.matchAll(/`examples\/([A-Za-z0-9_./-]+)`/g)) {
        checked += 1
        const rel = relative(base, path)
        const skillDir = rel.startsWith(`skills${sep}`) ? join(base, 'skills', rel.split(sep)[1]) : undefined
        const localExamples = skillDir === undefined ? undefined : join(skillDir, 'examples')
        const target = localExamples !== undefined && await exists(localExamples)
          ? join(localExamples, match[1])
          : join(base, 'examples', match[1])
        if (!await existsWithMarkdown(target)) missing.add(`examples/${match[1]}`)
      }
    })
  }

  return { checked, missing: [...missing].sort() }
}
