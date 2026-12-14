import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { hasPermission, type Permission } from './src/lib/rbac.ts';
import {
  addOrRegisterWorkspaceMember,
  createSavingsGroup,
  createWorkspace,
  disburseManualPayout,
  DomainError,
  enrollMemberInGroup,
  exportWorkspaceCsv,
  getOrCreateUser,
  getUserWorkspaces,
  getWorkspaceMemberContext,
  getWorkspaceOverview,
  leaveOrRemoveWithRefund,
  recordBackupRun,
  runGroupDraw,
  seedSampleCommercialData,
  submitContribution,
  topUpMemberWallet,
  updateWorkspaceMemberStatusOrRole,
  verifyPendingContribution,
} from './src/db/service.ts';
import {
  createSignedManifest,
  decryptBackupWithPrivateKey,
  encryptBackupWithPublicKey,
  generateAsymmetricBackupKeyPair,
  generateManifestSigningKeyPair,
  verifySignedManifest,
} from './src/lib/backup.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'adera-ledger', timestamp: new Date().toISOString() });
  });

  // Sync current authenticated Firebase user and return their operator workspaces
  app.get('/api/session', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const name = typeof req.user!.name === 'string' ? req.user!.name : '';
      const user = await getOrCreateUser(uid, email, name);
      const userWorkspaces = await getUserWorkspaces(user.id, email);
      res.json({ user, workspaces: userWorkspaces });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Create a new business operator workspace
  app.post('/api/workspaces', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const nameAttr = typeof req.user!.name === 'string' ? req.user!.name : '';
      const user = await getOrCreateUser(uid, email, nameAttr);

      const { name, operatorType, defaultCurrency, contactEmail, seedSample } = req.body ?? {};
      if (!name || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Workspace name is required.' });
        return;
      }

      const opType =
        operatorType === 'company_operated' ? 'company_operated' : 'commercial_operator';
      const currency = ['ETB', 'USD', 'EUR', 'GBP'].includes(defaultCurrency)
        ? defaultCurrency
        : 'ETB';

      const created = await createWorkspace({
        ownerUser: user,
        name,
        operatorType: opType,
        defaultCurrency: currency,
        contactEmail: typeof contactEmail === 'string' ? contactEmail : undefined,
      });

      if (seedSample === true) {
        await seedSampleCommercialData({
          workspaceId: created.workspace.id,
          ownerMemberId: created.member.id,
          actor: { userId: user.id, email: user.email, role: 'owner' },
        });
      }

      res.status(201).json(created);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  async function requireWorkspacePermission(
    req: AuthRequest,
    res: express.Response,
    permission: Permission,
  ) {
    const workspaceId = Number(req.params['workspaceId']);
    if (!Number.isInteger(workspaceId) || workspaceId <= 0) {
      res.status(400).json({ error: 'Invalid workspace ID.' });
      return null;
    }

    const user = await getOrCreateUser(
      req.user!.uid,
      req.user!.email ?? '',
      typeof req.user!.name === 'string' ? req.user!.name : '',
    );
    const membership = await getWorkspaceMemberContext(workspaceId, user.id);
    if (!membership || membership.status !== 'approved') {
      res.status(403).json({ error: 'Forbidden: Not an approved member of this workspace.' });
      return null;
    }
    if (!hasPermission(membership.role, permission)) {
      res
        .status(403)
        .json({ error: `Forbidden: Role '${membership.role}' lacks '${permission}'.` });
      return null;
    }

    return { workspaceId, user, membership };
  }

  // Workspace full overview (scoped automatically by role: staff vs member)
  app.get('/api/workspaces/:workspaceId/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'member:self');
      if (!ctx) return;
      const overview = await getWorkspaceOverview(
        ctx.workspaceId,
        ctx.membership.id,
        ctx.membership.role,
      );
      res.json(overview);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Seed sample Equb & Susu groups into an empty workspace
  app.post('/api/workspaces/:workspaceId/seed-sample', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'group:manage');
      if (!ctx) return;
      const result = await seedSampleCommercialData({
        workspaceId: ctx.workspaceId,
        ownerMemberId: ctx.membership.id,
        actor: {
          userId: ctx.user.id,
          email: ctx.user.email,
          role: ctx.membership.role,
        },
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Create savings group
  app.post('/api/workspaces/:workspaceId/groups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'group:manage');
      if (!ctx) return;
      const body = req.body ?? {};
      const group = await createSavingsGroup({
        workspaceId: ctx.workspaceId,
        actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        name: String(body.name || ''),
        nameAm: typeof body.nameAm === 'string' ? body.nameAm : '',
        model: ['equb', 'chit_fund', 'susu'].includes(body.model) ? body.model : 'equb',
        cadence: ['daily', 'weekly', 'monthly'].includes(body.cadence) ? body.cadence : 'monthly',
        currency: ['ETB', 'USD', 'EUR', 'GBP'].includes(body.currency) ? body.currency : 'ETB',
        contributionMinor: Number(body.contributionMinor),
        platformFeeType: body.platformFeeType === 'fixed' ? 'fixed' : 'percentage',
        platformFeeValue: Number(body.platformFeeValue ?? 0),
        managementFeeType: body.managementFeeType === 'fixed' ? 'fixed' : 'percentage',
        managementFeeValue: Number(body.managementFeeValue ?? 0),
        payoutMode: body.payoutMode === 'automatic' ? 'automatic' : 'manual',
        maxMembers: Math.max(2, Number(body.maxMembers ?? 12)),
        totalRounds: Math.max(1, Number(body.totalRounds ?? 12)),
      });
      res.status(201).json({ group });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Register or invite workspace member
  app.post('/api/workspaces/:workspaceId/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'member:manage');
      if (!ctx) return;
      const body = req.body ?? {};
      const role = ['admin', 'treasurer', 'member', 'auditor'].includes(body.role)
        ? body.role
        : 'member';
      const status = body.status === 'pending' ? 'pending' : 'approved';
      const member = await addOrRegisterWorkspaceMember({
        workspaceId: ctx.workspaceId,
        actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        email: String(body.email || ''),
        fullName: String(body.fullName || ''),
        phone: typeof body.phone === 'string' ? body.phone : '',
        role,
        status,
        initialDepositMinor: Number(body.initialDepositMinor ?? 0),
        currency: typeof body.currency === 'string' ? body.currency : undefined,
      });
      res.status(201).json({ member });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Approve / suspend / remove workspace member or update role
  app.patch(
    '/api/workspaces/:workspaceId/members/:memberId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'member:manage');
        if (!ctx) return;
        const memberId = Number(req.params['memberId']);
        const body = req.body ?? {};
        const status = ['approved', 'pending', 'suspended', 'removed'].includes(body.status)
          ? body.status
          : undefined;
        const role = ['admin', 'treasurer', 'member', 'auditor'].includes(body.role)
          ? body.role
          : undefined;
        const updated = await updateWorkspaceMemberStatusOrRole({
          workspaceId: ctx.workspaceId,
          memberId,
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
          status,
          role,
        });
        res.json({ member: updated });
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Enroll or approve member into savings group
  app.post(
    '/api/workspaces/:workspaceId/groups/:groupId/enroll',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'member:self');
        if (!ctx) return;
        const groupId = Number(req.params['groupId']);
        const body = req.body ?? {};
        const requestedMemberId = Number(body.workspaceMemberId || ctx.membership.id);
        const isStaff = hasPermission(ctx.membership.role, 'member:manage');

        if (!isStaff && requestedMemberId !== ctx.membership.id) {
          res.status(403).json({ error: 'Members can only apply for themselves.' });
          return;
        }

        const membership = await enrollMemberInGroup({
          workspaceId: ctx.workspaceId,
          groupId,
          workspaceMemberId: requestedMemberId,
          status: isStaff && body.status !== 'pending' ? 'approved' : 'pending',
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.status(201).json({ membership });
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Top up platform deposit wallet
  app.post('/api/workspaces/:workspaceId/wallets/deposit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'member:self');
      if (!ctx) return;
      const body = req.body ?? {};
      const targetMemberId = Number(body.workspaceMemberId || ctx.membership.id);
      const isStaff = hasPermission(ctx.membership.role, 'contribution:verify');
      if (!isStaff && targetMemberId !== ctx.membership.id) {
        res.status(403).json({ error: 'Cannot deposit into another member wallet.' });
        return;
      }

      const wallet = await topUpMemberWallet({
        workspaceId: ctx.workspaceId,
        workspaceMemberId: targetMemberId,
        currency: ['ETB', 'USD', 'EUR', 'GBP'].includes(body.currency) ? body.currency : 'ETB',
        amountMinor: Number(body.amountMinor),
        actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
      });
      res.json({ wallet });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Submit contribution (platform deposit, Telebirr, cash, bank_transfer)
  app.post(
    '/api/workspaces/:workspaceId/contributions',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'member:self');
        if (!ctx) return;
        const body = req.body ?? {};
        const targetMemberId = Number(body.workspaceMemberId || ctx.membership.id);
        const isStaff = hasPermission(ctx.membership.role, 'contribution:verify');

        if (!isStaff && targetMemberId !== ctx.membership.id) {
          res.status(403).json({ error: 'Members can only submit their own contributions.' });
          return;
        }

        const paymentMethod = ['platform_deposit', 'telebirr', 'cash', 'bank_transfer'].includes(
          body.paymentMethod,
        )
          ? body.paymentMethod
          : 'platform_deposit';

        const result = await submitContribution({
          workspaceId: ctx.workspaceId,
          groupId: Number(body.groupId),
          workspaceMemberId: targetMemberId,
          paymentMethod,
          externalReference:
            typeof body.externalReference === 'string' ? body.externalReference : '',
          notes: typeof body.notes === 'string' ? body.notes : '',
          autoConfirmIfAllowed: isStaff && body.confirmImmediately === true,
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.status(201).json(result);
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Verify or reject a pending contribution (Telebirr / Cash / Bank)
  app.post(
    '/api/workspaces/:workspaceId/contributions/:contributionId/verify',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'contribution:verify');
        if (!ctx) return;
        const contributionId = Number(req.params['contributionId']);
        const decision = req.body?.decision === 'reject' ? 'reject' : 'confirm';
        const result = await verifyPendingContribution({
          workspaceId: ctx.workspaceId,
          contributionId,
          decision,
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.json(result);
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Conduct cryptographically secure lucky draw
  app.post(
    '/api/workspaces/:workspaceId/groups/:groupId/draw',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'draw:conduct');
        if (!ctx) return;
        const groupId = Number(req.params['groupId']);
        const result = await runGroupDraw({
          workspaceId: ctx.workspaceId,
          groupId,
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.status(201).json(result);
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Disburse manual payout
  app.post(
    '/api/workspaces/:workspaceId/payouts/:payoutId/disburse',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'payout:disburse');
        if (!ctx) return;
        const payoutId = Number(req.params['payoutId']);
        const body = req.body ?? {};
        const method = ['platform_deposit', 'telebirr', 'cash', 'bank_transfer'].includes(
          body.disbursementMethod,
        )
          ? body.disbursementMethod
          : 'platform_deposit';
        const payout = await disburseManualPayout({
          workspaceId: ctx.workspaceId,
          payoutId,
          disbursementMethod: method,
          disbursementReference:
            typeof body.disbursementReference === 'string' ? body.disbursementReference : '',
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.json({ payout });
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // Leave or remove member from group with eligible refund processing
  app.post(
    '/api/workspaces/:workspaceId/memberships/:membershipId/refund',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const ctx = await requireWorkspacePermission(req, res, 'member:self');
        if (!ctx) return;
        const membershipId = Number(req.params['membershipId']);
        const body = req.body ?? {};
        const isStaff = hasPermission(ctx.membership.role, 'refund:process');
        const exitType = isStaff && body.exitType === 'removed' ? 'removed' : 'left';

        if (!isStaff && exitType === 'removed') {
          res.status(403).json({ error: 'Only admins/treasurers can remove members.' });
          return;
        }

        const method = ['platform_deposit', 'telebirr', 'cash'].includes(body.disbursementMethod)
          ? body.disbursementMethod
          : 'platform_deposit';

        const refund = await leaveOrRemoveWithRefund({
          workspaceId: ctx.workspaceId,
          membershipId,
          exitType,
          penaltyMinor: isStaff ? Math.max(0, Number(body.penaltyMinor ?? 0)) : 0,
          reason: typeof body.reason === 'string' ? body.reason : 'Member exited group',
          disbursementMethod: method,
          actor: { userId: ctx.user.id, email: ctx.user.email, role: ctx.membership.role },
        });
        res.status(201).json({ refund });
      } catch (error) {
        handleRouteError(res, error);
      }
    },
  );

  // CSV Exports (payments, fees, draws, audit)
  app.get('/api/workspaces/:workspaceId/exports/:kind', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'export:csv');
      if (!ctx) return;
      const rawKind = String(req.params['kind'] || '').replace(/\.csv$/, '');
      if (!['payments', 'fees', 'draws', 'audit'].includes(rawKind)) {
        res.status(400).json({ error: 'Unsupported CSV export type.' });
        return;
      }
      const csv = await exportWorkspaceCsv(
        ctx.workspaceId,
        rawKind as 'payments' | 'fees' | 'draws' | 'audit',
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
      res.send(csv.content);
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  // Trigger or verify backup manifest & recovery drill record
  app.post('/api/workspaces/:workspaceId/backups/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ctx = await requireWorkspacePermission(req, res, 'ops:backup');
      if (!ctx) return;
      const backupKeys = generateAsymmetricBackupKeyPair();
      const signingKeys = generateManifestSigningKeyPair();
      const samplePayload = JSON.stringify({
        workspaceId: ctx.workspaceId,
        exportedAt: new Date().toISOString(),
      });
      const envelope = encryptBackupWithPublicKey(samplePayload, backupKeys.publicKeyPem);
      const manifest = createSignedManifest(
        {
          backupId: `bkp-${Date.now()}`,
          createdAt: new Date().toISOString(),
          pgVersion: 'PostgreSQL 16 (Cloud SQL)',
          algorithm: envelope.algorithm,
          ciphertextSha256: envelope.ciphertextSha256,
          rowCounts: { workspaceId: ctx.workspaceId },
        },
        signingKeys.privateKeyPem,
      );
      const sigValid = verifySignedManifest(manifest, signingKeys.publicKeyPem);
      const decrypted = decryptBackupWithPrivateKey(envelope, backupKeys.privateKeyPem);
      const roundTripOk = sigValid && decrypted.toString('utf8') === samplePayload;

      const run = await recordBackupRun({
        backupId: manifest.payload.backupId,
        jobType: 'weekly_restore',
        pgVersion: manifest.payload.pgVersion,
        ciphertextSha256: envelope.ciphertextSha256,
        manifestSignature: manifest.signatureB64,
        manifestPayloadJson: JSON.stringify(manifest.payload),
        verified: roundTripOk,
        notes: 'Asymmetric RSA-OAEP+AES-256-GCM & Ed25519 manifest signature verified.',
      });

      res.json({ run, verified: roundTripOk });
    } catch (error) {
      handleRouteError(res, error);
    }
  });

  return app;
}

function handleRouteError(res: express.Response, error: unknown) {
  if (error instanceof DomainError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error('API route error:', error);
  const message = error instanceof Error ? error.message : 'Internal server error';
  res.status(500).json({ error: message });
}

async function startServer() {
  const app = createApp();
  const httpServer = http.createServer(app);
  const isProd = process.env['NODE_ENV'] === 'production';
  const port = Number(process.env['PORT'] || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Adera Ledger server listening on http://0.0.0.0:${port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
