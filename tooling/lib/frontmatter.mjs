import { parse as parseYaml } from 'yaml'

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

export function parseFrontmatter(text) {
  if (typeof text !== 'string') throw new Error('frontmatter input must be text')
  const match = FRONTMATTER.exec(text)
  if (!match) throw new Error('missing YAML frontmatter')
  let data
  try {
    data = parseYaml(match[1])
  } catch (error) {
    throw new Error(`invalid YAML frontmatter: ${error.message}`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('frontmatter must be a mapping')
  }
  return {
    data,
    body: text.slice(match[0].length).replace(/^\r?\n/, ''),
  }
}
