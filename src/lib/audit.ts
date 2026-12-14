import crypto from 'node:crypto';

export interface AuditHashInput {
  workspaceId: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: string;
  prevHash: string;
}

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export function computeAuditEntryHash(input: AuditHashInput): string {
  const canonical = JSON.stringify({
    workspaceId: input.workspaceId,
    actorEmail: input.actorEmail,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    detailsJson: input.detailsJson,
    prevHash: input.prevHash,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export interface AuditChainEntry extends AuditHashInput {
  id: number;
  entryHash: string;
}

export function verifyAuditChain(entries: AuditChainEntry[]): {
  valid: boolean;
  brokenAtId: number | null;
  checkedCount: number;
} {
  let expectedPrev = GENESIS_AUDIT_HASH;
  const ordered = [...entries].sort((a, b) => a.id - b.id);

  for (const entry of ordered) {
    if (entry.prevHash !== expectedPrev) {
      return { valid: false, brokenAtId: entry.id, checkedCount: ordered.length };
    }
    const recomputed = computeAuditEntryHash({
      workspaceId: entry.workspaceId,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      detailsJson: entry.detailsJson,
      prevHash: entry.prevHash,
    });
    if (recomputed !== entry.entryHash) {
      return { valid: false, brokenAtId: entry.id, checkedCount: ordered.length };
    }
    expectedPrev = entry.entryHash;
  }

  return { valid: true, brokenAtId: null, checkedCount: ordered.length };
}
