import { randomBytes, scrypt } from 'node:crypto'
import { AppError } from '../../shared/errors'
import { open, seal } from '../credentials/crypto'

// Fixed, versioned KDF profile: no attacker-controlled CPU or memory parameters.
const magic = Buffer.from('HHBACKUP\x01', 'binary')
export const maxBackupBytes = 64 * 1024 * 1024
const headerLength = magic.length + 16
function passwordInput(password: unknown): asserts password is string {
  if (typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 1048576)
    throw new AppError('BACKUP_PASSWORD')
}
async function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(new AppError('KEY_UNAVAILABLE')) : resolve(key),
    ),
  )
}
// v2 binds each existing authenticated envelope to the file, total length and position.
// Short backups keep their v1 representation, including the original KDF parameters.
const chunkMagic = Buffer.from('HHBACKUP\x02', 'binary')
const chunkSize = 1024 * 1024
const chunkHeader = headerLength + 4
function encodedSize(size: number) {
  return chunkHeader + size + Math.ceil(size / chunkSize) * 29
}
const yieldIO = () => new Promise<void>((resolve) => setImmediate(resolve))
export async function encryptBackup(plain: Buffer, password: unknown, check = () => {}): Promise<Buffer> {
  passwordInput(password)
  if (plain.length > maxBackupBytes - headerLength - 29) throw new AppError('BACKUP_LIMIT')
  const salt = randomBytes(16),
    key = await derive(password, salt)
  try {
    if (plain.length <= 32 * 1024 * 1024)
      return Buffer.concat([magic, salt, seal(key, `backup:v1:${salt.toString('hex')}`, plain)])
    if (encodedSize(plain.length) > maxBackupBytes) throw new AppError('BACKUP_LIMIT')
    const out = Buffer.alloc(encodedSize(plain.length))
    chunkMagic.copy(out)
    salt.copy(out, magic.length)
    out.writeUInt32BE(plain.length, headerLength)
    for (let i = 0; i * chunkSize < plain.length; i++) {
      await yieldIO()
      check()
      const chunk = plain.subarray(i * chunkSize, (i + 1) * chunkSize)
      seal(key, `backup:v2:${salt.toString('hex')}:${plain.length}:${i}`, chunk).copy(
        out,
        chunkHeader + i * (chunkSize + 29),
      )
    }
    return out
  } finally {
    key.fill(0)
  }
}
export async function decryptBackup(bytes: Buffer, password: unknown, check = () => {}): Promise<Buffer> {
  passwordInput(password)
  if (bytes.length > maxBackupBytes) throw new AppError('BACKUP_LIMIT')
  if (bytes.subarray(0, magic.length).equals(chunkMagic)) {
    if (bytes.length < chunkHeader) throw new AppError('BACKUP_INVALID')
    const size = bytes.readUInt32BE(headerLength)
    if (!size || encodedSize(size) !== bytes.length) throw new AppError('BACKUP_INVALID')
    const salt = bytes.subarray(magic.length, headerLength),
      key = await derive(password, salt)
    const plain = Buffer.alloc(size)
    try {
      for (let i = 0; i * chunkSize < size; i++) {
        await yieldIO()
        check()
        const start = chunkHeader + i * (chunkSize + 29)
        let part: Buffer
        try {
          part = open(
            key,
            `backup:v2:${salt.toString('hex')}:${size}:${i}`,
            bytes.subarray(start, start + chunkSize + 29),
          )
        } catch {
          throw new AppError('BACKUP_INVALID')
        }
        part.copy(plain, i * chunkSize)
        part.fill(0)
      }
      return plain
    } catch (error) {
      plain.fill(0)
      throw error
    } finally {
      key.fill(0)
    }
  }
  if (bytes.length < headerLength + 29 || !bytes.subarray(0, magic.length).equals(magic))
    throw new AppError('BACKUP_INVALID')
  const salt = bytes.subarray(magic.length, headerLength),
    key = await derive(password, salt)
  try {
    return open(key, `backup:v1:${salt.toString('hex')}`, bytes.subarray(headerLength))
  } catch {
    throw new AppError('BACKUP_INVALID')
  } finally {
    key.fill(0)
  }
}
