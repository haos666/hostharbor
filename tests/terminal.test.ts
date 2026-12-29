import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import type { ServerRoute } from '../src/shared/contracts'
import { sshFixture, socksFixture } from './helpers/routes'
import { ServerService } from '../src/core/servers/service'
import { Store } from '../src/core/storage/database'
import { OperationService } from '../src/core/operations/service'
import { AppError } from '../src/shared/errors'

const cleanup: (() => Promise<void>)[] = []
afterEach(async () => { for (const close of cleanup.splice(0)) await close() })

async function fixture(routeType: 'direct' | 'ssh-jump' | 'socks5' = 'direct') {
  const sizes: number[][] = []
  const ssh = await sshFixture({
    size: (cols, rows) => sizes.push([cols, rows]),
    shell: stream => {
      stream.on('error', () => {})
      stream.on('data', (chunk: Buffer) => {
        if (chunk.toString() === 'finish') {
          stream.write('final-output')
          stream.exit(7)
          stream.end()
        } else stream.write(chunk)
      })
      stream.write('ready')
    },
  })
  const servers = new ServerService(new Store(':memory:'))
  servers.unlock(randomBytes(32))
  const ops = new OperationService(servers)
  cleanup.push(async () => { ops.closeTerminals(); await ssh.close(); servers.close() })
  const credential = servers.saveCredential({ name: 'fixture', kind: 'password', password: 'target-secret' })
  let route: ServerRoute = { type: 'direct' }
  if (routeType === 'ssh-jump') {
    const jump = await sshFixture({ username: 'jump-user', password: 'jump-secret', forwardPort: ssh.port })
    cleanup.push(jump.close)
    const key = servers.saveCredential({ name: 'jump', kind: 'password', password: 'jump-secret' })
    const bastion = servers.saveServer({ name: 'jump', host: '127.0.0.1', port: jump.port, username: 'jump-user', credentialId: key.id })
    route = { type: 'ssh-jump', serverId: bastion.id }
  } else if (routeType === 'socks5') {
    const proxy = await socksFixture(ssh.port, { auth: true })
    cleanup.push(proxy.close)
    const key = servers.saveCredential({ name: 'proxy', kind: 'password', password: 'proxy-secret' })
    route = { type: 'socks5', host: '127.0.0.1', port: proxy.port, authentication: { type: 'password', username: 'proxy-user', credentialId: key.id } }
  }
  const server = servers.saveServer({ name: 'fixture', host: routeType === 'direct' ? '127.0.0.1' : 'target.internal', port: ssh.port, username: 'target-user', credentialId: credential.id, route })
  const id = randomUUID()
  let locked = false
  const call = (input: object) => ops.terminal({ id, ...input }, () => { if (locked) throw new AppError('VAULT_LOCKED') })
  const open = () => call({ action: 'open', serverId: server.id, revision: server.revision, cols: 80, rows: 24 })
  async function read() {
    const frame = await call({ action: 'read' })
    if (!frame.data && frame.state === 'connected') return call({ action: 'read' })
    return frame
  }
  async function trust() {
    const challenge = await servers.testConnection(server.id)
    if (challenge.status !== 'host-key-required') throw new Error('missing challenge')
    servers.trustHost(challenge.challengeId)
  }
  return { servers, server, trust, sizes, open, read, call, ops, ssh, lock() { locked = true; ops.closeTerminals() } }
}

it('requires host trust, negotiates a PTY, forwards UTF-8 and resize, audits only the session', async () => {
  const f = await fixture()
  await expect(f.open()).rejects.toMatchObject({ code: 'HOST_KEY_REQUIRED' })
  expect(f.ops.recentTerminalServers()).toEqual([])
  expect(f.ssh.sessions).toBe(0)
  await f.trust()
  await f.open()
  expect(Buffer.from((await f.read()).data!).toString()).toBe('ready')
  await f.call({ action: 'resize', cols: 110, rows: 35 })
  await f.call({ action: 'write', data: '合成输入\r' })
  expect(Buffer.from((await f.read()).data!).toString()).toBe('合成输入\r')
  expect(f.sizes).toContainEqual([110, 35])
  const op = f.ops.history({}).operations[0]
  expect(op.state).toBe('running')
  expect(f.ops.recentTerminalServers()).toEqual([f.server.id])
  expect(JSON.stringify(op)).not.toContain('合成输入')
  expect(op.outputBytes).toBe(0)
  f.ops.cancel(op.id)
  await expect.poll(() => f.ops.get(op.id).state).toBe('unknown')
  expect(f.ops.recentTerminalServers()).toEqual([f.server.id])
  await expect.poll(() => f.ssh.active).toBe(0)
})
it('drops pending reads when the desktop locks even if the vault stays unlocked', async () => {
  const f = await fixture()
  await f.trust()
  await f.open()
  await f.read()
  const pending = f.read()
  f.lock()
  await expect(pending).rejects.toMatchObject({ code: 'VAULT_LOCKED' })
  await expect.poll(() => f.ssh.active).toBe(0)
})
it('blocks global pause and rejects arbitrary connection details', async () => {
  const f = await fixture()
  await f.trust()
  f.ops.policy.save({ ...f.ops.policy.get(), denyExecution: true })
  await expect(f.open()).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  const local = { action: 'local', cols: 80, rows: 24 }
  await expect(f.call(local)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  for (const extra of [{ shell: '/bin/sh' }, { cwd: '/' }, { env: {} }, { serverId: f.server.id }]) {
    await expect(f.call({ ...local, ...extra })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  }
  await expect(f.call({ action: 'read', host: 'invalid' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  expect(f.ssh.sessions).toBe(0)
})

it('rejects stale targets and closes active shells when mandatory approval is enabled', async () => {
  const f = await fixture()
  await f.trust()
  await expect(f.call({ action: 'open', serverId: f.server.id, revision: f.server.revision + 1, cols: 80, rows: 24 })).rejects.toMatchObject({ code: 'CONFIG_CHANGED' })
  await f.open()
  await f.read()
  f.ops.policy.save({ ...f.ops.policy.get(), forceApproval: true })
  await expect.poll(() => f.ssh.active).toBe(0)
  await expect(f.open()).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
})

it('transports a burst across multiple frames without losing or storing terminal data', async () => {
  const f = await fixture()
  await f.trust()
  await f.open()
  await f.read()
  const sample = '合成'.repeat(30000)
  await f.call({ action: 'write', data: sample })
  const received: Buffer[] = []
  let n = 0
  while (n < Buffer.byteLength(sample)) {
    const frame = await f.read()
    expect(frame.state).toBe('connected')
    if (frame.data) { received.push(Buffer.from(frame.data)); n += frame.data.length }
  }
  expect(Buffer.concat(received).toString() === sample).toBe(true)
  expect(f.ops.history({}).operations[0]).toMatchObject({ desktopTerminal: true, outputBytes: 0 })
})

it.each(['ssh-jump', 'socks5'] as const)('opens the PTY over %s only with all host pins, keeping the last output and exit status', async route => {
  const f = await fixture(route)
  await f.trust()
  if (route === 'ssh-jump') {
    await expect(f.open()).rejects.toMatchObject({ code: 'HOST_KEY_REQUIRED' })
    await f.trust()
  }
  await f.open()
  expect(Buffer.from((await f.read()).data!).toString()).toBe('ready')
  await f.call({ action: 'write', data: 'finish' })
  const frame = await f.read()
  expect(Buffer.from(frame.data!).toString()).toBe('final-output')
  if (frame.state !== 'closed') expect((await f.read()).state).toBe('closed')
  await expect.poll(() => f.ssh.active).toBe(0)
  expect(f.ops.history({}).operations[0]).toMatchObject({ state: 'failed', exitCode: 7, outputBytes: 0 })
})

it('rejects a second pending read and isolates terminal audit records from MCP profiles', async () => {
  const f = await fixture()
  await f.trust()
  const profile = f.ops.createProfile({ name: 'synthetic', serverIds: [f.server.id], mode: 'policy', expiresAt: null })
  await f.open()
  await f.read()
  const pending = f.read()
  await expect(f.call({ action: 'read' })).rejects.toMatchObject({ code: 'INVALID_INPUT' })
  const record = f.ops.history({}).operations[0]
  expect(() => f.ops.get(record.id, profile.profile.id)).toThrowError(new AppError('ACCESS_DENIED'))
  expect(() => f.ops.cancel(record.id, profile.profile.id)).toThrowError(new AppError('ACCESS_DENIED'))
  await f.call({ action: 'close' })
  expect((await pending).state).toBe('closed')
})
