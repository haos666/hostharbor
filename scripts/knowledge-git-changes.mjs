// Optional agent-side helper, never invoked by the desktop app. Run in an
// authorized working tree. Outputs only reviewable batches, never sends them.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'
const [repository, baseCommit] = process.argv.slice(2)
const git = (...args) =>
  execFileSync('git', ['--no-optional-locks', ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  })
const decode = (buf) => new TextDecoder('utf-8', { fatal: true }).decode(buf)
const list = (...args) =>
  decode(git(...args))
    .split('\0')
    .slice(0, -1)
function collect() {
  if (repository === undefined || /[?#]|:\/\/[^/]*@/.test(repository) || repository.length > 300)
    throw Error('invalid repository hint')
  if (decode(git('rev-parse', '--show-prefix')).trim()) throw Error('run from repository root')
  const headCommit = decode(git('rev-parse', '--verify', 'HEAD')).trim()
  const branch = decode(git('symbolic-ref', '--short', 'HEAD')).trim()
  let incremental = false
  if (baseCommit) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(baseCommit)) throw Error('invalid commit')
    try {
      git('merge-base', '--is-ancestor', baseCommit, headCommit)
      incremental = true
    } catch {
      /* Missing or divergent history requires a full review. */
    }
  }
  const items = new Map()
  const diff = (...args) => {
    const data = list('diff', '--no-ext-diff', '--no-textconv', '--name-status', '-z', '-M', ...args, '--')
    for (let n = 0; n < data.length;) {
      const status = data[n++][0]
      if (!['A', 'M', 'D', 'R', 'T'].includes(status)) throw Error('unmerged changes')
      const oldPath = status === 'R' ? data[n++] : undefined,
        path = data[n++]
      items.set(path, {
        status,
        path,
        worktree: args.length === 1 || undefined,
        oldPath: oldPath ?? items.get(path)?.oldPath,
      })
    }
  }
  if (incremental) diff(baseCommit, headCommit)
  else for (const path of list('ls-files', '-z', '--cached')) items.set(path, { path, status: 'A' })
  // Preserve both endpoints of committed renames even if edited again.
  const committed = [...items.values()]
  diff(headCommit)
  for (const path of list('ls-files', '-z', '-o', '--exclude-standard'))
    items.set(path, { path, status: '?', worktree: true })
  for (const item of committed)
    if (item.oldPath && items.get(item.path)?.status !== 'R' && !items.has(item.oldPath))
      items.set(item.oldPath, { status: 'D', path: item.oldPath })
  if (items.size > 5000) throw Error('inventory too large')
  const root = realpathSync('.') + sep
  let bytes = 0
  for (const item of items.values()) {
    if (item.oldPath && item.status !== 'R') delete item.oldPath
    const { path } = item
    if (
      [path, item.oldPath].some(
        (p) =>
          p &&
          (/[\x00-\x1f\\:*]|(^|\/)(?:\.env(?:\.|$)|\.ssh\/|id_rsa|id_ed25519|credentials(?:\.|$))|\.(?:key|pem|p12|pfx)$/i.test(
            p,
          ) ||
            p.length > 420),
      )
    )
      throw Error('review locally')
    if (item.status === 'D') continue
    const file = resolve(path)
    const stat = lstatSync(file)
    if (
      stat.isFile() &&
      stat.size <= 1024 * 1024 &&
      bytes + stat.size <= 32 * 1024 * 1024 &&
      realpathSync(file) === file &&
      file.startsWith(root)
    ) {
      bytes += stat.size
      item.fingerprint = createHash('sha256').update(readFileSync(file)).digest('hex')
    }
  }
  if (
    headCommit !== decode(git('rev-parse', '--verify', 'HEAD')).trim() ||
    branch !== decode(git('symbolic-ref', '--short', 'HEAD')).trim()
  )
    throw Error('HEAD changed')
  const changes = [...items.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  if (Buffer.byteLength(JSON.stringify(changes)) > 1048576) throw Error('oversized')
  const batches = []
  for (let offset = 0; offset < Math.max(1, changes.length); offset += 200)
    batches.push({
      repository,
      branch,
      mode: incremental ? 'incremental' : 'full',
      headCommit,
      ...(incremental ? { baseCommit } : {}),
      changes: changes.slice(offset, offset + 200),
      offset,
      more: offset + 200 < changes.length,
    })
  return batches
}
try {
  process.stdout.write(JSON.stringify(collect()) + '\n')
} catch {
  console.error(
    'Cannot safely collect this inventory. Check the repository root, branch, conflicts, path sensitivity and limits. Review manually.',
  )
  process.exitCode = 1
}
