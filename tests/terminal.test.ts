import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import { sshFixture } from './helpers/routes'
import { ServerService } from '../src/core/servers/service'
import { Store } from '../src/core/storage/database'
import { OperationService } from '../src/core/operations/service'
import { AppError } from '../src/shared/errors'

const cleanup: (() => Promise<void>)[] = []
afterEach(async () => { for (const close of cleanup.splice(0)) await close() })

async function fixture() {
  const sizes: number[][] = []
  const ssh = await sshFixture({
    size: (cols, rows) => sizes.push([cols, rows]),
    shell: stream => {
      stream.on('error', () => {})
      stream.on('data', (chunk: Buffer) => stream.write(chunk))
      stream.write('ready')
    },
  })
  const servers = new ServerService(new Store(':memory:'))
  servers.unlock(randomBytes(32))
  const ops = new OperationService(servers)
  cleanup.push(async () => { ops.closeTerminals(); await ssh.close(); servers.close() })
  const credential = servers.saveCredential({ name: 'fixture', kind: 'password', password: 'target-secret' })
  const server = servers.saveServer({ name: 'fixture', host: '127.0.0.1', port: ssh.port, username: 'target-user', credentialId: credential.id })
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
  return { server, trust, sizes, open, read, call, ops, ssh, lock() { locked = true; ops.closeTerminals() } }
}

it('requires host trust, negotiates a PTY, forwards UTF-8 and resize, audits only the session', async () => {
  const f = await fixture()
  await expect(f.open()).rejects.toMatchObject({ code: 'HOST_KEY_REQUIRED' })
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
  expect(JSON.stringify(op)).not.toContain('合成输入')
  expect(op.outputBytes).toBe(0)
  f.ops.cancel(op.id)
  await expect.poll(() => f.ops.get(op.id).state).toBe('unknown')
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
