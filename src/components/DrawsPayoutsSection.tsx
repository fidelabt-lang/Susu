import { useState } from 'react';
import { CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { computeEligibleRefund, formatCurrencyMinor } from '../lib/finance.ts';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface DrawsPayoutsSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onRunDraw: (groupId: number) => Promise<void>;
  onDisbursePayout: (
    payoutId: number,
    method: 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer',
    reference: string,
  ) => Promise<void>;
  onProcessRefund: (payload: {
    membershipId: number;
    exitType: 'left' | 'removed';
    penaltyMinor: number;
    reason: string;
    disbursementMethod: 'platform_deposit' | 'telebirr' | 'cash';
  }) => Promise<void>;
  busyAction: string | null;
}

export function DrawsPayoutsSection({
  locale,
  overview,
  onRunDraw,
  onDisbursePayout,
  onProcessRefund,
  busyAction,
}: DrawsPayoutsSectionProps) {
  const t = TRANSLATIONS[locale];
  const canDraw = hasPermission(overview.role, 'draw:conduct');
  const canDisburse = hasPermission(overview.role, 'payout:disburse');
  const canRefund = hasPermission(overview.role, 'refund:process');

  const [disburseMethod, setDisburseMethod] = useState<
    'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer'
  >('telebirr');
  const [disburseRef, setDisburseRef] = useState('');

  const [refundMembershipId, setRefundMembershipId] = useState<number>(
    overview.memberships.find((m) => m.status === 'approved')?.id ?? 0,
  );
  const [exitType, setExitType] = useState<'left' | 'removed'>('left');
  const [penaltyMajor, setPenaltyMajor] = useState('0');
  const [refundReason, setRefundReason] = useState('Voluntary group exit');
  const [refundMethod, setRefundMethod] = useState<'platform_deposit' | 'telebirr' | 'cash'>(
    'platform_deposit',
  );
  const [refundError, setRefundError] = useState<string | null>(null);

  const memberNameMap = new Map(overview.members.map((m) => [m.id, m.fullName]));
  const groupMap = new Map(overview.groupPerformance.map((g) => [g.id, g]));

  const activeMemberships = overview.memberships.filter((m) => m.status === 'approved');
  const selectedMembership = activeMemberships.find((m) => m.id === refundMembershipId);
  const selectedGroup = selectedMembership ? groupMap.get(selectedMembership.groupId) : undefined;
  const penaltyMinor = Math.max(0, Math.round(Number(penaltyMajor || 0) * 100));
  const refundPreview = selectedMembership
    ? computeEligibleRefund(
        selectedMembership.totalContributedNetMinor,
        selectedMembership.totalPayoutReceivedMinor,
        penaltyMinor,
      )
    : null;

  return (
    <div className="space-y-8">
      {/* Transparent Verifiable Draw Ledger */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Cryptographic Lucky Draws
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              CSPRNG winner selection with deterministic SHA-256 verification digests
            </p>
          </div>
          {canDraw ? (
            <div className="flex flex-wrap items-center gap-2">
              {overview.groupPerformance
                .filter((g) => g.poolBalanceMinor > 0 && g.eligibleForDrawCount > 0)
                .map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onRunDraw(g.id)}
                    disabled={busyAction === `draw-${g.id}`}
                    className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                  >
                    {busyAction === `draw-${g.id}` ? 'Drawing...' : `${t.runDraw}: ${g.name}`}
                  </button>
                ))}
            </div>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Group / Round</th>
                <th className="px-4 py-3 font-medium">Winner</th>
                <th className="px-4 py-3 font-medium text-right">Pot Amount</th>
                <th className="px-4 py-3 font-medium">Verification Digest (SHA-256)</th>
                <th className="px-6 py-3 font-medium">Audit Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {overview.draws.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    No draws executed yet.
                  </td>
                </tr>
              ) : (
                overview.draws.map((d) => (
                  <tr key={d.id}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {groupMap.get(d.groupId)?.name ?? `Group #${d.groupId}`}
                      </p>
                      <p className="font-mono text-slate-500">
                        Round {d.roundNumber} · Index #{d.selectedIndex}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {d.winnerName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                      {formatCurrencyMinor(d.potAmountMinor, d.currency)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {d.verificationDigest.slice(0, 24)}...
                    </td>
                    <td className="px-6 py-3">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {d.digestVerified ? 'Digest Verified' : 'Mismatch'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payouts Queue */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Payout Disbursements
          </h3>
          {canDisburse ? (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={disburseMethod}
                onChange={(e) =>
                  setDisburseMethod(
                    e.target.value as 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer',
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="telebirr">{t.telebirr}</option>
                <option value="cash">{t.cash}</option>
                <option value="platform_deposit">{t.platform_deposit}</option>
                <option value="bank_transfer">{t.bank_transfer}</option>
              </select>
              <input
                type="text"
                value={disburseRef}
                onChange={(e) => setDisburseRef(e.target.value)}
                placeholder="Disbursement Ref"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Recipient / Group</th>
                <th className="px-4 py-3 font-medium">Mode / Method</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {overview.payouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    No payouts queued or completed yet.
                  </td>
                </tr>
              ) : (
                overview.payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {memberNameMap.get(p.workspaceMemberId) ?? `Member #${p.workspaceMemberId}`}
                      </p>
                      <p className="text-slate-500">
                        {groupMap.get(p.groupId)?.name ?? `Group #${p.groupId}`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {p.payoutMode} · {p.disbursementMethod}
                      {p.disbursementReference ? ` (${p.disbursementReference})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatCurrencyMinor(p.amountMinor, p.currency)}
                    </td>
                    <td className="px-4 py-3">
                      {p.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Pending Disbursement
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {p.status === 'pending' && canDisburse ? (
                        <button
                          type="button"
                          onClick={() => onDisbursePayout(p.id, disburseMethod, disburseRef)}
                          disabled={busyAction === `payout-${p.id}`}
                          className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          {busyAction === `payout-${p.id}` ? 'Disbursing...' : t.disbursePayout}
                        </button>
                      ) : (
                        <span className="font-mono text-slate-500">
                          {p.disbursementReference || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Member Exit & Refund Processor */}
      {canRefund && activeMemberships.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.processRefund}
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-5">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Group Seat
              </label>
              <select
                value={refundMembershipId}
                onChange={(e) => setRefundMembershipId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {activeMemberships.map((ms) => (
                  <option key={ms.id} value={ms.id}>
                    {memberNameMap.get(ms.workspaceMemberId) ?? `Member #${ms.workspaceMemberId}`} —{' '}
                    {groupMap.get(ms.groupId)?.name ?? `Group #${ms.groupId}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Action
              </label>
              <select
                value={exitType}
                onChange={(e) => setExitType(e.target.value as 'left' | 'removed')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="left">Member Left</option>
                <option value="removed">Admin Removed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Exit Fee / Penalty
              </label>
              <input
                type="number"
                min={0}
                value={penaltyMajor}
                onChange={(e) => setPenaltyMajor(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Refund Channel
              </label>
              <select
                value={refundMethod}
                onChange={(e) =>
                  setRefundMethod(e.target.value as 'platform_deposit' | 'telebirr' | 'cash')
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="platform_deposit">{t.platform_deposit}</option>
                <option value="telebirr">{t.telebirr}</option>
                <option value="cash">{t.cash}</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4">
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for exit/removal"
                className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              {refundPreview && selectedGroup ? (
                <span className="text-slate-600 dark:text-slate-300">
                  Net Eligible Refund:{' '}
                  <strong className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                    {formatCurrencyMinor(refundPreview.netRefundMinor, selectedGroup.currency)}
                  </strong>
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={async () => {
                setRefundError(null);
                try {
                  await onProcessRefund({
                    membershipId: refundMembershipId,
                    exitType,
                    penaltyMinor,
                    reason: refundReason,
                    disbursementMethod: refundMethod,
                  });
                } catch (err) {
                  setRefundError(err instanceof Error ? err.message : 'Refund failed');
                }
              }}
              disabled={!selectedMembership || busyAction === 'refund'}
              className="rounded-lg border border-rose-700 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500 dark:text-rose-400 dark:hover:bg-rose-950"
            >
              {busyAction === 'refund' ? 'Processing...' : t.processRefund}
            </button>
          </div>
          {refundError ? <p className="mt-2 text-xs text-rose-600">{refundError}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
