import { stringify as stringifyYaml } from 'yaml'
import { parseFrontmatter } from './frontmatter.mjs'

const COMMAND_NAME = /^ars-[a-z0-9]+(?:-[a-z0-9]+)*$/

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function convertCommand(raw, { skillNames }) {
  const { data, body: rawBody } = parseFrontmatter(raw)
  const name = data.name
  const description = data.description
  if (typeof name !== 'string' || !COMMAND_NAME.test(name)) {
    throw new Error(`invalid ARS command name: ${String(name)}`)
  }
  if (typeof description !== 'string' || description.trim() === '') {
    throw new Error(`command ${name} requires a non-empty description`)
  }
  if (!Array.isArray(skillNames) || skillNames.some(skill => typeof skill !== 'string')) {
    throw new Error('skillNames must be an array of strings')
  }

  const knownSkills = [...skillNames].sort((a, b) => b.length - a.length)
  let targetSkill = rawBody.match(/Trigger the `([a-z0-9-]+)` skill/)?.[1]
  if (targetSkill === undefined) {
    targetSkill = rawBody.match(/Skill tool with `skill: "academic-research-skills:([a-z0-9-]+)"`/)?.[1]
  }
  if (targetSkill !== undefined && !knownSkills.includes(targetSkill)) {
    throw new Error(`command ${name} targets unknown skill: ${targetSkill}`)
  }

  let body = rawBody
    .replace(/^First invoke the Skill tool with `skill: "[^"]+"`.*(?:\r?\n|$)/m, '')
    .replaceAll('${CLAUDE_PLUGIN_ROOT}', '${DSH_ARS_ROOT}')
    .replaceAll('Skill tool', '`skill` tool')

  const hadUserArguments = body.includes('$ARGUMENTS')
  body = body.replaceAll('$ARGUMENTS', '<user-arguments>')
  for (const prefix of ['scripts', 'shared', 'agents', 'docs']) {
    const pattern = new RegExp(`(?<![\\w/-])${prefix}\\/`, 'g')
    body = body.replace(pattern, `\${DSH_ARS_ROOT}/${prefix}/`)
  }
  body = body.replace(/(python3\s+)(\$\{DSH_ARS_ROOT\}\/scripts\/[A-Za-z0-9_.-]+)/g, '$1"$2"')

  for (const skill of knownSkills) {
    const escaped = escapeRegExp(skill)
    body = body
      .replaceAll(`academic-research-skills:${skill}`, skill)
      .replaceAll(`\${DSH_ARS_ROOT}/${skill}/`, `\${DSH_ARS_ROOT}/skills/${skill}/`)
      .replace(new RegExp(`\\\`${escaped}\\\``, 'g'), `\`${skill}\``)
  }

  const argumentNote = hadUserArguments
    ? '`<user-arguments>` is a placeholder: substitute the citation keys/options from the user\'s `/ars-*` message before running the command; never pass the literal placeholder.\n\n'
    : ''
  if (targetSkill !== undefined) {
    body = `The user invoked \`/${name}\`. First call the \`skill\` tool with name \`${targetSkill}\` to load that skill (unless it is already loaded in this session), then execute the mode it specifies:\n\n${argumentNote}${body.trim()}`
  } else {
    body = `${argumentNote}${body.trim()}`
  }

  const footer = [
    'Note: this command was adapted from the ARS Claude Code plugin',
    '(Imbad0202/academic-research-skills, CC-BY-NC-4.0). The ARS core',
    '(scripts/, shared/, agents/, MODE_REGISTRY.md) is vendored in this package;',
    'resolve those paths against DSH_ARS_ROOT, not the paper project directory.',
  ].join(' ')

  const markdown = `---\n${stringifyYaml({
    name,
    description,
    'disable-model-invocation': true,
    'user-invocable': true,
  }).trimEnd()}\n---\n\n${body}\n\n${footer}\n`

  return { name, description, markdown, ...(targetSkill === undefined ? {} : { targetSkill }) }
}
