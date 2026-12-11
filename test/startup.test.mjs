import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRegistrar } from '../lib/startup.js'

async function packageFixture(t, entries) {
  const root = await mkdtemp(join(tmpdir(), 'ars-registrar-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'skills/deep-research'), { recursive: true })
  await mkdir(join(root, 'commands/ars-plan'), { recursive: true })
  await writeFile(join(root, 'skills/deep-research/SKILL.md'), '# Deep research body\n')
  await writeFile(join(root, 'commands/ars-plan/SKILL.md'), '# Plan command body\n')
  await writeFile(join(root, 'catalog.json'), `${JSON.stringify({ skills: entries }, null, 2)}\n`)
  return root
}

function fakeContext() {
  const registrations = []
  const disposed = []
  const cleanups = []
  const ctx = {
    skills: {
      register(skill) {
        registrations.push(skill)
        return () => disposed.push(skill.name)
      },
    },
    effect(factory, label) {
      assert.equal(label, 'ars-auto-skills')
      cleanups.push(factory())
    },
  }
  return { ctx, registrations, disposed, cleanups }
}

const entries = [
  {
    name: 'deep-research',
    description: 'Deep research',
    file: 'skills/deep-research/SKILL.md',
    kind: 'skill',
    skillDir: 'skills/deep-research',
  },
  {
    name: 'ars-plan',
    description: 'Plan command',
    file: 'commands/ars-plan/SKILL.md',
    kind: 'command',
  },
]

test('registrar applies model and user invocation policies and resource roots', async t => {
  const root = await packageFixture(t, entries)
  const { ctx, registrations } = fakeContext()
  createRegistrar({ packageRoot: root })(ctx)

  assert.equal(registrations.length, 2)
  const skill = registrations.find(entry => entry.name === 'deep-research')
  const command = registrations.find(entry => entry.name === 'ars-plan')
  assert.deepEqual(skill.invocation, { modelInvocable: true, userInvocable: true })
  assert.deepEqual(command.invocation, { modelInvocable: false, userInvocable: true })
  assert.deepEqual(skill.resourceBase, { kind: 'directory', path: root })
  assert.equal(skill.source, 'runtime')
  assert.match(skill.content, /DSH_ARS_ROOT=/)
  assert.match(skill.content, /Quote/)
  assert.match(skill.content, /Sibling skill references/)
  assert.match(skill.content, /skills\/deep-research/)
  assert.match(skill.content, /# Deep research body/)
  assert.match(command.content, /# Plan command body/)
})

test('registrar rejects duplicate names before registering anything', async t => {
  const root = await packageFixture(t, [entries[0], { ...entries[0], file: 'commands/ars-plan/SKILL.md' }])
  const { ctx, registrations } = fakeContext()
  assert.throws(() => createRegistrar({ packageRoot: root })(ctx), /duplicate/)
  assert.equal(registrations.length, 0)
})

test('registrar disposes every registration', async t => {
  const root = await packageFixture(t, entries)
  const { ctx, disposed, cleanups } = fakeContext()
  createRegistrar({ packageRoot: root })(ctx)
  assert.equal(cleanups.length, 1)
  cleanups[0]()
  assert.deepEqual(disposed.sort(), ['ars-plan', 'deep-research'])
})

test('registrar fails closed for missing files and escaping paths', async t => {
  const root = await packageFixture(t, [{ ...entries[0], file: '../outside.md' }])
  const { ctx } = fakeContext()
  assert.throws(() => createRegistrar({ packageRoot: root })(ctx), /escapes/)
  await rm(join(root, 'catalog.json'))
  assert.throws(() => createRegistrar({ packageRoot: root })(ctx), /catalog/)
})

test('registrar restores DSH_ARS_ROOT on disposal', async t => {
  const root = await packageFixture(t, entries)
  const previous = process.env.DSH_ARS_ROOT
  delete process.env.DSH_ARS_ROOT
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_ARS_ROOT
    else process.env.DSH_ARS_ROOT = previous
  })
  const first = fakeContext()
  createRegistrar({ packageRoot: root })(first.ctx)
  assert.equal(process.env.DSH_ARS_ROOT, root)
  first.cleanups[0]()
  assert.equal(process.env.DSH_ARS_ROOT, undefined)

  process.env.DSH_ARS_ROOT = '/already/set'
  const second = fakeContext()
  createRegistrar({ packageRoot: root })(second.ctx)
  second.cleanups[0]()
  assert.equal(process.env.DSH_ARS_ROOT, '/already/set')
})

test('registrar sets DSH_ARS_ROOT only when absent', async t => {
  const root = await packageFixture(t, entries)
  const previous = process.env.DSH_ARS_ROOT
  delete process.env.DSH_ARS_ROOT
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_ARS_ROOT
    else process.env.DSH_ARS_ROOT = previous
  })
  const { ctx } = fakeContext()
  createRegistrar({ packageRoot: root })(ctx)
  assert.equal(process.env.DSH_ARS_ROOT, root)
  process.env.DSH_ARS_ROOT = '/already/set'
  createRegistrar({ packageRoot: root })(ctx)
  assert.equal(process.env.DSH_ARS_ROOT, '/already/set')
})
