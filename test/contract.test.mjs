import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REQUIRED_COMMANDS,
  REQUIRED_SKILLS,
  assertUpstreamContract,
} from '../tooling/lib/contract.mjs'

test('required inventory matches the approved five skills and sixteen commands', () => {
  assert.deepEqual(REQUIRED_SKILLS, [
    'academic-paper',
    'academic-paper-reviewer',
    'academic-pipeline',
    'deep-research',
    'sr-screener',
  ])
  assert.deepEqual(REQUIRED_COMMANDS, [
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
})

test('assertUpstreamContract accepts the stable inventory and additive entries', () => {
  const manifest = {
    name: 'academic-research-skills',
    version: '3.24.5',
    skills: REQUIRED_SKILLS.map(name => `./${name}`),
  }
  assert.doesNotThrow(() => assertUpstreamContract(manifest, [
    ...REQUIRED_COMMANDS,
    'ars-future',
  ]))
  assert.doesNotThrow(() => assertUpstreamContract({
    ...manifest,
    skills: [...manifest.skills, './future-skill'],
  }, REQUIRED_COMMANDS))
})

test('assertUpstreamContract fails closed when a required skill is missing', () => {
  const manifest = {
    name: 'academic-research-skills',
    version: '3.24.5',
    skills: REQUIRED_SKILLS.filter(name => name !== 'sr-screener').map(name => `./${name}`),
  }
  assert.throws(() => assertUpstreamContract(manifest, REQUIRED_COMMANDS), /sr-screener/)
})

test('assertUpstreamContract fails closed when a required command is missing', () => {
  const manifest = {
    name: 'academic-research-skills',
    version: '3.24.5',
    skills: REQUIRED_SKILLS.map(name => `./${name}`),
  }
  assert.throws(
    () => assertUpstreamContract(manifest, REQUIRED_COMMANDS.filter(name => name !== 'ars-3w')),
    /ars-3w/,
  )
})
