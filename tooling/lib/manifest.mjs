import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export function resolveInside(root, path) {
  const base = resolve(root)
  const target = resolve(base, path)
  const rel = relative(base, target)
  if (rel === '' || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    throw new Error(`path escapes package root: ${path}`)
  }
  return target
}

export async function sha256File(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex')
}

async function collectFiles(root, path, files) {
  const full = resolveInside(root, path)
  const stat = await lstat(full)
  if (stat.isSymbolicLink()) throw new Error(`symbolic link is not allowed: ${path}`)
  if (stat.isDirectory()) {
    const entries = await readdir(full, { withFileTypes: true })
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue
      await collectFiles(root, `${path}/${entry.name}`, files)
    }
    return
  }
  if (!stat.isFile()) throw new Error(`unsupported file type: ${path}`)
  files.push(path)
}

export async function listManagedFiles(root, managedPaths) {
  const files = []
  for (const path of [...new Set(managedPaths)].sort()) {
    await collectFiles(root, path, files)
  }
  return files.sort()
}

export async function writeManifest(root, managedPaths) {
  const files = await listManagedFiles(root, managedPaths)
  const hashes = {}
  for (const path of files.sort()) {
    hashes[path] = await sha256File(resolveInside(root, path))
  }
  const manifest = { algorithm: 'sha256', files: hashes }
  await writeFile(resolveInside(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return { fileCount: files.length }
}

export async function verifyManifest(root, { managedPaths } = {}) {
  const manifestPath = resolveInside(root, 'manifest.json')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (manifest.algorithm !== 'sha256' || manifest.files === null || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) {
    throw new Error('invalid manifest.json')
  }
  const paths = Object.keys(manifest.files).sort()
  for (const path of paths) {
    const full = resolveInside(root, path)
    const stat = await lstat(full)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`manifest entry is not a regular file: ${path}`)
    const actual = await sha256File(full)
    if (actual !== manifest.files[path]) {
      throw new Error(`hash mismatch for ${path}`)
    }
  }
  if (managedPaths !== undefined) {
    const actual = await listManagedFiles(root, managedPaths)
    const listed = new Set(paths)
    const actualSet = new Set(actual)
    const extra = actual.filter(path => !listed.has(path))
    const missing = paths.filter(path => !actualSet.has(path))
    if (extra.length > 0 || missing.length > 0) {
      throw new Error(`manifest file set mismatch; unlisted: ${extra.join(', ')}; missing: ${missing.join(', ')}`)
    }
  }
  return { fileCount: paths.length }
}
