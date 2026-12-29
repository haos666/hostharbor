import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { expect, it } from 'vitest'
import { Store } from '../src/core/storage/database'
import { ServerService } from '../src/core/servers/service'
import { OperationService } from '../src/core/operations/service'
import { LocalMcpServer } from '../src/core/mcp/server'
import { requestScope } from '../src/core/mcp/network'

it('checks both socket endpoints and the exact host and origin', () => {
  const socket = { localAddress: '192.168.1.10', localPort: 43821, remoteAddress: '10.0.0.2' }
  const headers = { host: '192.168.1.10:43821', origin: 'http://192.168.1.10:43821' }
  expect(requestScope(true, socket, headers)).toBe('lan')
  expect(requestScope(false, socket, headers)).toBeNull()
  for (const remoteAddress of [undefined, '172.32.0.1', '203.0.113.1', '127.0.0.1']) {
    expect(requestScope(true, { ...socket, remoteAddress }, headers)).toBeNull()
  }
  expect(requestScope(true, socket, { host: '127.0.0.1:43821' })).toBeNull()
  expect(requestScope(true, socket, { ...headers, origin: 'https://example.invalid' })).toBeNull()
  expect(requestScope(true, { ...socket, localAddress: '127.0.0.1' }, { host: '127.0.0.1:43821' })).toBeNull()
})

function probe(url: string, token: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = request(url, { method: 'GET', headers: {
      Authorization: 'Bearer ' + token, 'X-Forwarded-For': '127.0.0.1'
    } }, res => { res.resume(); resolve(res.statusCode) })
    req.on('error', reject).setTimeout(3000, () => req.destroy(new Error('probe timeout'))).end()
  })
}

it('upgrades schema 20 without granting LAN access and preserves per-profile grants across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'hh-lan-'))
  const path = join(directory, 'fixture.db')
  const key = randomBytes(32)
  function open() {
    const servers = new ServerService(new Store(path))
    servers.unlock(key)
    const operations = new OperationService(servers)
    return { servers, operations, close() { operations.close(); servers.close() } }
  }
  const input = { name: 'Synthetic access', mode: 'policy', serverIds: [], assetCanCreate: true, expiresAt: null }
  let fixture = open()
  let mcp: LocalMcpServer | undefined
  try {
    const legacy = fixture.operations.createProfile(input)
    fixture.servers.store.db.exec('ALTER TABLE profiles DROP COLUMN allowLan; PRAGMA user_version=20')
    fixture.close()
    fixture = open()
    expect(fixture.operations.listProfiles()[0].allowLan).toBe(false)
    expect(() => fixture.operations.authenticate(legacy.token, true)).toThrow()
    const other = fixture.operations.createProfile({ ...input, name: 'Synthetic LAN', allowLan: true })
    fixture.close()
    fixture = open()
    const { operations } = fixture
    expect(operations.authenticate(other.token, true)).toBe(other.profile.id)
    expect(operations.queryProfiles({}).profiles.find(p => p.id === other.profile.id)?.allowLan).toBe(true)
    mcp = new LocalMcpServer(operations, 0)
    await expect(mcp.start('invalid')).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    const status = await mcp.start('0.0.0.0')
    expect(status.lanUrls).toBeDefined()
    // GET without an SSE Accept header reaches 405 only after successful authentication.
    expect(await probe(status.url!, legacy.token)).toBe(405)
    const url = status.lanUrls?.[0]
    if (url) {
      expect(await probe(url, legacy.token)).toBe(401)
      expect(await probe(url, other.token)).toBe(405)
    }
    operations.updateProfile({ id: other.profile.id, revision: 1, name: other.profile.name, expiresAt: null, serverIds: [], allowLan: false })
    if (url) expect(await probe(url, other.token)).toBe(401)
    expect(() => operations.authenticate(other.token, true)).toThrow()
    expect(operations.authenticate(other.token)).toBe(other.profile.id)
    await mcp.stop()
    expect((await mcp.start()).lanUrls).toBeUndefined()
  } finally {
    await mcp?.stop()
    fixture.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
