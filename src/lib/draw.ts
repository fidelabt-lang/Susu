import crypto from 'node:crypto';

export interface EligibleDrawCandidate {
  membershipId: number;
  memberId: number;
  fullName: string;
}

export interface DrawOutcome {
  winner: EligibleDrawCandidate;
  selectedIndex: number;
  eligibleSnapshot: EligibleDrawCandidate[];
  entropyHex: string;
  verificationDigest: string;
}

export function computeDrawVerificationDigest(params: {
  groupId: number;
  roundNumber: number;
  eligibleSnapshot: EligibleDrawCandidate[];
  selectedIndex: number;
  winnerMembershipId: number;
  entropyHex: string;
}): string {
  const canonical = JSON.stringify({
    groupId: params.groupId,
    roundNumber: params.roundNumber,
    eligibleSnapshot: params.eligibleSnapshot,
    selectedIndex: params.selectedIndex,
    winnerMembershipId: params.winnerMembershipId,
    entropyHex: params.entropyHex,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function conductCryptographicDraw(
  groupId: number,
  roundNumber: number,
  candidates: EligibleDrawCandidate[],
): DrawOutcome {
  if (candidates.length === 0) {
    throw new Error('No eligible members available for this draw round.');
  }

  // Deterministic canonical sorting by membershipId so independent auditors can reproduce digest
  const eligibleSnapshot = [...candidates].sort((a, b) => a.membershipId - b.membershipId);
  const selectedIndex = crypto.randomInt(0, eligibleSnapshot.length);
  const winner = eligibleSnapshot[selectedIndex];
  const entropyHex = crypto.randomBytes(32).toString('hex');

  const verificationDigest = computeDrawVerificationDigest({
    groupId,
    roundNumber,
    eligibleSnapshot,
    selectedIndex,
    winnerMembershipId: winner.membershipId,
    entropyHex,
  });

  return {
    winner,
    selectedIndex,
    eligibleSnapshot,
    entropyHex,
    verificationDigest,
  };
}

export function verifyDrawRecord(record: {
  groupId: number;
  roundNumber: number;
  eligibleSnapshotJson: string;
  selectedIndex: number;
  winnerMembershipId: number;
  entropyHex: string;
  verificationDigest: string;
}): boolean {
  try {
    const eligibleSnapshot = JSON.parse(record.eligibleSnapshotJson) as EligibleDrawCandidate[];
    if (
      !Array.isArray(eligibleSnapshot) ||
      record.selectedIndex < 0 ||
      record.selectedIndex >= eligibleSnapshot.length
    ) {
      return false;
    }
    const candidateAtIndex = eligibleSnapshot[record.selectedIndex];
    if (!candidateAtIndex || candidateAtIndex.membershipId !== record.winnerMembershipId) {
      return false;
    }
    const expectedDigest = computeDrawVerificationDigest({
      groupId: record.groupId,
      roundNumber: record.roundNumber,
      eligibleSnapshot,
      selectedIndex: record.selectedIndex,
      winnerMembershipId: record.winnerMembershipId,
      entropyHex: record.entropyHex,
    });
    return expectedDigest === record.verificationDigest;
  } catch {
    return false;
  }
}
