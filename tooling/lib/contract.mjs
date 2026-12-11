export const REQUIRED_SKILLS = Object.freeze([
  'academic-paper',
  'academic-paper-reviewer',
  'academic-pipeline',
  'deep-research',
  'sr-screener',
])

export const REQUIRED_COMMANDS = Object.freeze([
  'ars-3w',
  'ars-abstract',
  'ars-cache-invalidate',
  'ars-citation-check',
  'ars-disclosure',
  'ars-format-convert',
  'ars-full',
  'ars-lit-review',
  'ars-mark-read',
  'ars-outline',
  'ars-plan',
  'ars-rebuttal-audit',
  'ars-reviewer',
  'ars-revision',
  'ars-revision-coach',
  'ars-unmark-read',
])

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

function assertStringArray(value, label) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error(`${label} must be an array of strings`)
  }
}

export function assertUpstreamContract(manifest, commandNames) {
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('upstream plugin manifest must be an object')
  }
  if (manifest.name !== 'academic-research-skills') {
    throw new Error(`unexpected upstream plugin name: ${String(manifest.name)}`)
  }
  if (typeof manifest.version !== 'string' || !SEMVER.test(manifest.version)) {
    throw new Error(`invalid upstream plugin version: ${String(manifest.version)}`)
  }
  assertStringArray(manifest.skills, 'manifest.skills')
  assertStringArray(commandNames, 'commandNames')

  const skillNames = manifest.skills.map(entry => entry.replace(/^\.\//, ''))
  for (const name of skillNames) {
    if (!SKILL_NAME.test(name)) throw new Error(`invalid upstream skill name: ${name}`)
  }
  for (const name of commandNames) {
    if (!SKILL_NAME.test(name)) throw new Error(`invalid upstream command name: ${name}`)
  }
  if (new Set(skillNames).size !== skillNames.length) {
    throw new Error('duplicate upstream skill names')
  }
  if (new Set(commandNames).size !== commandNames.length) {
    throw new Error('duplicate upstream command names')
  }

  for (const required of REQUIRED_SKILLS) {
    if (!skillNames.includes(required)) {
      throw new Error(`upstream release is missing required skill: ${required}`)
    }
  }
  for (const required of REQUIRED_COMMANDS) {
    if (!commandNames.includes(required)) {
      throw new Error(`upstream release is missing required command: ${required}`)
    }
  }
}
