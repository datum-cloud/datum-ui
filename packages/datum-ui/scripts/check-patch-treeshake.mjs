import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { build } from 'tsdown'

/**
 * Tree-shake gate for Patch: importing one pose must bundle one pose.
 *
 * Bundles tiny entries from the built `dist` folders (run the datum-ui and
 * assistant-core builds first) and fails when art for any other pose or
 * loader is left in:
 *   1. datum-ui alone (`react`, `motion`, assistant-core external): the
 *      bundle may only import `patchHelpful` from assistant-core.
 *   2. datum-ui with assistant-core bundled in: helpful's path data is there,
 *      no other pose's or loader's is.
 *   3. assistant-core alone: importing `patchHelpful` keeps no other art.
 */

const TARGET = 'patchHelpful'
const PKG_ROOT = path.resolve(import.meta.dirname, '..')
const PATCH_DIST = path.join(PKG_ROOT, 'dist', 'patch', 'index.mjs')
const CORE_DIST = path.resolve(PKG_ROOT, '..', 'assistant-core', 'dist', 'index.js')
const CORE = '@datum-cloud/datum-ui-assistant-core'
const ALWAYS_EXTERNAL = ['react', 'react/jsx-runtime', 'react-dom', /^motion(\/|$)/]

for (const file of [PATCH_DIST, CORE_DIST]) {
  if (!fs.existsSync(file)) {
    console.error(`check-patch-treeshake: ${path.relative(process.cwd(), file)} is missing; build first.`)
    process.exit(1)
  }
}

const core = await import(pathToFileURL(CORE_DIST).href)
const artNames = [...core.PATCH_POSE_EXPORTS, ...core.PATCH_LOADER_EXPORTS]

function pathData(nodes) {
  return nodes.flatMap(node => [
    ...(node.type === 'path' ? [node.props.d] : []),
    ...pathData(node.children ?? []),
  ])
}

const targetPaths = new Set(pathData(core[TARGET].nodes))
/** Per other art, its first path `d` that the target doesn't also use. */
const markers = artNames
  .filter(name => name !== TARGET)
  .map((name) => {
    const d = pathData(core[name].nodes).find(p => !targetPaths.has(p))
    if (d === undefined)
      throw new Error(`check-patch-treeshake: ${name} has no path that ${TARGET} lacks`)
    return { name, d }
  })

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'patch-treeshake-'))

async function bundle(label, source, { external, alias }) {
  const dir = path.join(work, label)
  fs.mkdirSync(dir)
  const entry = path.join(dir, 'entry.mjs')
  fs.writeFileSync(entry, source)
  await build({
    config: false,
    cwd: dir,
    entry: [entry],
    outDir: path.join(dir, 'out'),
    format: 'esm',
    platform: 'neutral',
    dts: false,
    treeshake: true,
    alias,
    deps: { neverBundle: external },
    logLevel: 'error',
  })
  const out = fs.readdirSync(path.join(dir, 'out')).filter(f => /\.m?js$/.test(f))
  return out.map(f => fs.readFileSync(path.join(dir, 'out', f), 'utf8')).join('\n')
}

const failures = []

function expectArt(label, code) {
  if (!code.includes([...targetPaths][0]))
    failures.push(`${label}: ${TARGET}'s path data is missing`)
  const leaked = markers.filter(({ d }) => code.includes(d)).map(({ name }) => name)
  if (leaked.length > 0)
    failures.push(`${label}: leaked ${leaked.join(', ')}`)
}

try {
  const uiOnly = await bundle(
    'ui',
    `import { PatchHelpful } from ${JSON.stringify(PATCH_DIST)}\nconsole.log(PatchHelpful)\n`,
    { external: [...ALWAYS_EXTERNAL, CORE] },
  )
  const coreImports = [...uiOnly.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@datum-cloud\/datum-ui-assistant-core["']/g)]
    .flatMap(m => m[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0]).filter(Boolean))
  const extra = coreImports.filter(name => name !== TARGET)
  if (!coreImports.includes(TARGET))
    failures.push(`datum-ui: does not import ${TARGET}`)
  if (extra.length > 0)
    failures.push(`datum-ui: imports ${extra.join(', ')} from ${CORE}`)
  if (/from\s*["']motion/.test(uiOnly))
    failures.push('datum-ui: a pose pulls in motion (loader code leaked)')

  expectArt('datum-ui + assistant-core', await bundle(
    'ui-core',
    `import { PatchHelpful } from ${JSON.stringify(PATCH_DIST)}\nconsole.log(PatchHelpful)\n`,
    { external: ALWAYS_EXTERNAL, alias: { [CORE]: CORE_DIST } },
  ))

  expectArt('assistant-core', await bundle(
    'core',
    `import { ${TARGET} } from ${JSON.stringify(CORE_DIST)}\nconsole.log(${TARGET})\n`,
    { external: ALWAYS_EXTERNAL },
  ))
}
finally {
  fs.rmSync(work, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error('check-patch-treeshake: importing PatchHelpful bundles more than one pose')
  for (const failure of failures)
    console.error(`  - ${failure}`)
  process.exit(1)
}
console.log(`check-patch-treeshake: PatchHelpful bundles only ${TARGET} (checked ${markers.length} other poses and loaders)`)
