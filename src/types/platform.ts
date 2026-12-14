export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  preferredLocale: string;
}

export interface WorkspaceMembershipSummary {
  workspaceId: number;
  name: string;
  slug: string;
  operatorType: string;
  defaultCurrency: string;
  contactEmail: string;
  role: 'owner' | 'admin' | 'treasurer' | 'member' | 'auditor';
  memberStatus: string;
  workspaceMemberId: number;
}

export interface GroupPerformance {
  id: number;
  name: string;
  nameAm: string;
  model: 'equb' | 'chit_fund' | 'susu';
  cadence: 'daily' | 'weekly' | 'monthly';
  currency: string;
  contributionMinor: number;
  platformFeeType: 'fixed' | 'percentage';
  platformFeeValue: number;
  managementFeeType: 'fixed' | 'percentage';
  managementFeeValue: number;
  payoutMode: 'automatic' | 'manual';
  currentRound: number;
  totalRounds: number;
  maxMembers: number;
  status: string;
  poolBalanceMinor: number;
  activeMemberCount: number;
  eligibleForDrawCount: number;
  totalGrossMinor: number;
  totalPlatformFeeMinor: number;
  totalManagementFeeMinor: number;
  outstandingMinor: number;
  completedPayoutsMinor: number;
  pendingPayoutsMinor: number;
  refundsMinor: number;
}

export interface WorkspaceOverview {
  workspace: {
    id: number;
    name: string;
    slug: string;
    operatorType: string;
    defaultCurrency: string;
    contactEmail: string;
  };
  currentMemberId: number;
  role: 'owner' | 'admin' | 'treasurer' | 'member' | 'auditor';
  metrics: {
    totalContributionsGrossMinor: number;
    totalPlatformFeesMinor: number;
    totalManagementFeesMinor: number;
    availableGroupFundsMinor: number;
    outstandingContributionsMinor: number;
    activeMembersCount: number;
    completedPayoutsCount: number;
    completedPayoutsMinor: number;
    pendingPayoutsCount: number;
    pendingPayoutsMinor: number;
    refundsCount: number;
    refundsTotalMinor: number;
    cancelledMembershipsCount: number;
  };
  groupPerformance: GroupPerformance[];
  members: Array<{
    id: number;
    email: string;
    fullName: string;
    phone: string;
    role: string;
    status: string;
    createdAt: string;
  }>;
  wallets: Array<{
    id: number;
    workspaceMemberId: number;
    currency: string;
    balanceMinor: number;
  }>;
  memberships: Array<{
    id: number;
    groupId: number;
    workspaceMemberId: number;
    status: string;
    hasWonCurrentCycle: boolean;
    totalContributedNetMinor: number;
    totalPayoutReceivedMinor: number;
  }>;
  contributions: Array<{
    id: number;
    groupId: number;
    workspaceMemberId: number;
    roundNumber: number;
    currency: string;
    grossAmountMinor: number;
    platformFeeMinor: number;
    managementFeeMinor: number;
    netGroupFundMinor: number;
    paymentMethod: string;
    externalReference: string;
    status: string;
    createdAt: string;
  }>;
  receipts: Array<{
    id: number;
    contributionId: number;
    receiptNumber: string;
    recipientEmail: string;
    recipientName: string;
    currency: string;
    grossAmountMinor: number;
    platformFeeMinor: number;
    managementFeeMinor: number;
    netGroupFundMinor: number;
    deliveryStatus: string;
    deliveryNote: string;
    sentAt: string;
  }>;
  draws: Array<{
    id: number;
    groupId: number;
    roundNumber: number;
    winnerMemberId: number;
    winnerName: string;
    potAmountMinor: number;
    currency: string;
    selectedIndex: number;
    entropyHex: string;
    verificationDigest: string;
    digestVerified: boolean;
    conductedAt: string;
  }>;
  payouts: Array<{
    id: number;
    groupId: number;
    drawId: number;
    workspaceMemberId: number;
    currency: string;
    amountMinor: number;
    payoutMode: string;
    disbursementMethod: string;
    status: string;
    disbursementReference: string;
    disbursedAt: string | null;
    createdAt: string;
  }>;
  refunds: Array<{
    id: number;
    groupId: number;
    workspaceMemberId: number;
    currency: string;
    eligibleRefundMinor: number;
    penaltyMinor: number;
    netRefundMinor: number;
    reason: string;
    disbursementMethod: string;
    status: string;
    processedAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    detailsJson: string;
    prevHash: string;
    entryHash: string;
    createdAt: string;
  }>;
  auditChainValid: boolean;
  backupRuns: Array<{
    id: number;
    backupId: string;
    jobType: string;
    pgVersion: string;
    ciphertextSha256: string;
    manifestSignature: string;
    verified: boolean;
    notes: string;
    createdAt: string;
  }>;
}
