import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  auditLogs,
  backupRuns,
  contributions,
  draws,
  groupMemberships,
  memberWallets,
  payouts,
  receipts,
  refunds,
  savingsGroups,
  users,
  workspaceMembers,
  workspaces,
} from './schema.ts';
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, verifyAuditChain } from '../lib/audit.ts';
import { conductCryptographicDraw, verifyDrawRecord } from '../lib/draw.ts';
import {
  computeContributionBreakdown,
  computeEligibleRefund,
  type FeeConfig,
} from '../lib/finance.ts';
import { dispatchPaymentReceiptEmail } from '../lib/receipts.ts';

function dbError(message: string, error: unknown): Error {
  console.error(message, error);
  if (error instanceof DomainError) {
    return error;
  }
  return new Error('Database operation failed. Please try again.', { cause: error });
}

export class DomainError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function getOrCreateUser(uid: string, email: string, fullName?: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const displayName = (fullName || normalizedEmail.split('@')[0] || 'Member').trim();

    const upserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName: displayName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail },
      })
      .returning();

    const user = upserted[0];

    // Link any invited workspace_members records matching this user's email
    await db
      .update(workspaceMembers)
      .set({ userId: user.id })
      .where(and(ilike(workspaceMembers.email, normalizedEmail), sql`${workspaceMembers.userId} IS NULL`));

    return user;
  } catch (error) {
    throw dbError('Database user upsert failed:', error);
  }
}

export async function getUserWorkspaces(userId: number, email: string) {
  try {
    const memberships = await db
      .select({
        workspaceId: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        operatorType: workspaces.operatorType,
        defaultCurrency: workspaces.defaultCurrency,
        contactEmail: workspaces.contactEmail,
        role: workspaceMembers.role,
        memberStatus: workspaceMembers.status,
        workspaceMemberId: workspaceMembers.id,
        createdAt: workspaces.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(
        and(
          eq(workspaceMembers.userId, userId),
          inArray(workspaceMembers.status, ['approved', 'pending']),
        ),
      )
      .orderBy(workspaces.id);

    if (memberships.length > 0) {
      return memberships;
    }

    // Also check by email in case link hasn't run
    const byEmail = await db
      .select({
        workspaceId: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        operatorType: workspaces.operatorType,
        defaultCurrency: workspaces.defaultCurrency,
        contactEmail: workspaces.contactEmail,
        role: workspaceMembers.role,
        memberStatus: workspaceMembers.status,
        workspaceMemberId: workspaceMembers.id,
        createdAt: workspaces.createdAt,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(ilike(workspaceMembers.email, email.trim().toLowerCase()));

    return byEmail;
  } catch (error) {
    throw dbError('Failed to fetch user workspaces:', error);
  }
}

async function appendAuditLog(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    workspaceId: number;
    actorUserId: number | null;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string;
    details: Record<string, unknown>;
  },
) {
  const previous = await tx
    .select({ entryHash: auditLogs.entryHash })
    .from(auditLogs)
    .where(eq(auditLogs.workspaceId, params.workspaceId))
    .orderBy(desc(auditLogs.id))
    .limit(1);

  const prevHash = previous[0]?.entryHash ?? GENESIS_AUDIT_HASH;
  const detailsJson = JSON.stringify(params.details);
  const entryHash = computeAuditEntryHash({
    workspaceId: params.workspaceId,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    detailsJson,
    prevHash,
  });

  const [created] = await tx
    .insert(auditLogs)
    .values({
      workspaceId: params.workspaceId,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      detailsJson,
      prevHash,
      entryHash,
    })
    .returning();

  return created;
}

export async function createWorkspace(params: {
  ownerUser: { id: number; email: string; fullName: string };
  name: string;
  operatorType: 'commercial_operator' | 'company_operated';
  defaultCurrency: 'ETB' | 'USD' | 'EUR' | 'GBP';
  contactEmail?: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const baseSlug = params.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'operator';
      const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

      const [ws] = await tx
        .insert(workspaces)
        .values({
          name: params.name.trim(),
          slug,
          operatorType: params.operatorType,
          defaultCurrency: params.defaultCurrency,
          ownerUserId: params.ownerUser.id,
          contactEmail: (params.contactEmail || params.ownerUser.email).trim(),
        })
        .returning();

      const [member] = await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: ws.id,
          userId: params.ownerUser.id,
          email: params.ownerUser.email,
          fullName: params.ownerUser.fullName || params.ownerUser.email.split('@')[0],
          role: 'owner',
          status: 'approved',
        })
        .returning();

      await tx.insert(memberWallets).values({
        workspaceId: ws.id,
        workspaceMemberId: member.id,
        currency: params.defaultCurrency,
        balanceMinor: 0,
      });

      await appendAuditLog(tx, {
        workspaceId: ws.id,
        actorUserId: params.ownerUser.id,
        actorEmail: params.ownerUser.email,
        actorRole: 'owner',
        action: 'WORKSPACE_CREATED',
        entityType: 'workspace',
        entityId: String(ws.id),
        details: {
          name: ws.name,
          operatorType: ws.operatorType,
          defaultCurrency: ws.defaultCurrency,
        },
      });

      return { workspace: ws, member };
    });
  } catch (error) {
    throw dbError('Failed to create workspace:', error);
  }
}

export async function getWorkspaceMemberContext(workspaceId: number, userId: number) {
  try {
    const rows = await db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch workspace membership:', error);
  }
}

export async function createSavingsGroup(params: {
  workspaceId: number;
  actor: { userId: number; email: string; role: string };
  name: string;
  nameAm?: string;
  model: 'equb' | 'chit_fund' | 'susu';
  cadence: 'daily' | 'weekly' | 'monthly';
  currency: 'ETB' | 'USD' | 'EUR' | 'GBP';
  contributionMinor: number;
  platformFeeType: 'fixed' | 'percentage';
  platformFeeValue: number;
  managementFeeType: 'fixed' | 'percentage';
  managementFeeValue: number;
  payoutMode: 'automatic' | 'manual';
  maxMembers: number;
  totalRounds: number;
}) {
  try {
    // Validate fee math upfront before persisting
    computeContributionBreakdown(
      params.contributionMinor,
      { type: params.platformFeeType, value: params.platformFeeValue },
      { type: params.managementFeeType, value: params.managementFeeValue },
    );

    return await db.transaction(async (tx) => {
      const [group] = await tx
        .insert(savingsGroups)
        .values({
          workspaceId: params.workspaceId,
          name: params.name.trim(),
          nameAm: (params.nameAm || '').trim(),
          model: params.model,
          cadence: params.cadence,
          currency: params.currency,
          contributionMinor: params.contributionMinor,
          platformFeeType: params.platformFeeType,
          platformFeeValue: params.platformFeeValue,
          managementFeeType: params.managementFeeType,
          managementFeeValue: params.managementFeeValue,
          payoutMode: params.payoutMode,
          maxMembers: params.maxMembers,
          totalRounds: params.totalRounds,
        })
        .returning();

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'GROUP_CREATED',
        entityType: 'savings_group',
        entityId: String(group.id),
        details: {
          name: group.name,
          model: group.model,
          cadence: group.cadence,
          currency: group.currency,
          contributionMinor: group.contributionMinor,
          platformFeeType: group.platformFeeType,
          platformFeeValue: group.platformFeeValue,
          managementFeeType: group.managementFeeType,
          managementFeeValue: group.managementFeeValue,
          payoutMode: group.payoutMode,
        },
      });

      return group;
    });
  } catch (error) {
    throw dbError('Failed to create savings group:', error);
  }
}

export async function addOrRegisterWorkspaceMember(params: {
  workspaceId: number;
  actor: { userId: number; email: string; role: string };
  email: string;
  fullName: string;
  phone?: string;
  role: 'owner' | 'admin' | 'treasurer' | 'member' | 'auditor';
  status: 'pending' | 'approved';
  initialDepositMinor?: number;
  currency?: string;
}) {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    return await db.transaction(async (tx) => {
      const existingUsers = await tx
        .select({ id: users.id })
        .from(users)
        .where(ilike(users.email, normalizedEmail))
        .limit(1);

      const linkedUserId = existingUsers[0]?.id ?? null;

      const [member] = await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: params.workspaceId,
          userId: linkedUserId,
          email: normalizedEmail,
          fullName: params.fullName.trim(),
          phone: (params.phone || '').trim(),
          role: params.role,
          status: params.status,
        })
        .onConflictDoUpdate({
          target: [workspaceMembers.workspaceId, workspaceMembers.email],
          set: {
            fullName: params.fullName.trim(),
            phone: (params.phone || '').trim(),
            role: params.role,
            status: params.status,
            ...(linkedUserId ? { userId: linkedUserId } : {}),
          },
        })
        .returning();

      const wsRows = await tx
        .select({ defaultCurrency: workspaces.defaultCurrency })
        .from(workspaces)
        .where(eq(workspaces.id, params.workspaceId))
        .limit(1);
      const walletCurrency = params.currency || wsRows[0]?.defaultCurrency || 'ETB';
      const depositMinor = Math.max(0, params.initialDepositMinor ?? 0);

      await tx
        .insert(memberWallets)
        .values({
          workspaceId: params.workspaceId,
          workspaceMemberId: member.id,
          currency: walletCurrency,
          balanceMinor: depositMinor,
        })
        .onConflictDoUpdate({
          target: [memberWallets.workspaceMemberId, memberWallets.currency],
          set: {
            balanceMinor: sql`${memberWallets.balanceMinor} + ${depositMinor}`,
            updatedAt: new Date(),
          },
        });

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'MEMBER_REGISTERED',
        entityType: 'workspace_member',
        entityId: String(member.id),
        details: {
          memberEmail: member.email,
          role: member.role,
          status: member.status,
          initialDepositMinor: depositMinor,
        },
      });

      return member;
    });
  } catch (error) {
    throw dbError('Failed to register workspace member:', error);
  }
}

export async function updateWorkspaceMemberStatusOrRole(params: {
  workspaceId: number;
  memberId: number;
  actor: { userId: number; email: string; role: string };
  status?: 'approved' | 'pending' | 'suspended' | 'removed';
  role?: 'admin' | 'treasurer' | 'member' | 'auditor';
}) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.id, params.memberId),
            eq(workspaceMembers.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!existing[0]) {
        throw new DomainError('Member not found in workspace.', 404);
      }

      if (existing[0].role === 'owner' && params.role) {
        throw new DomainError('Cannot downgrade workspace owner role.', 400);
      }

      const [updated] = await tx
        .update(workspaceMembers)
        .set({
          ...(params.status ? { status: params.status } : {}),
          ...(params.role ? { role: params.role } : {}),
        })
        .where(eq(workspaceMembers.id, params.memberId))
        .returning();

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: params.status === 'removed' ? 'MEMBER_REMOVED' : 'MEMBER_UPDATED',
        entityType: 'workspace_member',
        entityId: String(updated.id),
        details: {
          memberEmail: updated.email,
          newStatus: updated.status,
          newRole: updated.role,
        },
      });

      return updated;
    });
  } catch (error) {
    throw dbError('Failed to update member:', error);
  }
}

export async function enrollMemberInGroup(params: {
  workspaceId: number;
  groupId: number;
  workspaceMemberId: number;
  status: 'pending' | 'approved';
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [group] = await tx
        .select()
        .from(savingsGroups)
        .where(
          and(
            eq(savingsGroups.id, params.groupId),
            eq(savingsGroups.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!group) {
        throw new DomainError('Savings group not found.', 404);
      }

      const [member] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.id, params.workspaceMemberId),
            eq(workspaceMembers.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!member) {
        throw new DomainError('Member not found in workspace.', 404);
      }

      const activeCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(groupMemberships)
        .where(
          and(
            eq(groupMemberships.groupId, params.groupId),
            eq(groupMemberships.status, 'approved'),
          ),
        );

      if (params.status === 'approved' && (activeCountRows[0]?.count ?? 0) >= group.maxMembers) {
        throw new DomainError('Group has reached its maximum member capacity.', 400);
      }

      const [membership] = await tx
        .insert(groupMemberships)
        .values({
          workspaceId: params.workspaceId,
          groupId: params.groupId,
          workspaceMemberId: params.workspaceMemberId,
          status: params.status,
        })
        .onConflictDoUpdate({
          target: [groupMemberships.groupId, groupMemberships.workspaceMemberId],
          set: { status: params.status, leftAt: null },
        })
        .returning();

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: params.status === 'approved' ? 'GROUP_MEMBER_APPROVED' : 'GROUP_MEMBER_APPLIED',
        entityType: 'group_membership',
        entityId: String(membership.id),
        details: {
          groupId: params.groupId,
          groupName: group.name,
          memberName: member.fullName,
          status: params.status,
        },
      });

      return membership;
    });
  } catch (error) {
    throw dbError('Failed to enroll member in group:', error);
  }
}

export async function topUpMemberWallet(params: {
  workspaceId: number;
  workspaceMemberId: number;
  currency: string;
  amountMinor: number;
  actor: { userId: number; email: string; role: string };
}) {
  try {
    if (!Number.isInteger(params.amountMinor) || params.amountMinor <= 0) {
      throw new DomainError('Top-up amount must be a positive integer.', 400);
    }
    return await db.transaction(async (tx) => {
      const [wallet] = await tx
        .insert(memberWallets)
        .values({
          workspaceId: params.workspaceId,
          workspaceMemberId: params.workspaceMemberId,
          currency: params.currency,
          balanceMinor: params.amountMinor,
        })
        .onConflictDoUpdate({
          target: [memberWallets.workspaceMemberId, memberWallets.currency],
          set: {
            balanceMinor: sql`${memberWallets.balanceMinor} + ${params.amountMinor}`,
            updatedAt: new Date(),
          },
        })
        .returning();

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'WALLET_DEPOSIT',
        entityType: 'member_wallet',
        entityId: String(wallet.id),
        details: {
          workspaceMemberId: params.workspaceMemberId,
          currency: params.currency,
          amountMinor: params.amountMinor,
          newBalanceMinor: wallet.balanceMinor,
        },
      });

      return wallet;
    });
  } catch (error) {
    throw dbError('Failed to top up wallet:', error);
  }
}

async function finalizeConfirmedContributionTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  params: {
    contribution: typeof contributions.$inferSelect;
    group: typeof savingsGroups.$inferSelect;
    member: typeof workspaceMembers.$inferSelect;
    workspaceName: string;
    verifierUserId: number;
  },
) {
  const [updated] = await tx
    .update(contributions)
    .set({
      status: 'confirmed',
      verifiedByUserId: params.verifierUserId,
      verifiedAt: new Date(),
    })
    .where(eq(contributions.id, params.contribution.id))
    .returning();

  await tx
    .update(savingsGroups)
    .set({
      poolBalanceMinor: sql`${savingsGroups.poolBalanceMinor} + ${params.contribution.netGroupFundMinor}`,
    })
    .where(eq(savingsGroups.id, params.group.id));

  await tx
    .update(groupMemberships)
    .set({
      totalContributedNetMinor: sql`${groupMemberships.totalContributedNetMinor} + ${params.contribution.netGroupFundMinor}`,
    })
    .where(eq(groupMemberships.id, params.contribution.membershipId));

  const receiptNumber = `RCP-${params.group.workspaceId}-${params.contribution.id}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  const dispatch = await dispatchPaymentReceiptEmail({
    receiptNumber,
    workspaceName: params.workspaceName,
    groupName: params.group.name,
    recipientEmail: params.member.email,
    recipientName: params.member.fullName,
    currency: params.contribution.currency,
    grossAmountMinor: params.contribution.grossAmountMinor,
    platformFeeMinor: params.contribution.platformFeeMinor,
    managementFeeMinor: params.contribution.managementFeeMinor,
    netGroupFundMinor: params.contribution.netGroupFundMinor,
    roundNumber: params.contribution.roundNumber,
    paymentMethod: params.contribution.paymentMethod,
  });

  const [receipt] = await tx
    .insert(receipts)
    .values({
      workspaceId: params.group.workspaceId,
      contributionId: params.contribution.id,
      receiptNumber,
      recipientEmail: params.member.email,
      recipientName: params.member.fullName,
      currency: params.contribution.currency,
      grossAmountMinor: params.contribution.grossAmountMinor,
      platformFeeMinor: params.contribution.platformFeeMinor,
      managementFeeMinor: params.contribution.managementFeeMinor,
      netGroupFundMinor: params.contribution.netGroupFundMinor,
      deliveryStatus: dispatch.deliveryStatus,
      deliveryNote: dispatch.deliveryNote,
    })
    .returning();

  return { contribution: updated, receipt };
}

export async function submitContribution(params: {
  workspaceId: number;
  groupId: number;
  workspaceMemberId: number;
  paymentMethod: 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer';
  externalReference?: string;
  notes?: string;
  autoConfirmIfAllowed: boolean;
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [ws] = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, params.workspaceId))
        .limit(1);

      const [group] = await tx
        .select()
        .from(savingsGroups)
        .where(
          and(
            eq(savingsGroups.id, params.groupId),
            eq(savingsGroups.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);
      if (!group) throw new DomainError('Savings group not found.', 404);
      if (group.status !== 'active') throw new DomainError('Group is not active.', 400);

      const [member] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.id, params.workspaceMemberId),
            eq(workspaceMembers.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);
      if (!member) throw new DomainError('Member not found.', 404);

      const [membership] = await tx
        .select()
        .from(groupMemberships)
        .where(
          and(
            eq(groupMemberships.groupId, params.groupId),
            eq(groupMemberships.workspaceMemberId, params.workspaceMemberId),
            eq(groupMemberships.status, 'approved'),
          ),
        )
        .limit(1);
      if (!membership) {
        throw new DomainError('Member is not an approved active participant of this group.', 400);
      }

      const platformFee: FeeConfig = {
        type: group.platformFeeType as 'fixed' | 'percentage',
        value: group.platformFeeValue,
      };
      const managementFee: FeeConfig = {
        type: group.managementFeeType as 'fixed' | 'percentage',
        value: group.managementFeeValue,
      };
      const breakdown = computeContributionBreakdown(
        group.contributionMinor,
        platformFee,
        managementFee,
      );

      // If paying from platform_deposit, verify and debit wallet atomically
      if (params.paymentMethod === 'platform_deposit') {
        const [wallet] = await tx
          .select()
          .from(memberWallets)
          .where(
            and(
              eq(memberWallets.workspaceMemberId, member.id),
              eq(memberWallets.currency, group.currency),
            ),
          )
          .limit(1);

        const available = wallet?.balanceMinor ?? 0;
        if (available < breakdown.grossAmountMinor) {
          throw new DomainError(
            'Insufficient platform deposit balance for this contribution.',
            400,
          );
        }

        await tx
          .update(memberWallets)
          .set({
            balanceMinor: sql`${memberWallets.balanceMinor} - ${breakdown.grossAmountMinor}`,
            updatedAt: new Date(),
          })
          .where(eq(memberWallets.id, wallet!.id));
      }

      const [inserted] = await tx
        .insert(contributions)
        .values({
          workspaceId: params.workspaceId,
          groupId: group.id,
          membershipId: membership.id,
          workspaceMemberId: member.id,
          roundNumber: group.currentRound,
          currency: group.currency,
          grossAmountMinor: breakdown.grossAmountMinor,
          platformFeeMinor: breakdown.platformFeeMinor,
          managementFeeMinor: breakdown.managementFeeMinor,
          netGroupFundMinor: breakdown.netGroupFundMinor,
          paymentMethod: params.paymentMethod,
          externalReference: (params.externalReference || '').trim(),
          status: 'pending_verification',
          notes: (params.notes || '').trim(),
        })
        .returning();

      const shouldAutoConfirm =
        params.paymentMethod === 'platform_deposit' || params.autoConfirmIfAllowed;

      let finalContribution = inserted;
      let receipt = null;

      if (shouldAutoConfirm) {
        const finalized = await finalizeConfirmedContributionTx(tx, {
          contribution: inserted,
          group,
          member,
          workspaceName: ws?.name || 'Adera Ledger',
          verifierUserId: params.actor.userId,
        });
        finalContribution = finalized.contribution;
        receipt = finalized.receipt;
      }

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: shouldAutoConfirm ? 'CONTRIBUTION_CONFIRMED' : 'CONTRIBUTION_SUBMITTED',
        entityType: 'contribution',
        entityId: String(finalContribution.id),
        details: {
          groupId: group.id,
          roundNumber: group.currentRound,
          memberEmail: member.email,
          paymentMethod: params.paymentMethod,
          grossAmountMinor: breakdown.grossAmountMinor,
          platformFeeMinor: breakdown.platformFeeMinor,
          managementFeeMinor: breakdown.managementFeeMinor,
          netGroupFundMinor: breakdown.netGroupFundMinor,
          receiptNumber: receipt?.receiptNumber ?? null,
        },
      });

      return { contribution: finalContribution, receipt };
    });
  } catch (error) {
    throw dbError('Failed to submit contribution:', error);
  }
}

export async function verifyPendingContribution(params: {
  workspaceId: number;
  contributionId: number;
  decision: 'confirm' | 'reject';
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [contrib] = await tx
        .select()
        .from(contributions)
        .where(
          and(
            eq(contributions.id, params.contributionId),
            eq(contributions.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!contrib) throw new DomainError('Contribution not found.', 404);
      if (contrib.status !== 'pending_verification') {
        throw new DomainError('Contribution has already been processed.', 400);
      }

      if (params.decision === 'reject') {
        const [rejected] = await tx
          .update(contributions)
          .set({
            status: 'rejected',
            verifiedByUserId: params.actor.userId,
            verifiedAt: new Date(),
          })
          .where(eq(contributions.id, contrib.id))
          .returning();

        await appendAuditLog(tx, {
          workspaceId: params.workspaceId,
          actorUserId: params.actor.userId,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          action: 'CONTRIBUTION_REJECTED',
          entityType: 'contribution',
          entityId: String(contrib.id),
          details: { groupId: contrib.groupId, grossAmountMinor: contrib.grossAmountMinor },
        });

        return { contribution: rejected, receipt: null };
      }

      const [group] = await tx
        .select()
        .from(savingsGroups)
        .where(eq(savingsGroups.id, contrib.groupId))
        .limit(1);
      const [member] = await tx
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.id, contrib.workspaceMemberId))
        .limit(1);
      const [ws] = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, params.workspaceId))
        .limit(1);

      if (!group || !member) throw new DomainError('Associated group or member missing.', 404);

      const finalized = await finalizeConfirmedContributionTx(tx, {
        contribution: contrib,
        group,
        member,
        workspaceName: ws?.name || 'Adera Ledger',
        verifierUserId: params.actor.userId,
      });

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'CONTRIBUTION_CONFIRMED',
        entityType: 'contribution',
        entityId: String(contrib.id),
        details: {
          groupId: contrib.groupId,
          memberEmail: member.email,
          receiptNumber: finalized.receipt.receiptNumber,
        },
      });

      return finalized;
    });
  } catch (error) {
    throw dbError('Failed to verify contribution:', error);
  }
}

export async function runGroupDraw(params: {
  workspaceId: number;
  groupId: number;
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [group] = await tx
        .select()
        .from(savingsGroups)
        .where(
          and(
            eq(savingsGroups.id, params.groupId),
            eq(savingsGroups.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!group) throw new DomainError('Savings group not found.', 404);
      if (group.status !== 'active') throw new DomainError('Savings group is not active.', 400);
      if (group.poolBalanceMinor <= 0) {
        throw new DomainError(
          'Available group pool balance must be greater than zero before running a draw.',
          400,
        );
      }

      const eligibleRows = await tx
        .select({
          membershipId: groupMemberships.id,
          memberId: workspaceMembers.id,
          fullName: workspaceMembers.fullName,
        })
        .from(groupMemberships)
        .innerJoin(
          workspaceMembers,
          eq(groupMemberships.workspaceMemberId, workspaceMembers.id),
        )
        .where(
          and(
            eq(groupMemberships.groupId, group.id),
            eq(groupMemberships.status, 'approved'),
            eq(groupMemberships.hasWonCurrentCycle, false),
          ),
        );

      if (eligibleRows.length === 0) {
        throw new DomainError('No eligible members remaining for a draw in this cycle.', 400);
      }

      const outcome = conductCryptographicDraw(group.id, group.currentRound, eligibleRows);
      const potAmountMinor = group.poolBalanceMinor;

      const [drawRecord] = await tx
        .insert(draws)
        .values({
          workspaceId: params.workspaceId,
          groupId: group.id,
          roundNumber: group.currentRound,
          winnerMembershipId: outcome.winner.membershipId,
          winnerMemberId: outcome.winner.memberId,
          winnerName: outcome.winner.fullName,
          potAmountMinor,
          currency: group.currency,
          eligibleSnapshotJson: JSON.stringify(outcome.eligibleSnapshot),
          selectedIndex: outcome.selectedIndex,
          entropyHex: outcome.entropyHex,
          verificationDigest: outcome.verificationDigest,
          conductedByUserId: params.actor.userId,
        })
        .returning();

      await tx
        .update(groupMemberships)
        .set({ hasWonCurrentCycle: true })
        .where(eq(groupMemberships.id, outcome.winner.membershipId));

      const isAuto = group.payoutMode === 'automatic';
      const [payout] = await tx
        .insert(payouts)
        .values({
          workspaceId: params.workspaceId,
          groupId: group.id,
          drawId: drawRecord.id,
          membershipId: outcome.winner.membershipId,
          workspaceMemberId: outcome.winner.memberId,
          currency: group.currency,
          amountMinor: potAmountMinor,
          payoutMode: group.payoutMode,
          disbursementMethod: 'platform_deposit',
          status: isAuto ? 'completed' : 'pending',
          disbursementReference: isAuto ? `AUTO-DRAW-${drawRecord.id}` : '',
          approvedByUserId: isAuto ? params.actor.userId : null,
          disbursedAt: isAuto ? new Date() : null,
        })
        .returning();

      if (isAuto) {
        // Credit winner wallet and clear pool balance immediately
        await tx
          .insert(memberWallets)
          .values({
            workspaceId: params.workspaceId,
            workspaceMemberId: outcome.winner.memberId,
            currency: group.currency,
            balanceMinor: potAmountMinor,
          })
          .onConflictDoUpdate({
            target: [memberWallets.workspaceMemberId, memberWallets.currency],
            set: {
              balanceMinor: sql`${memberWallets.balanceMinor} + ${potAmountMinor}`,
              updatedAt: new Date(),
            },
          });

        await tx
          .update(groupMemberships)
          .set({
            totalPayoutReceivedMinor: sql`${groupMemberships.totalPayoutReceivedMinor} + ${potAmountMinor}`,
          })
          .where(eq(groupMemberships.id, outcome.winner.membershipId));

        await tx
          .update(savingsGroups)
          .set({
            poolBalanceMinor: 0,
            currentRound:
              group.currentRound < group.totalRounds ? group.currentRound + 1 : group.currentRound,
            status: group.currentRound >= group.totalRounds ? 'completed' : 'active',
          })
          .where(eq(savingsGroups.id, group.id));
      } else {
        // Reserve pool on pending manual payout; advance round
        await tx
          .update(savingsGroups)
          .set({
            poolBalanceMinor: 0,
            currentRound:
              group.currentRound < group.totalRounds ? group.currentRound + 1 : group.currentRound,
            status: group.currentRound >= group.totalRounds ? 'completed' : 'active',
          })
          .where(eq(savingsGroups.id, group.id));
      }

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: isAuto ? 'DRAW_AND_AUTO_PAYOUT' : 'DRAW_CONDUCTED_MANUAL_PAYOUT_QUEUED',
        entityType: 'draw',
        entityId: String(drawRecord.id),
        details: {
          groupId: group.id,
          roundNumber: drawRecord.roundNumber,
          winnerName: drawRecord.winnerName,
          potAmountMinor,
          verificationDigest: drawRecord.verificationDigest,
          payoutId: payout.id,
        },
      });

      return { draw: drawRecord, payout };
    });
  } catch (error) {
    throw dbError('Failed to execute cryptographic draw:', error);
  }
}

export async function disburseManualPayout(params: {
  workspaceId: number;
  payoutId: number;
  disbursementMethod: 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer';
  disbursementReference?: string;
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [payout] = await tx
        .select()
        .from(payouts)
        .where(and(eq(payouts.id, params.payoutId), eq(payouts.workspaceId, params.workspaceId)))
        .limit(1);

      if (!payout) throw new DomainError('Payout record not found.', 404);
      if (payout.status !== 'pending') {
        throw new DomainError('Only pending payouts can be disbursed.', 400);
      }

      const [updated] = await tx
        .update(payouts)
        .set({
          status: 'completed',
          disbursementMethod: params.disbursementMethod,
          disbursementReference: (params.disbursementReference || `PAYOUT-${payout.id}`).trim(),
          approvedByUserId: params.actor.userId,
          disbursedAt: new Date(),
        })
        .where(eq(payouts.id, payout.id))
        .returning();

      if (params.disbursementMethod === 'platform_deposit') {
        await tx
          .insert(memberWallets)
          .values({
            workspaceId: params.workspaceId,
            workspaceMemberId: payout.workspaceMemberId,
            currency: payout.currency,
            balanceMinor: payout.amountMinor,
          })
          .onConflictDoUpdate({
            target: [memberWallets.workspaceMemberId, memberWallets.currency],
            set: {
              balanceMinor: sql`${memberWallets.balanceMinor} + ${payout.amountMinor}`,
              updatedAt: new Date(),
            },
          });
      }

      await tx
        .update(groupMemberships)
        .set({
          totalPayoutReceivedMinor: sql`${groupMemberships.totalPayoutReceivedMinor} + ${payout.amountMinor}`,
        })
        .where(eq(groupMemberships.id, payout.membershipId));

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'PAYOUT_DISBURSED',
        entityType: 'payout',
        entityId: String(payout.id),
        details: {
          groupId: payout.groupId,
          amountMinor: payout.amountMinor,
          disbursementMethod: params.disbursementMethod,
          disbursementReference: updated.disbursementReference,
        },
      });

      return updated;
    });
  } catch (error) {
    throw dbError('Failed to disburse payout:', error);
  }
}

export async function leaveOrRemoveWithRefund(params: {
  workspaceId: number;
  membershipId: number;
  exitType: 'left' | 'removed';
  penaltyMinor: number;
  reason: string;
  disbursementMethod: 'platform_deposit' | 'telebirr' | 'cash';
  actor: { userId: number; email: string; role: string };
}) {
  try {
    return await db.transaction(async (tx) => {
      const [membership] = await tx
        .select()
        .from(groupMemberships)
        .where(
          and(
            eq(groupMemberships.id, params.membershipId),
            eq(groupMemberships.workspaceId, params.workspaceId),
          ),
        )
        .limit(1);

      if (!membership) throw new DomainError('Group membership not found.', 404);
      if (membership.status === 'left' || membership.status === 'removed') {
        throw new DomainError('Member has already exited this group.', 400);
      }

      const [group] = await tx
        .select()
        .from(savingsGroups)
        .where(eq(savingsGroups.id, membership.groupId))
        .limit(1);
      if (!group) throw new DomainError('Group not found.', 404);

      const calc = computeEligibleRefund(
        membership.totalContributedNetMinor,
        membership.totalPayoutReceivedMinor,
        params.penaltyMinor,
      );

      if (calc.netRefundMinor > group.poolBalanceMinor) {
        throw new DomainError(
          'Insufficient available pool funds to disburse full refund immediately; settle round contributions first.',
          400,
        );
      }

      await tx
        .update(groupMemberships)
        .set({
          status: params.exitType,
          leftAt: new Date(),
        })
        .where(eq(groupMemberships.id, membership.id));

      if (calc.netRefundMinor > 0) {
        await tx
          .update(savingsGroups)
          .set({
            poolBalanceMinor: sql`${savingsGroups.poolBalanceMinor} - ${calc.netRefundMinor}`,
          })
          .where(eq(savingsGroups.id, group.id));

        if (params.disbursementMethod === 'platform_deposit') {
          await tx
            .insert(memberWallets)
            .values({
              workspaceId: params.workspaceId,
              workspaceMemberId: membership.workspaceMemberId,
              currency: group.currency,
              balanceMinor: calc.netRefundMinor,
            })
            .onConflictDoUpdate({
              target: [memberWallets.workspaceMemberId, memberWallets.currency],
              set: {
                balanceMinor: sql`${memberWallets.balanceMinor} + ${calc.netRefundMinor}`,
                updatedAt: new Date(),
              },
            });
        }
      }

      const [refund] = await tx
        .insert(refunds)
        .values({
          workspaceId: params.workspaceId,
          groupId: group.id,
          membershipId: membership.id,
          workspaceMemberId: membership.workspaceMemberId,
          currency: group.currency,
          eligibleRefundMinor: calc.eligibleRefundMinor,
          penaltyMinor: calc.penaltyMinor,
          netRefundMinor: calc.netRefundMinor,
          reason: params.reason.trim() || `Member ${params.exitType}`,
          disbursementMethod: params.disbursementMethod,
          status: 'completed',
          processedByUserId: params.actor.userId,
        })
        .returning();

      await appendAuditLog(tx, {
        workspaceId: params.workspaceId,
        actorUserId: params.actor.userId,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: params.exitType === 'removed' ? 'MEMBER_REMOVED_REFUNDED' : 'MEMBER_LEFT_REFUNDED',
        entityType: 'refund',
        entityId: String(refund.id),
        details: {
          groupId: group.id,
          membershipId: membership.id,
          eligibleRefundMinor: calc.eligibleRefundMinor,
          penaltyMinor: calc.penaltyMinor,
          netRefundMinor: calc.netRefundMinor,
          reason: refund.reason,
        },
      });

      return refund;
    });
  } catch (error) {
    throw dbError('Failed to process member exit and refund:', error);
  }
}

export async function getWorkspaceOverview(workspaceId: number, currentMemberId: number, role: string) {
  try {
    const [wsRows, groupsRows, membersRows, walletsRows, membershipsRows, contribRows, receiptsRows, drawsRows, payoutsRows, refundsRows, auditRows, backupRows] =
      await Promise.all([
        db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1),
        db.select().from(savingsGroups).where(eq(savingsGroups.workspaceId, workspaceId)).orderBy(desc(savingsGroups.id)),
        db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId)).orderBy(desc(workspaceMembers.id)),
        db.select().from(memberWallets).where(eq(memberWallets.workspaceId, workspaceId)),
        db.select().from(groupMemberships).where(eq(groupMemberships.workspaceId, workspaceId)),
        db.select().from(contributions).where(eq(contributions.workspaceId, workspaceId)).orderBy(desc(contributions.id)),
        db.select().from(receipts).where(eq(receipts.workspaceId, workspaceId)).orderBy(desc(receipts.id)),
        db.select().from(draws).where(eq(draws.workspaceId, workspaceId)).orderBy(desc(draws.id)),
        db.select().from(payouts).where(eq(payouts.workspaceId, workspaceId)).orderBy(desc(payouts.id)),
        db.select().from(refunds).where(eq(refunds.workspaceId, workspaceId)).orderBy(desc(refunds.id)),
        db.select().from(auditLogs).where(eq(auditLogs.workspaceId, workspaceId)).orderBy(desc(auditLogs.id)).limit(150),
        db.select().from(backupRuns).orderBy(desc(backupRuns.id)).limit(20),
      ]);

    const workspace = wsRows[0];
    if (!workspace) throw new DomainError('Workspace not found.', 404);

    // Aggregate metrics
    const confirmedContribs = contribRows.filter((c) => c.status === 'confirmed');
    const totalContributionsGrossMinor = confirmedContribs.reduce((s, c) => s + c.grossAmountMinor, 0);
    const totalPlatformFeesMinor = confirmedContribs.reduce((s, c) => s + c.platformFeeMinor, 0);
    const totalManagementFeesMinor = confirmedContribs.reduce((s, c) => s + c.managementFeeMinor, 0);
    const availableGroupFundsMinor = groupsRows.reduce((s, g) => s + g.poolBalanceMinor, 0);

    let outstandingContributionsMinor = 0;
    const groupPerformance = groupsRows.map((g) => {
      const gMemberships = membershipsRows.filter((m) => m.groupId === g.id);
      const approvedMembers = gMemberships.filter((m) => m.status === 'approved');
      const gContribs = confirmedContribs.filter((c) => c.groupId === g.id);
      const currentRoundPaidIds = new Set(
        gContribs.filter((c) => c.roundNumber === g.currentRound).map((c) => c.workspaceMemberId),
      );
      const unpaidInRound =
        g.status === 'active'
          ? approvedMembers.filter((m) => !currentRoundPaidIds.has(m.workspaceMemberId)).length
          : 0;
      const groupOutstandingMinor = unpaidInRound * g.contributionMinor;
      outstandingContributionsMinor += groupOutstandingMinor;

      const gPayouts = payoutsRows.filter((p) => p.groupId === g.id);
      const gRefunds = refundsRows.filter((r) => r.groupId === g.id);

      return {
        id: g.id,
        name: g.name,
        nameAm: g.nameAm,
        model: g.model,
        cadence: g.cadence,
        currency: g.currency,
        contributionMinor: g.contributionMinor,
        platformFeeType: g.platformFeeType,
        platformFeeValue: g.platformFeeValue,
        managementFeeType: g.managementFeeType,
        managementFeeValue: g.managementFeeValue,
        payoutMode: g.payoutMode,
        currentRound: g.currentRound,
        totalRounds: g.totalRounds,
        maxMembers: g.maxMembers,
        status: g.status,
        poolBalanceMinor: g.poolBalanceMinor,
        activeMemberCount: approvedMembers.length,
        eligibleForDrawCount: approvedMembers.filter((m) => !m.hasWonCurrentCycle).length,
        totalGrossMinor: gContribs.reduce((s, c) => s + c.grossAmountMinor, 0),
        totalPlatformFeeMinor: gContribs.reduce((s, c) => s + c.platformFeeMinor, 0),
        totalManagementFeeMinor: gContribs.reduce((s, c) => s + c.managementFeeMinor, 0),
        outstandingMinor: groupOutstandingMinor,
        completedPayoutsMinor: gPayouts
          .filter((p) => p.status === 'completed')
          .reduce((s, p) => s + p.amountMinor, 0),
        pendingPayoutsMinor: gPayouts
          .filter((p) => p.status === 'pending')
          .reduce((s, p) => s + p.amountMinor, 0),
        refundsMinor: gRefunds.reduce((s, r) => s + r.netRefundMinor, 0),
      };
    });

    const activeMembersCount = membersRows.filter((m) => m.status === 'approved').length;
    const completedPayouts = payoutsRows.filter((p) => p.status === 'completed');
    const pendingPayouts = payoutsRows.filter((p) => p.status === 'pending');
    const cancelledMembershipsCount = membershipsRows.filter(
      (m) => m.status === 'left' || m.status === 'removed',
    ).length;

    const auditVerification = verifyAuditChain(auditRows);
    const verifiedDraws = drawsRows.map((d) => ({
      ...d,
      digestVerified: verifyDrawRecord({
        groupId: d.groupId,
        roundNumber: d.roundNumber,
        eligibleSnapshotJson: d.eligibleSnapshotJson,
        selectedIndex: d.selectedIndex,
        winnerMembershipId: d.winnerMembershipId,
        entropyHex: d.entropyHex,
        verificationDigest: d.verificationDigest,
      }),
    }));

    const isStaff = role !== 'member';

    return {
      workspace,
      currentMemberId,
      role,
      metrics: {
        totalContributionsGrossMinor,
        totalPlatformFeesMinor,
        totalManagementFeesMinor,
        availableGroupFundsMinor,
        outstandingContributionsMinor,
        activeMembersCount,
        completedPayoutsCount: completedPayouts.length,
        completedPayoutsMinor: completedPayouts.reduce((s, p) => s + p.amountMinor, 0),
        pendingPayoutsCount: pendingPayouts.length,
        pendingPayoutsMinor: pendingPayouts.reduce((s, p) => s + p.amountMinor, 0),
        refundsCount: refundsRows.length,
        refundsTotalMinor: refundsRows.reduce((s, r) => s + r.netRefundMinor, 0),
        cancelledMembershipsCount,
      },
      groupPerformance,
      members: isStaff
        ? membersRows
        : membersRows.filter((m) => m.id === currentMemberId),
      wallets: isStaff
        ? walletsRows
        : walletsRows.filter((w) => w.workspaceMemberId === currentMemberId),
      memberships: isStaff
        ? membershipsRows
        : membershipsRows.filter((m) => m.workspaceMemberId === currentMemberId),
      contributions: isStaff
        ? contribRows
        : contribRows.filter((c) => c.workspaceMemberId === currentMemberId),
      receipts: isStaff
        ? receiptsRows
        : receiptsRows.filter((r) => {
            const c = contribRows.find((ci) => ci.id === r.contributionId);
            return c?.workspaceMemberId === currentMemberId;
          }),
      draws: verifiedDraws,
      payouts: isStaff
        ? payoutsRows
        : payoutsRows.filter((p) => p.workspaceMemberId === currentMemberId),
      refunds: isStaff
        ? refundsRows
        : refundsRows.filter((r) => r.workspaceMemberId === currentMemberId),
      auditLogs: isStaff ? auditRows : [],
      auditChainValid: auditVerification.valid,
      backupRuns: isStaff ? backupRows : [],
    };
  } catch (error) {
    throw dbError('Failed to load workspace overview:', error);
  }
}

export function csvEscape(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportWorkspaceCsv(
  workspaceId: number,
  kind: 'payments' | 'fees' | 'draws' | 'audit',
): Promise<{ filename: string; content: string }> {
  try {
    if (kind === 'payments' || kind === 'fees') {
      const rows = await db
        .select({
          id: contributions.id,
          groupId: contributions.groupId,
          roundNumber: contributions.roundNumber,
          currency: contributions.currency,
          grossAmountMinor: contributions.grossAmountMinor,
          platformFeeMinor: contributions.platformFeeMinor,
          managementFeeMinor: contributions.managementFeeMinor,
          netGroupFundMinor: contributions.netGroupFundMinor,
          paymentMethod: contributions.paymentMethod,
          externalReference: contributions.externalReference,
          status: contributions.status,
          createdAt: contributions.createdAt,
        })
        .from(contributions)
        .where(eq(contributions.workspaceId, workspaceId))
        .orderBy(desc(contributions.id));

      const header = [
        'id',
        'group_id',
        'round_number',
        'currency',
        'gross_minor',
        'platform_fee_minor',
        'management_fee_minor',
        'net_group_fund_minor',
        'payment_method',
        'external_reference',
        'status',
        'created_at',
      ];
      const lines = [
        header.join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.groupId,
            r.roundNumber,
            r.currency,
            r.grossAmountMinor,
            r.platformFeeMinor,
            r.managementFeeMinor,
            r.netGroupFundMinor,
            r.paymentMethod,
            r.externalReference,
            r.status,
            r.createdAt.toISOString(),
          ]
            .map(csvEscape)
            .join(','),
        ),
      ];
      return {
        filename: `workspace-${workspaceId}-${kind}.csv`,
        content: lines.join('\n'),
      };
    }

    if (kind === 'draws') {
      const rows = await db
        .select()
        .from(draws)
        .where(eq(draws.workspaceId, workspaceId))
        .orderBy(desc(draws.id));
      const header = [
        'draw_id',
        'group_id',
        'round_number',
        'winner_name',
        'pot_amount_minor',
        'currency',
        'selected_index',
        'entropy_hex',
        'verification_digest',
        'conducted_at',
      ];
      const lines = [
        header.join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.groupId,
            r.roundNumber,
            r.winnerName,
            r.potAmountMinor,
            r.currency,
            r.selectedIndex,
            r.entropyHex,
            r.verificationDigest,
            r.conductedAt.toISOString(),
          ]
            .map(csvEscape)
            .join(','),
        ),
      ];
      return {
        filename: `workspace-${workspaceId}-draws.csv`,
        content: lines.join('\n'),
      };
    }

    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.workspaceId, workspaceId))
      .orderBy(desc(auditLogs.id));
    const header = [
      'id',
      'actor_email',
      'actor_role',
      'action',
      'entity_type',
      'entity_id',
      'prev_hash',
      'entry_hash',
      'created_at',
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.actorEmail,
          r.actorRole,
          r.action,
          r.entityType,
          r.entityId,
          r.prevHash,
          r.entryHash,
          r.createdAt.toISOString(),
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    return {
      filename: `workspace-${workspaceId}-audit.csv`,
      content: lines.join('\n'),
    };
  } catch (error) {
    throw dbError('Failed to export CSV:', error);
  }
}

export async function recordBackupRun(params: {
  backupId: string;
  jobType: 'nightly_backup' | 'weekly_restore' | 'monthly_cross_pg' | 'staging_drill';
  pgVersion: string;
  ciphertextSha256: string;
  manifestSignature: string;
  manifestPayloadJson: string;
  verified: boolean;
  notes: string;
}) {
  try {
    const [row] = await db
      .insert(backupRuns)
      .values(params)
      .onConflictDoUpdate({
        target: backupRuns.backupId,
        set: {
          verified: params.verified,
          notes: params.notes,
        },
      })
      .returning();
    return row;
  } catch (error) {
    throw dbError('Failed to record backup run:', error);
  }
}

export async function seedSampleCommercialData(params: {
  workspaceId: number;
  ownerMemberId: number;
  actor: { userId: number; email: string; role: string };
}) {
  try {
    // Check if groups already exist in this workspace
    const existingGroups = await db
      .select({ id: savingsGroups.id })
      .from(savingsGroups)
      .where(eq(savingsGroups.workspaceId, params.workspaceId))
      .limit(1);

    if (existingGroups.length > 0) {
      return { seeded: false, message: 'Workspace already contains savings groups.' };
    }

    // Create 3 representative groups: Equb (ETB), Susu (USD), Chit Fund (ETB)
    const equb = await createSavingsGroup({
      workspaceId: params.workspaceId,
      actor: params.actor,
      name: 'Merkato Traders Monthly Equb',
      nameAm: 'የመርካቶ ነጋዴዎች ወርሃዊ እቁብ',
      model: 'equb',
      cadence: 'monthly',
      currency: 'ETB',
      contributionMinor: 500000, // 5,000.00 ETB
      platformFeeType: 'percentage',
      platformFeeValue: 150, // 1.50%
      managementFeeType: 'fixed',
      managementFeeValue: 5000, // 50.00 ETB
      payoutMode: 'manual',
      maxMembers: 12,
      totalRounds: 12,
    });

    const susu = await createSavingsGroup({
      workspaceId: params.workspaceId,
      actor: params.actor,
      name: 'Diaspora Weekly Susu Pool',
      nameAm: 'የዲያስፖራ ሳምንታዊ ሱሱ ቁጠባ',
      model: 'susu',
      cadence: 'weekly',
      currency: 'USD',
      contributionMinor: 25000, // $250.00
      platformFeeType: 'percentage',
      platformFeeValue: 100, // 1.00%
      managementFeeType: 'percentage',
      managementFeeValue: 100, // 1.00%
      payoutMode: 'automatic',
      maxMembers: 10,
      totalRounds: 10,
    });

    // Add realistic team + members
    const m1 = await addOrRegisterWorkspaceMember({
      workspaceId: params.workspaceId,
      actor: params.actor,
      email: 'abebe.bikila@cooperative.et',
      fullName: 'Abebe Tadesse',
      phone: '+251911203040',
      role: 'treasurer',
      status: 'approved',
      initialDepositMinor: 2000000,
      currency: 'ETB',
    });

    const m2 = await addOrRegisterWorkspaceMember({
      workspaceId: params.workspaceId,
      actor: params.actor,
      email: 'tigist.mekonnen@cooperative.et',
      fullName: 'Tigist Mekonnen',
      phone: '+251912556677',
      role: 'member',
      status: 'approved',
      initialDepositMinor: 1500000,
      currency: 'ETB',
    });

    const m3 = await addOrRegisterWorkspaceMember({
      workspaceId: params.workspaceId,
      actor: params.actor,
      email: 'dawit.ale@cooperative.et',
      fullName: 'Dawit Alemayehu',
      phone: '+251913889900',
      role: 'auditor',
      status: 'approved',
      initialDepositMinor: 1000000,
      currency: 'ETB',
    });

    // Enroll members into Equb and Susu
    for (const memberId of [params.ownerMemberId, m1.id, m2.id, m3.id]) {
      await enrollMemberInGroup({
        workspaceId: params.workspaceId,
        groupId: equb.id,
        workspaceMemberId: memberId,
        status: 'approved',
        actor: params.actor,
      });
    }

    await topUpMemberWallet({
      workspaceId: params.workspaceId,
      workspaceMemberId: params.ownerMemberId,
      currency: 'ETB',
      amountMinor: 1500000,
      actor: params.actor,
    });
    await topUpMemberWallet({
      workspaceId: params.workspaceId,
      workspaceMemberId: params.ownerMemberId,
      currency: 'USD',
      amountMinor: 100000,
      actor: params.actor,
    });
    await topUpMemberWallet({
      workspaceId: params.workspaceId,
      workspaceMemberId: m2.id,
      currency: 'USD',
      amountMinor: 100000,
      actor: params.actor,
    });

    for (const memberId of [params.ownerMemberId, m2.id]) {
      await enrollMemberInGroup({
        workspaceId: params.workspaceId,
        groupId: susu.id,
        workspaceMemberId: memberId,
        status: 'approved',
        actor: params.actor,
      });
    }

    // Confirm initial Equb contributions
    await submitContribution({
      workspaceId: params.workspaceId,
      groupId: equb.id,
      workspaceMemberId: m1.id,
      paymentMethod: 'telebirr',
      externalReference: 'TB-8849201',
      autoConfirmIfAllowed: true,
      actor: params.actor,
    });
    await submitContribution({
      workspaceId: params.workspaceId,
      groupId: equb.id,
      workspaceMemberId: m2.id,
      paymentMethod: 'platform_deposit',
      externalReference: 'DEP-1002',
      autoConfirmIfAllowed: true,
      actor: params.actor,
    });
    await submitContribution({
      workspaceId: params.workspaceId,
      groupId: equb.id,
      workspaceMemberId: m3.id,
      paymentMethod: 'cash',
      externalReference: 'CASH-RCV-09',
      autoConfirmIfAllowed: false,
      actor: params.actor,
    });

    // Confirm initial Susu contributions
    await submitContribution({
      workspaceId: params.workspaceId,
      groupId: susu.id,
      workspaceMemberId: m2.id,
      paymentMethod: 'platform_deposit',
      externalReference: 'DEP-USD-01',
      autoConfirmIfAllowed: true,
      actor: params.actor,
    });

    return { seeded: true };
  } catch (error) {
    throw dbError('Failed to seed sample workspace data:', error);
  }
}
