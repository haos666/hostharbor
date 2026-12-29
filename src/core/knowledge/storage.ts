import type { DatabaseSync } from 'node:sqlite'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { AppError } from '../../shared/errors'

export const knowledgeBudget = 128 * 1024 * 1024
// Leave room for rotating read audits and shrinking pending records.
export const auditReserve = 256 * 1024

// Only opaque identifiers and aggregate counters are needed before unlock.
// Legacy encrypted requests are indexed lazily by the service after unlock.
export function migrateKnowledgeStorage(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS knowledge_lookup(
        fingerprint TEXT PRIMARY KEY, requestId TEXT UNIQUE
      );
      CREATE TABLE IF NOT EXISTS knowledge_usage(
        id INTEGER PRIMARY KEY CHECK(id=1), bytes INTEGER NOT NULL CHECK(bytes>=0),
        generation INTEGER NOT NULL
      );
      INSERT OR REPLACE INTO knowledge_usage
        SELECT 1,coalesce(sum(length(detail)),0),0 FROM knowledge_records;
      CREATE INDEX IF NOT EXISTS knowledge_revision ON knowledge_records(kind,revision);
      CREATE INDEX IF NOT EXISTS knowledge_history ON knowledge_records(kind,moduleId,revision);
      CREATE TRIGGER IF NOT EXISTS knowledge_added AFTER INSERT ON knowledge_records BEGIN
        UPDATE knowledge_usage SET bytes=bytes+length(NEW.detail),
          generation=generation+(NEW.kind IN ('document','module'));
      END;
      CREATE TRIGGER IF NOT EXISTS knowledge_updated AFTER UPDATE ON knowledge_records BEGIN
        UPDATE knowledge_usage SET bytes=bytes-length(OLD.detail)+length(NEW.detail),
          generation=generation+(NEW.kind IN ('document','module'));
      END;
      CREATE TRIGGER IF NOT EXISTS knowledge_removed AFTER DELETE ON knowledge_records BEGIN
        UPDATE knowledge_usage SET bytes=bytes-length(OLD.detail),
          generation=generation+(OLD.kind IN ('document','module'));
      END;
      PRAGMA user_version=20;
      COMMIT;
    `)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

// Old versions are JSON objects. The marker is inside the authenticated envelope.
export function encodeRecord(kind: string, value: unknown) {
  const json = Buffer.from(JSON.stringify(value))
  if (kind !== 'version' || json.length < 1024) return json
  const packed = deflateRawSync(json, { level: 3 })
  try {
    if (packed.length + 1 >= json.length) return json
    json.fill(0)
    return Buffer.concat([Buffer.from([1]), packed])
  } finally {
    packed.fill(0)
  }
}

export function decodeRecord<T>(kind: string, plain: Buffer): T {
  let expanded: Buffer | undefined
  try {
    if (kind === 'version' && plain[0] === 1)
      expanded = inflateRawSync(plain.subarray(1), { maxOutputLength: 1024 * 1024 })
    return JSON.parse((expanded ?? plain).toString()) as T
  } catch {
    throw new AppError('STORAGE_FAILED')
  } finally {
    expanded?.fill(0)
    plain.fill(0)
  }
}
