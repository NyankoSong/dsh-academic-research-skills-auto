import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { REQUIRED_COMMANDS, REQUIRED_SKILLS } from '../tooling/lib/contract.mjs'

export async function createUpstreamFixture() {
  const root = await mkdtemp(join(tmpdir(), 'ars-upstream-fixture-'))
  const manifest = {
    name: 'academic-research-skills',
    version: '3.24.5',
    description: 'Fixture Academic Research Skills release',
    license: 'CC-BY-NC-4.0',
    skills: REQUIRED_SKILLS.map(name => `./${name}`),
  }
  const commandNames = [...REQUIRED_COMMANDS]

  await mkdir(join(root, '.claude-plugin'), { recursive: true })
  await writeFile(join(root, '.claude-plugin/plugin.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  for (const name of REQUIRED_SKILLS) {
    const dir = join(root, name)
    await mkdir(join(dir, 'references'), { recursive: true })
    await writeFile(
      join(dir, 'SKILL.md'),
      `---\nname: ${name}\ndescription: "Fixture ${name} skill"\n---\n\n# ${name}\n`,
    )
    await writeFile(join(dir, 'references/example.md'), `# ${name} reference\n`)
  }

  await mkdir(join(root, 'commands'), { recursive: true })
  for (const name of commandNames) {
    await writeFile(
      join(root, 'commands', `${name}.md`),
      [
        '---',
        'disable-model-invocation: true',
        `name: ${name}`,
        `description: "Fixture ${name} command"`,
        'model: sonnet',
        '---',
        '',
        'First invoke the Skill tool with `skill: "academic-research-skills:academic-paper"`.',
        `Trigger the \`academic-paper\` skill in \`plan\` mode.`,
        'Mode reference: `${CLAUDE_PLUGIN_ROOT}/MODE_REGISTRY.md`.',
        'Skill entry: `${CLAUDE_PLUGIN_ROOT}/academic-paper/SKILL.md`.',
        '',
      ].join('\n'),
    )
  }

  for (const dir of ['scripts', 'shared', 'agents', 'docs', '.claude', 'examples', 'scripts/fixtures/claim_audit_calibration', 'scripts/fixtures/transport_bodies', 'scripts/fixtures/review_target_context']) {
    await mkdir(join(root, dir), { recursive: true })
  }
  await writeFile(join(root, '.claude/CLAUDE.md'), '# Fixture routing\n')
  await writeFile(join(root, 'scripts/check.py'), 'print("fixture")\n')
  await writeFile(join(root, 'scripts/fixtures/claim_audit_calibration/gold_set.json'), '{}\n')
  await writeFile(join(root, 'scripts/fixtures/transport_bodies/README.md'), '# Transport fixtures\n')
  await writeFile(join(root, 'scripts/fixtures/review_target_context/example.json'), '{}\n')
  await writeFile(join(root, 'shared/example.md'), '# Shared fixture\n')
  await writeFile(join(root, 'agents/example.md'), '# Agent fixture\n')
  await writeFile(join(root, 'docs/ARCHITECTURE.md'), '# Architecture fixture\n')
  await writeFile(join(root, 'examples/benchmark_report_template.json'), '{}\n')
  await writeFile(join(root, 'examples/passport_with_experiment_provenance.yaml'), '{}\n')
  await writeFile(join(root, 'MODE_REGISTRY.md'), '# Modes\n')
  await writeFile(join(root, 'THIRD_PARTY.md'), '# Third party\n')
  await writeFile(join(root, 'GOVERNANCE.md'), '# Governance\n')
  await writeFile(join(root, 'requirements-dev.txt'), 'PyYAML==6.0.2\n')
  await writeFile(join(root, 'LICENSE'), 'CC-BY-NC-4.0 fixture\n')
  await writeFile(join(root, 'NOTICE.md'), 'Fixture notice\n')
  await writeFile(join(root, 'CITATION.cff'), 'cff-version: 1.2.0\n')

  return {
    root,
    manifest,
    commandNames,
    async cleanup() {
      await rm(root, { recursive: true, force: true })
    },
  }
}
