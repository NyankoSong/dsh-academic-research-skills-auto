import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFrontmatter } from '../tooling/lib/frontmatter.mjs'
import { convertCommand } from '../tooling/lib/commands.mjs'

const skillNames = ['academic-paper', 'academic-paper-reviewer', 'academic-pipeline', 'deep-research', 'sr-screener']

function commandRaw(overrides = {}) {
  const data = {
    'disable-model-invocation': true,
    name: 'ars-plan',
    description: 'ARS plan command',
    model: 'sonnet',
    ...overrides,
  }
  const frontmatter = Object.entries(data)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join('\n')
  return `---\n${frontmatter}\n---\n\nFirst invoke the Skill tool with \`skill: "academic-research-skills:academic-paper"\`. Pass the mode below.\n\nTrigger the \`academic-paper\` skill in \`plan\` mode.\n\nMode reference: \`\${CLAUDE_PLUGIN_ROOT}/MODE_REGISTRY.md\`.\nSkill entry: \`\${CLAUDE_PLUGIN_ROOT}/academic-paper/SKILL.md\`.\n`
}

test('parseFrontmatter parses quoted and multiline YAML values', () => {
  const parsed = parseFrontmatter('---\nname: ars-plan\ndescription: >-\n  line one\n  line two\n---\n\n# Body\n')
  assert.equal(parsed.data.name, 'ars-plan')
  assert.equal(parsed.data.description, 'line one line two')
  assert.equal(parsed.body, '# Body\n')
})

test('parseFrontmatter rejects missing or non-mapping frontmatter', () => {
  assert.throws(() => parseFrontmatter('# no frontmatter'), /frontmatter/)
  assert.throws(() => parseFrontmatter('---\n- one\n- two\n---\nbody'), /mapping/)
})

test('convertCommand emits DSH invocation frontmatter and removes model alias', () => {
  const result = convertCommand(commandRaw(), { skillNames })
  const parsed = parseFrontmatter(result.markdown)
  assert.equal(result.name, 'ars-plan')
  assert.equal(result.description, 'ARS plan command')
  assert.equal(result.targetSkill, 'academic-paper')
  assert.equal(parsed.data['disable-model-invocation'], true)
  assert.equal(parsed.data['user-invocable'], true)
  assert.equal(parsed.data.model, undefined)
  assert.match(result.markdown, /call the `skill` tool with name `academic-paper`/)
})

test('convertCommand rewrites Claude runtime tokens and package paths', () => {
  const result = convertCommand(commandRaw(), { skillNames })
  assert.doesNotMatch(result.markdown, /\$\{CLAUDE_PLUGIN_ROOT\}/)
  assert.doesNotMatch(result.markdown, /academic-research-skills:/)
  assert.doesNotMatch(result.markdown, /Skill tool/)
  assert.match(result.markdown, /\$\{DSH_ARS_ROOT\}\/MODE_REGISTRY\.md/)
  assert.match(result.markdown, /\$\{DSH_ARS_ROOT\}\/skills\/academic-paper\/SKILL\.md/)
})

test('convertCommand rewrites user arguments and bare core paths while keeping fail-stop guidance', () => {
  const raw = commandRaw({ name: 'ars-cache-invalidate', description: 'Invalidate cache' })
    .replace(
      'Mode reference: `${CLAUDE_PLUGIN_ROOT}/MODE_REGISTRY.md`.',
      'Resolve plugin resources from `${CLAUDE_PLUGIN_ROOT}`, not from the paper project\'s working directory. If the skill or a required file cannot be loaded, report the loading failure and stop; do not substitute this command summary for the mode instructions.\n\nImplementation:\n```bash\npython3 scripts/ars_cache_invalidate.py $ARGUMENTS\n```\n\nMode reference: `docs/design/cache-spec.md`.',
    )
  const result = convertCommand(raw, { skillNames })
  assert.doesNotMatch(result.markdown, /\$ARGUMENTS/)
  assert.match(result.markdown, /<user-arguments>/)
  assert.match(result.markdown, /never pass the literal placeholder/)
  assert.match(result.markdown, /python3 "\$\{DSH_ARS_ROOT\}\/scripts\/ars_cache_invalidate\.py"/)
  assert.match(result.markdown, /`\$\{DSH_ARS_ROOT\}\/docs\/design\/cache-spec\.md`/)
  assert.match(result.markdown, /report the loading failure and stop/)
})

test('convertCommand rejects invalid names and missing descriptions', () => {
  assert.throws(() => convertCommand(commandRaw({ name: 'bad name' }), { skillNames }), /name/)
  assert.throws(() => convertCommand(commandRaw({ description: '' }), { skillNames }), /description/)
  assert.throws(() => convertCommand(commandRaw({ name: 'not-an-ars-command' }), { skillNames }), /ars-/)
})

test('convertCommand does not rewrite unknown skill-looking paths', () => {
  const raw = commandRaw({ name: 'ars-3w', description: 'Three-way scan' })
    .replace('academic-research-skills:academic-paper', 'academic-research-skills:deep-research')
    .replace('`academic-paper` skill in `plan` mode', '`deep-research` skill in `three-way-scan` mode')
    .replace('${CLAUDE_PLUGIN_ROOT}/academic-paper/SKILL.md', '${CLAUDE_PLUGIN_ROOT}/unknown-skill/SKILL.md')
  const result = convertCommand(raw, { skillNames })
  assert.equal(result.targetSkill, 'deep-research')
  assert.match(result.markdown, /\$\{DSH_ARS_ROOT\}\/unknown-skill\/SKILL\.md/)
})
