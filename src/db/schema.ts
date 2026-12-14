import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  preferredLocale: text('preferred_locale').notNull().default('en'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  operatorType: text('operator_type').notNull().default('commercial_operator'), // 'commercial_operator' | 'company_operated'
  defaultCurrency: text('default_currency').notNull().default('ETB'), // 'ETB' | 'USD' | 'EUR' | 'GBP'
  ownerUserId: integer('owner_user_id')
    .references(() => users.id)
    .notNull(),
  contactEmail: text('contact_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id)
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    email: text('email').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull().default(''),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'treasurer' | 'member' | 'auditor'
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'suspended' | 'left' | 'removed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_members_ws_email_idx').on(table.workspaceId, table.email),
  ],
);

export const memberWallets = pgTable(
  'member_wallets',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id)
      .notNull(),
    workspaceMemberId: integer('workspace_member_id')
      .references(() => workspaceMembers.id)
      .notNull(),
    currency: text('currency').notNull().default('ETB'),
    balanceMinor: bigint('balance_minor', { mode: 'number' }).notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('member_wallets_member_currency_idx').on(
      table.workspaceMemberId,
      table.currency,
    ),
  ],
);

export const savingsGroups = pgTable('savings_groups', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  name: text('name').notNull(),
  nameAm: text('name_am').notNull().default(''),
  model: text('model').notNull().default('equb'), // 'equb' | 'chit_fund' | 'susu'
  cadence: text('cadence').notNull().default('monthly'), // 'daily' | 'weekly' | 'monthly'
  currency: text('currency').notNull().default('ETB'),
  contributionMinor: bigint('contribution_minor', { mode: 'number' }).notNull(),
  platformFeeType: text('platform_fee_type').notNull().default('percentage'), // 'fixed' | 'percentage'
  platformFeeValue: integer('platform_fee_value').notNull().default(150), // minor units if fixed, basis points if percentage
  managementFeeType: text('management_fee_type').notNull().default('percentage'), // 'fixed' | 'percentage'
  managementFeeValue: integer('management_fee_value').notNull().default(100), // minor units if fixed, basis points if percentage
  payoutMode: text('payout_mode').notNull().default('manual'), // 'automatic' | 'manual'
  maxMembers: integer('max_members').notNull().default(20),
  currentRound: integer('current_round').notNull().default(1),
  totalRounds: integer('total_rounds').notNull().default(12),
  poolBalanceMinor: bigint('pool_balance_minor', { mode: 'number' }).notNull().default(0),
  status: text('status').notNull().default('active'), // 'active' | 'paused' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const groupMemberships = pgTable(
  'group_memberships',
  {
    id: serial('id').primaryKey(),
    workspaceId: integer('workspace_id')
      .references(() => workspaces.id)
      .notNull(),
    groupId: integer('group_id')
      .references(() => savingsGroups.id)
      .notNull(),
    workspaceMemberId: integer('workspace_member_id')
      .references(() => workspaceMembers.id)
      .notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'removed' | 'left'
    hasWonCurrentCycle: boolean('has_won_current_cycle').notNull().default(false),
    totalContributedNetMinor: bigint('total_contributed_net_minor', { mode: 'number' })
      .notNull()
      .default(0),
    totalPayoutReceivedMinor: bigint('total_payout_received_minor', { mode: 'number' })
      .notNull()
      .default(0),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    leftAt: timestamp('left_at'),
  },
  (table) => [
    uniqueIndex('group_memberships_group_member_idx').on(
      table.groupId,
      table.workspaceMemberId,
    ),
  ],
);

export const contributions = pgTable('contributions', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  groupId: integer('group_id')
    .references(() => savingsGroups.id)
    .notNull(),
  membershipId: integer('membership_id')
    .references(() => groupMemberships.id)
    .notNull(),
  workspaceMemberId: integer('workspace_member_id')
    .references(() => workspaceMembers.id)
    .notNull(),
  roundNumber: integer('round_number').notNull(),
  currency: text('currency').notNull(),
  grossAmountMinor: bigint('gross_amount_minor', { mode: 'number' }).notNull(),
  platformFeeMinor: bigint('platform_fee_minor', { mode: 'number' }).notNull(),
  managementFeeMinor: bigint('management_fee_minor', { mode: 'number' }).notNull(),
  netGroupFundMinor: bigint('net_group_fund_minor', { mode: 'number' }).notNull(),
  paymentMethod: text('payment_method').notNull(), // 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer'
  externalReference: text('external_reference').notNull().default(''),
  status: text('status').notNull().default('pending_verification'), // 'pending_verification' | 'confirmed' | 'rejected'
  verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
  verifiedAt: timestamp('verified_at'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const receipts = pgTable('receipts', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  contributionId: integer('contribution_id')
    .references(() => contributions.id)
    .notNull(),
  receiptNumber: text('receipt_number').notNull().unique(),
  recipientEmail: text('recipient_email').notNull(),
  recipientName: text('recipient_name').notNull(),
  currency: text('currency').notNull(),
  grossAmountMinor: bigint('gross_amount_minor', { mode: 'number' }).notNull(),
  platformFeeMinor: bigint('platform_fee_minor', { mode: 'number' }).notNull(),
  managementFeeMinor: bigint('management_fee_minor', { mode: 'number' }).notNull(),
  netGroupFundMinor: bigint('net_group_fund_minor', { mode: 'number' }).notNull(),
  deliveryStatus: text('delivery_status').notNull().default('recorded_outbox'), // 'sent_smtp' | 'recorded_outbox' | 'failed'
  deliveryNote: text('delivery_note').notNull().default(''),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
});

export const draws = pgTable('draws', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  groupId: integer('group_id')
    .references(() => savingsGroups.id)
    .notNull(),
  roundNumber: integer('round_number').notNull(),
  winnerMembershipId: integer('winner_membership_id')
    .references(() => groupMemberships.id)
    .notNull(),
  winnerMemberId: integer('winner_member_id')
    .references(() => workspaceMembers.id)
    .notNull(),
  winnerName: text('winner_name').notNull(),
  potAmountMinor: bigint('pot_amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  eligibleSnapshotJson: text('eligible_snapshot_json').notNull(),
  selectedIndex: integer('selected_index').notNull(),
  entropyHex: text('entropy_hex').notNull(),
  verificationDigest: text('verification_digest').notNull(),
  conductedByUserId: integer('conducted_by_user_id')
    .references(() => users.id)
    .notNull(),
  conductedAt: timestamp('conducted_at').defaultNow().notNull(),
});

export const payouts = pgTable('payouts', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  groupId: integer('group_id')
    .references(() => savingsGroups.id)
    .notNull(),
  drawId: integer('draw_id')
    .references(() => draws.id)
    .notNull(),
  membershipId: integer('membership_id')
    .references(() => groupMemberships.id)
    .notNull(),
  workspaceMemberId: integer('workspace_member_id')
    .references(() => workspaceMembers.id)
    .notNull(),
  currency: text('currency').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  payoutMode: text('payout_mode').notNull().default('manual'), // 'automatic' | 'manual'
  disbursementMethod: text('disbursement_method').notNull().default('platform_deposit'), // 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer'
  status: text('status').notNull().default('pending'), // 'pending' | 'completed' | 'cancelled'
  disbursementReference: text('disbursement_reference').notNull().default(''),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id),
  disbursedAt: timestamp('disbursed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  groupId: integer('group_id')
    .references(() => savingsGroups.id)
    .notNull(),
  membershipId: integer('membership_id')
    .references(() => groupMemberships.id)
    .notNull(),
  workspaceMemberId: integer('workspace_member_id')
    .references(() => workspaceMembers.id)
    .notNull(),
  currency: text('currency').notNull(),
  eligibleRefundMinor: bigint('eligible_refund_minor', { mode: 'number' }).notNull(),
  penaltyMinor: bigint('penalty_minor', { mode: 'number' }).notNull().default(0),
  netRefundMinor: bigint('net_refund_minor', { mode: 'number' }).notNull(),
  reason: text('reason').notNull(),
  disbursementMethod: text('disbursement_method').notNull().default('platform_deposit'),
  status: text('status').notNull().default('completed'), // 'pending' | 'completed'
  processedByUserId: integer('processed_by_user_id').references(() => users.id),
  processedAt: timestamp('processed_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  workspaceId: integer('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  detailsJson: text('details_json').notNull(),
  prevHash: text('prev_hash').notNull(),
  entryHash: text('entry_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const backupRuns = pgTable('backup_runs', {
  id: serial('id').primaryKey(),
  backupId: text('backup_id').notNull().unique(),
  jobType: text('job_type').notNull(), // 'nightly_backup' | 'weekly_restore' | 'monthly_cross_pg' | 'staging_drill'
  pgVersion: text('pg_version').notNull(),
  ciphertextSha256: text('ciphertext_sha256').notNull(),
  manifestSignature: text('manifest_signature').notNull(),
  manifestPayloadJson: text('manifest_payload_json').notNull(),
  verified: boolean('verified').notNull().default(true),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(users, {
    fields: [workspaces.ownerUserId],
    references: [users.id],
  }),
  members: many(workspaceMembers),
  groups: many(savingsGroups),
}));

export const savingsGroupsRelations = relations(savingsGroups, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [savingsGroups.workspaceId],
    references: [workspaces.id],
  }),
  memberships: many(groupMemberships),
  contributions: many(contributions),
  draws: many(draws),
}));
