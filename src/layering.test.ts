/**
 * The folders under `src` are layers. A folder may import from the folders
 * listed for it here and from nowhere else in `src`, so the logic never
 * depends on the interface. `docs/CONTRIBUTING.md` says the same in words.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ALLOWED: Record<string, string[]> = {
  lib: [],
  network: ['lib'],
  media: ['lib'],
  library: ['lib', 'network'],
  studio: ['lib', 'network', 'library'],
  live: ['lib', 'network', 'media', 'library', 'studio'],
  create: ['lib', 'network', 'media', 'library', 'live'],
  check: ['lib', 'network'],
}

/** The files that join a layer to the browser and the app's own state may reach up to `app`. */
const WIRING = new Set(['create/browser.ts'])

const SRC = fileURLToPath(new URL('.', import.meta.url))

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

function importedFolders(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const folders: string[] = []
  for (const match of text.matchAll(/(?:from|import\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = relative(SRC, resolve(file, '..', match[1]))
    if (!target.startsWith('..')) folders.push(target.split(sep)[0])
  }
  return folders
}

describe('layers', () => {
  for (const [layer, allowed] of Object.entries(ALLOWED)) {
    it(`${layer} imports only from ${allowed.length ? allowed.join(', ') : 'itself'}`, () => {
      const strays: string[] = []
      for (const file of sourceFiles(join(SRC, layer))) {
        const name = relative(SRC, file).split(sep).join('/')
        for (const folder of importedFolders(file)) {
          if (folder === layer || allowed.includes(folder)) continue
          if (folder === 'app' && WIRING.has(name)) continue
          strays.push(`${name} imports from ${folder}`)
        }
      }
      expect(strays).toEqual([])
    })
  }
})
