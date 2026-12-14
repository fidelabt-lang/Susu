import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, verifyAuditChain } from '../src/lib/audit.ts';
import { conductCryptographicDraw, verifyDrawRecord } from '../src/lib/draw.ts';

test('cryptographic draw produces independently verifiable SHA-256 audit digest', () => {
  const candidates = [
    { membershipId: 30, memberId: 3, fullName: 'Tigist Mekonnen' },
    { membershipId: 10, memberId: 1, fullName: 'Abebe Tadesse' },
    { membershipId: 20, memberId: 2, fullName: 'Dawit Alemayehu' },
  ];

  const outcome = conductCryptographicDraw(7, 2, candidates);
  assert.equal(outcome.eligibleSnapshot[0].membershipId, 10);
  assert.equal(outcome.eligibleSnapshot[2].membershipId, 30);

  const valid = verifyDrawRecord({
    groupId: 7,
    roundNumber: 2,
    eligibleSnapshotJson: JSON.stringify(outcome.eligibleSnapshot),
    selectedIndex: outcome.selectedIndex,
    winnerMembershipId: outcome.winner.membershipId,
    entropyHex: outcome.entropyHex,
    verificationDigest: outcome.verificationDigest,
  });
  assert.equal(valid, true);

  // Tampering with winner fails audit verification
  const tampered = verifyDrawRecord({
    groupId: 7,
    roundNumber: 2,
    eligibleSnapshotJson: JSON.stringify(outcome.eligibleSnapshot),
    selectedIndex: outcome.selectedIndex,
    winnerMembershipId: 999,
    entropyHex: outcome.entropyHex,
    verificationDigest: outcome.verificationDigest,
  });
  assert.equal(tampered, false);
});

test('immutable audit hash chain detects tampering at exact modified entry', () => {
  const e1Details = JSON.stringify({ amount: 500000 });
  const e1Hash = computeAuditEntryHash({
    workspaceId: 1,
    actorEmail: 'owner@equb.et',
    actorRole: 'owner',
    action: 'GROUP_CREATED',
    entityType: 'savings_group',
    entityId: '1',
    detailsJson: e1Details,
    prevHash: GENESIS_AUDIT_HASH,
  });

  const e2Details = JSON.stringify({ refund: 100000 });
  const e2Hash = computeAuditEntryHash({
    workspaceId: 1,
    actorEmail: 'treasurer@equb.et',
    actorRole: 'treasurer',
    action: 'MEMBER_REMOVED_REFUNDED',
    entityType: 'refund',
    entityId: '4',
    detailsJson: e2Details,
    prevHash: e1Hash,
  });

  const chain = [
    {
      id: 1,
      workspaceId: 1,
      actorEmail: 'owner@equb.et',
      actorRole: 'owner',
      action: 'GROUP_CREATED',
      entityType: 'savings_group',
      entityId: '1',
      detailsJson: e1Details,
      prevHash: GENESIS_AUDIT_HASH,
      entryHash: e1Hash,
    },
    {
      id: 2,
      workspaceId: 1,
      actorEmail: 'treasurer@equb.et',
      actorRole: 'treasurer',
      action: 'MEMBER_REMOVED_REFUNDED',
      entityType: 'refund',
      entityId: '4',
      detailsJson: e2Details,
      prevHash: e1Hash,
      entryHash: e2Hash,
    },
  ];

  assert.deepEqual(verifyAuditChain(chain), { valid: true, brokenAtId: null, checkedCount: 2 });

  // Mutate entry 1 details without updating chain
  chain[0].detailsJson = JSON.stringify({ amount: 1 });
  assert.deepEqual(verifyAuditChain(chain), { valid: false, brokenAtId: 1, checkedCount: 2 });
});
