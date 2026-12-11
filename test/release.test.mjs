import test from 'node:test'
import assert from 'node:assert/strict'
import { assertCatalogInventory, assertSourceLock } from '../tooling/lib/release.mjs'
import { REQUIRED_COMMANDS, REQUIRED_SKILLS } from '../tooling/lib/contract.mjs'

test('release gates accept a future release and additive inventory', () => {
  assert.doesNotThrow(() => assertSourceLock({
    ref: 'v9.8.7',
    revision: 'a'.repeat(40),
    version: '9.8.7',
  }))
  assert.doesNotThrow(() => assertCatalogInventory({
    skills: [
      ...REQUIRED_SKILLS.map(name => ({ name, kind: 'skill' })),
      ...REQUIRED_COMMANDS.map(name => ({ name, kind: 'command' })),
      { name: 'future-skill', kind: 'skill' },
      { name: 'ars-future', kind: 'command' },
    ],
  }))
})

test('release gates reject inconsistent lock data and missing required entries', () => {
  assert.throws(() => assertSourceLock({ ref: 'v9.8.7', revision: 'abc', version: '9.8.7' }), /revision/)
  assert.throws(() => assertSourceLock({ ref: 'v9.8.7', revision: 'a'.repeat(40), version: '9.8.6' }), /version/)
  assert.throws(() => assertCatalogInventory({
    skills: REQUIRED_SKILLS.filter(name => name !== 'sr-screener').map(name => ({ name, kind: 'skill' })),
  }), /sr-screener/)
})
