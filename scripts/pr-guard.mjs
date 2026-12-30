#!/usr/bin/env node
/**
 * Checks a pull request's diff for the mechanical signs of a supply-chain attack.
 * It reads only the git diff between two commits and the files at both ends as
 * git blobs. It runs nothing from the pull request and needs no secrets.
 *
 *   node scripts/pr-guard.mjs --base <ref> [--head HEAD] [--author-association MEMBER]
 *
 * It FAILS on:
 *   - bidirectional or zero-width Unicode characters added to a file (they make
 *     code read differently from how it runs);
 *   - a lockfile line that takes a package from anywhere but registry.npmjs.org
 *     (a tarball link, a git repository, a local path);
 *   - from an author outside the team: a script that runs on install added or
 *     changed in a package.json, a changed list of packages allowed to build on
 *     install, and an added or changed .npmrc or pnpmfile.
 * It WARNS, for the maintainer to read, on changes to sensitive paths (CI, agent
 * instructions, dependencies, scripts) and on added lines that look like hidden
 * behaviour (eval, child_process, long encoded strings). For an author on the
 * team the outside-author failures are warnings too.
 *
 * A warning is not a verdict: it says where to look. This does not replace
 * reading the diff. CI runs the copy on the base branch (see
 * .github/workflows/pr-guard.yml), so a pull request cannot weaken the check
 * that reviews it.
 */
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const TEAM_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR'])

/** Scripts pnpm runs on install. */
export const INSTALL_SCRIPTS = [
  'preinstall',
  'install',
  'postinstall',
  'preprepare',
  'prepare',
  'postprepare',
  'pnpm:devPreinstall',
]

// Bidirectional controls (U+202A to U+202E, U+2066 to U+2069, U+061C, U+200E, U+200F)
// and zero-width characters (U+200B, U+2060, and U+FEFF anywhere but the start of a file).
// U+200C and U+200D are left alone: emoji and some scripts need them.
const HIDDEN = /[\u202A-\u202E\u2066-\u2069\u061C\u200E\u200F\u200B\u2060\uFEFF]/u

const LOCKFILE = /(^|\/)pnpm-lock\.yaml$/
const PACKAGE_JSON = /(^|\/)package\.json$/
const INSTALL_SETTINGS = /(^|\/)(\.npmrc|\.pnpmfile\.[^/]+|pnpm-workspace\.ya?ml)$/i

// Changes here can run code on install or in CI, steer coding agents, or sit next to money.
const SENSITIVE = [
  [/^\.github\//, 'CI and repository settings'],
  [/^\.husky\//, 'git hooks'],
  [/^AGENTS\.md$/, 'agent instructions'],
  [/(^|\/)package\.json$/, 'dependencies or scripts'],
  [/(^|\/)pnpm-lock\.yaml$/, 'a lockfile'],
  [/^scripts\//, 'scripts'],
  [/^vite\.config\.ts$|^playwright\.config\.ts$/, 'build and test tooling'],
  [/^src\/app\/contentSecurityPolicy\.ts$/, 'the content security policy'],
]

const SUSPICIOUS = [
  [/\beval\s*\(|\bnew\s+Function\s*\(/, 'eval or new Function'],
  [/child_process/, 'child_process'],
  [/[A-Za-z0-9+/=]{200,}/, 'a long encoded string'],
]

/** Where a pnpm lockfile line says a package comes from, when that is not the npm registry. */
export function lockfileSource(line) {
  const tarball = /\btarball:\s*['"]?([^\s,'"}]+)/.exec(line)
  if (tarball) {
    const url = tarball[1]
    if (!/^https:\/\/registry\.npmjs\.org\//.test(url)) return `a tarball from ${url}`
  }
  if (/\b(repo|commit):\s/.test(line) && /\bresolution:/.test(line)) return 'a git repository'
  if (/\btype:\s*git\b/.test(line)) return 'a git repository'
  if (/\bdirectory:\s/.test(line) && /\bresolution:/.test(line)) return 'a local directory'
  const version = /^\s+(?:version|specifier):\s*['"]?([^\s'"]+)/.exec(line)
  if (version && /^(git\+|git:|github:|gitlab:|bitbucket:|https?:|file:|link:)/.test(version[1])) {
    return `"${version[1]}"`
  }
  const key = /^\s+['"]?(?:@[^@\s/]+\/)?[^@\s/]+@((?:git\+|git:|github:|https?:|file:)[^\s'":]*)/.exec(line)
  if (key) return `"${key[1]}"`
  return null
}

/** What changed between two package.json texts that affects what runs on install. */
export function installChanges(before, after) {
  const changes = []
  const a = parse(before)
  const b = parse(after)
  if (b === undefined) return ['it can no longer be read as JSON']
  for (const name of INSTALL_SCRIPTS) {
    const was = a?.scripts?.[name]
    const is = b?.scripts?.[name]
    if (is !== undefined && is !== was) changes.push(`the "${name}" script, which runs on install`)
  }
  for (const field of ['onlyBuiltDependencies', 'neverBuiltDependencies', 'allowBuilds', 'patchedDependencies']) {
    if (JSON.stringify(a?.pnpm?.[field]) !== JSON.stringify(b?.pnpm?.[field])) {
      changes.push(`pnpm.${field}, which decides what may run or change on install`)
    }
  }
  if (a?.packageManager !== b?.packageManager) changes.push('the pinned pnpm version (packageManager)')
  return changes
}

function parse(text) {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The findings for a set of changed files.
 * Each file is { path, added: string[] (the lines the change adds), before, after }
 * where before and after are the whole file as text, or null when it does not exist.
 */
export function inspect(files, { team }) {
  const failures = []
  const warnings = []
  const outside = (message) => (team ? warnings : failures).push(message)

  for (const file of files) {
    const { path, added } = file

    added.forEach((line, index) => {
      // A byte order mark is allowed as the very first character of a new file.
      const text = index === 0 && file.before === null ? line.replace(/^\uFEFF/, '') : line
      const hit = HIDDEN.exec(text)
      if (hit) {
        const code = hit[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')
        failures.push(`${path}: an added line has the hidden character U+${code}`)
      }
    })

    if (LOCKFILE.test(path)) {
      for (const line of added) {
        const source = lockfileSource(line)
        if (source) failures.push(`${path}: a package comes from ${source}, not from registry.npmjs.org`)
      }
    }

    if (PACKAGE_JSON.test(path) && file.after !== null) {
      for (const change of installChanges(file.before, file.after)) outside(`${path}: changes ${change}`)
    }

    if (INSTALL_SETTINGS.test(path) && file.after !== null) {
      outside(`${path}: adds or changes a file pnpm reads its install settings from`)
    }

    const sensitive = SENSITIVE.find(([pattern]) => pattern.test(path))
    if (sensitive) warnings.push(`${path}: changes ${sensitive[1]}`)

    if (!/\.(test|spec)\.[cm]?[jt]sx?$/.test(path) && path !== 'scripts/pr-guard.mjs') {
      for (const [pattern, name] of SUSPICIOUS) {
        if (added.some((line) => pattern.test(line))) warnings.push(`${path}: an added line has ${name}`)
      }
    }
  }

  return { failures: [...new Set(failures)], warnings: [...new Set(warnings)] }
}

function git(args) {
  // stderr is dropped: a file missing at one end is expected and handled.
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
}

function show(ref, path) {
  try {
    return git(['show', `${ref}:${path}`])
  } catch {
    return null
  }
}

/** The changed files between two commits, read from git. Three dots: only what the head adds since it left the base. */
function changedFiles(base, head) {
  const range = `${base}...${head}`
  const mergeBase = git(['merge-base', base, head]).trim()
  const names = git(['diff', '--name-only', '--no-renames', '-z', range]).split('\0').filter(Boolean)
  return names.map((path) => {
    const diff = git(['diff', '--no-renames', '--unified=0', '--text', range, '--', path])
    const added = diff
      .split('\n')
      .filter((line) => line.startsWith('+') && !line.startsWith('+++ '))
      .map((line) => line.slice(1))
    return { path, added, before: show(mergeBase, path), after: show(head, path) }
  })
}

function option(name, fallback) {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1]
}

function main() {
  const base = option('--base')
  if (!base) {
    console.error('usage: node scripts/pr-guard.mjs --base <ref> [--head HEAD] [--author-association MEMBER]')
    process.exit(2)
  }
  const head = option('--head', 'HEAD')
  const association = option('--author-association', 'NONE')
  const team = TEAM_ASSOCIATIONS.has(association)
  const { failures, warnings } = inspect(changedFiles(base, head), { team })
  const ci = Boolean(process.env.GITHUB_ACTIONS)

  for (const warning of warnings) console.log(ci ? `::warning::${warning}` : `warning: ${warning}`)
  for (const failure of failures) console.log(ci ? `::error::${failure}` : `FAIL: ${failure}`)
  console.log(
    `pr-guard: ${failures.length} failure(s), ${warnings.length} warning(s), author is ${team ? 'on the team' : 'outside the team'}.`,
  )
  process.exit(failures.length > 0 ? 1 : 0)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
