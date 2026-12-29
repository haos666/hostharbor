// Run with Electron, passing schema19 and candidate Core paths. Synthetic data only.
const { app, utilityProcess } = require('electron')
const { randomBytes, randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { mkdtempSync, copyFileSync, rmSync } = require('node:fs')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const dir = mkdtempSync(join(tmpdir(), 'hh-schema-smoke-'))
app.setPath('userData', dir)
const file = join(dir, 'hostharbor.sqlite')
const key = randomBytes(32)
const [old, next] = process.argv.slice(2).map((p) => resolve(p))
const inspect = (version) => {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, version)
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  } finally {
    db.close()
  }
}
async function run(entry, fn) {
  const child = utilityProcess.fork(entry, [dir, '0'], { stdio: 'pipe' })
  const exited = once(child, 'exit')
  try {
    const ready = await Promise.race([once(child, 'message'), exited])
    if (!fn) {
      assert.equal(typeof ready[0], 'number')
      assert.notEqual(ready[0], 0)
      return
    }
    assert.equal(ready[0].type, 'core-ready')
    let id = 0
    const call = async (method, payload) => {
      child.postMessage({ method, payload, id: ++id })
      let message
      do {
        ;[message] = await once(child, 'message')
      } while (message.id !== id)
      assert.ok(message.result.ok, message.result.error?.code)
      return message.result.value
    }
    await call('unlock', key)
    await fn((action, payload) => call('knowledge', { action, payload }), call)
  } finally {
    child.kill()
    await exited
  }
}
const timer = setTimeout(() => app.exit(2), 40000)
app
  .whenReady()
  .then(async () => {
    let moduleId, documentId, profileId
    const verify = async (k, call) => {
      const args = { moduleId, documentId }
      assert.equal((await k('getDocument', args)).markdown, '# Synthetic fixture\nverified')
      assert.equal((await k('versions', args)).length, 2)
      const profile = (await call('listProfiles')).find((p) => p.id === profileId)
      assert.deepEqual(profile.moduleIds, [moduleId])
      assert.deepEqual(profile.moduleWriteIds, [moduleId])
    }
    await run(old, async (k, call) => {
      moduleId = (
        await k('saveModule', {
          name: 'Synthetic fixture',
          repository: '',
          workspace: '',
          aliases: [],
          description: '',
          assetIds: [],
          archived: false,
        })
      ).id
      documentId = (
        await k('saveDocument', {
          moduleId,
          filename: 'sample.md',
          title: 'Topic',
          summary: 'fixture',
          keywords: [],
          markdown: 'original',
          reason: 'initial',
          requestKey: randomUUID(),
        })
      ).id
      await k('saveDocument', {
        moduleId,
        documentId,
        revision: 1,
        markdown: '# Synthetic fixture\nverified',
        reason: 'update',
        requestKey: randomUUID(),
      })
      profileId = (
        await call('createProfile', {
          name: 'Fixture',
          moduleIds: [moduleId],
          moduleWriteIds: [moduleId],
          serverIds: [],
          mode: 'policy',
          expiresAt: null,
        })
      ).profile.id
      await verify(k, call)
    })
    inspect(19)
    copyFileSync(file, file + '.snapshot')
    await run(next, async (k, call) => {
      await verify(k, call)
      await k('configureIndex', { model: 'word', relations: true })
      const result = await k('recall', { moduleId, query: 'verified', mode: 'hybrid' })
      assert.equal(result.hits[0].documentId, documentId)
      assert.equal(result.modeUsed, 'hybrid')
    })
    inspect(20)
    await run(old, null)
    inspect(20)
    copyFileSync(file + '.snapshot', file)
    await run(old, verify)
    inspect(19)
    console.log(
      'PASS: schema19 -> schema20, packaged worker and local embeddings, old binary refuses schema20, restored original IDs, grants and history',
    )
  })
  .then(
    () => 0,
    (e) => {
      console.error(e)
      return 1
    },
  )
  .then((code) => {
    clearTimeout(timer)
    key.fill(0)
    rmSync(dir, { recursive: true, force: true })
    app.exit(code)
  })
