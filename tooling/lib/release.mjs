import assert from 'node:assert/strict'
import { REQUIRED_COMMANDS, REQUIRED_SKILLS } from './contract.mjs'

const RELEASE_TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const REVISION = /^[0-9a-f]{40}$/

export function assertSourceLock(lock) {
  assert.ok(lock && typeof lock === 'object', 'source lock must be an object')
  assert.equal(typeof lock.ref, 'string')
  assert.match(lock.ref, RELEASE_TAG, 'source lock ref must be a release tag')
  assert.equal(typeof lock.revision, 'string')
  assert.match(lock.revision, REVISION, 'source lock revision must be a full commit SHA')
  assert.equal(lock.version, lock.ref.replace(/^v/, ''), 'source lock version must match ref')
}

export function assertCatalogInventory(catalog) {
  assert.ok(catalog && Array.isArray(catalog.skills), 'catalog.skills must be an array')
  const names = catalog.skills.map(entry => entry?.name)
  assert.equal(new Set(names).size, names.length, 'duplicate catalog names')
  for (const entry of catalog.skills) {
    assert.ok(entry && typeof entry.name === 'string', 'invalid catalog entry')
    assert.ok(entry.kind === 'skill' || entry.kind === 'command', `invalid kind for ${entry.name}`)
  }
  for (const name of REQUIRED_SKILLS) {
    assert.ok(catalog.skills.some(entry => entry.name === name && entry.kind === 'skill'), `missing required skill ${name}`)
  }
  for (const name of REQUIRED_COMMANDS) {
    assert.ok(catalog.skills.some(entry => entry.name === name && entry.kind === 'command'), `missing required command ${name}`)
  }
  assert.ok(catalog.skills.filter(entry => entry.kind === 'skill').length >= REQUIRED_SKILLS.length)
  assert.ok(catalog.skills.filter(entry => entry.kind === 'command').length >= REQUIRED_COMMANDS.length)
}
