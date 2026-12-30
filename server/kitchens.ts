import type { DatabaseSync } from 'node:sqlite';
import { applyOperation, emptyKitchen, validateKitchen } from '../core/engine.ts';
import { operationSchema } from '../core/model.ts';
import type { Snapshot } from '../core/model.ts';

const MAX_DOCUMENT_BYTES = 1_500_000;

export class ConflictError extends Error {
  constructor() { super('This kitchen changed in another tab. Your entry was not applied. Check the refreshed numbers, then submit again.'); }
}
export class CapacityError extends Error {}

/** Stores each user's kitchen as one validated document, guarded by a revision number. */
export class KitchenStore {
  private db: DatabaseSync;
  constructor(db: DatabaseSync) { this.db = db; }

  read(userId: string): Snapshot {
    const row = this.db.prepare('SELECT revision, document FROM kitchens WHERE user_id = ?').get(userId);
    if (!row) return { revision: 0, state: emptyKitchen() };
    return { revision: Number(row.revision), state: validateKitchen(JSON.parse(String(row.document))) };
  }

  write(userId: string, expectedRevision: number, raw: unknown): Snapshot {
    const operation = operationSchema.parse(raw);
    const current = this.read(userId);
    // A retry of something already saved is a success, whatever revision it was sent with.
    if (current.state.operationIds.includes(operation.id)) return current;
    if (current.revision !== expectedRevision) throw new ConflictError();

    const state = applyOperation(current.state, operation);
    const document = JSON.stringify(state);
    if (Buffer.byteLength(document) > MAX_DOCUMENT_BYTES) {
      throw new CapacityError('This kitchen is close to its storage limit. Download a backup and start a new kitchen.');
    }
    const revision = current.revision + 1;
    const result = current.revision === 0
      ? this.db.prepare('INSERT OR IGNORE INTO kitchens (user_id, revision, document) VALUES (?, ?, ?)').run(userId, revision, document)
      : this.db.prepare('UPDATE kitchens SET revision = ?, document = ? WHERE user_id = ? AND revision = ?').run(revision, document, userId, current.revision);
    if (Number(result.changes) !== 1) throw new ConflictError();
    return { revision, state };
  }
}
