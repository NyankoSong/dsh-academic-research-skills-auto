import test from 'node:test'
import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyResourceReferences } from '../tooling/lib/resources.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

test('shipped skill resource references resolve in the DSH layout', async () => {
  const result = await verifyResourceReferences(ROOT)
  assert.deepEqual(result.missing, [])
  assert.ok(result.checked > 100)
})
