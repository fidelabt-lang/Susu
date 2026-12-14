import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, FileText, XCircle } from 'lucide-react';
import { computeContributionBreakdown, formatCurrencyMinor } from '../lib/finance.ts';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface ContributionsSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onSubmitContribution: (payload: {
    groupId: number;
    workspaceMemberId: number;
    paymentMethod: 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer';
    externalReference: string;
    confirmImmediately: boolean;
  }) => Promise<void>;
  onVerifyContribution: (contributionId: number, decision: 'confirm' | 'reject') => Promise<void>;
  busyAction: string | null;
}

export function ContributionsSection({
  locale,
  overview,
  onSubmitContribution,
  onVerifyContribution,
  busyAction,
}: ContributionsSectionProps) {
  const t = TRANSLATIONS[locale];
  const canVerify = hasPermission(overview.role, 'contribution:verify');

  const [groupId, setGroupId] = useState<number>(overview.groupPerformance[0]?.id ?? 0);
  const [memberId, setMemberId] = useState<number>(overview.currentMemberId);
  const [paymentMethod, setPaymentMethod] = useState<
    'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer'
  >('telebirr');
  const [externalReference, setExternalReference] = useState('');
  const [confirmImmediately, setConfirmImmediately] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<number | null>(null);

  const selectedGroup =
    overview.groupPerformance.find((g) => g.id === groupId) ?? overview.groupPerformance[0];

  const breakdown = selectedGroup
    ? computeContributionBreakdown(
        selectedGroup.contributionMinor,
        { type: selectedGroup.platformFeeType, value: selectedGroup.platformFeeValue },
        { type: selectedGroup.managementFeeType, value: selectedGroup.managementFeeValue },
      )
    : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedGroup) return;
    setError(null);
    try {
      await onSubmitContribution({
        groupId: selectedGroup.id,
        workspaceMemberId: canVerify ? memberId : overview.currentMemberId,
        paymentMethod,
        externalReference,
        confirmImmediately: canVerify && confirmImmediately,
      });
      setExternalReference('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit contribution');
    }
  }

  const memberNameMap = new Map(overview.members.map((m) => [m.id, m.fullName]));
  const groupNameMap = new Map(overview.groupPerformance.map((g) => [g.id, g.name]));
  const selectedReceipt = overview.receipts.find((r) => r.id === selectedReceiptId);

  return (
    <div className="space-y-8">
      {/* Contribution Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          {t.submitContribution}
        </h2>
        {overview.groupPerformance.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{t.noGroupsDesc}</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Savings Group
                </label>
                <select
                  value={selectedGroup?.id ?? ''}
                  onChange={(e) => setGroupId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {overview.groupPerformance.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.currency})
                    </option>
                  ))}
                </select>
              </div>

              {canVerify ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Member
                  </label>
                  <select
                    value={memberId}
                    onChange={(e) => setMemberId(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {overview.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as 'platform_deposit' | 'telebirr' | 'cash' | 'bank_transfer',
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="telebirr">{t.telebirr}</option>
                  <option value="cash">{t.cash}</option>
                  <option value="platform_deposit">{t.platform_deposit}</option>
                  <option value="bank_transfer">{t.bank_transfer}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reference / Receipt ID
                </label>
                <input
                  type="text"
                  value={externalReference}
                  onChange={(e) => setExternalReference(e.target.value)}
                  placeholder={paymentMethod === 'telebirr' ? 'TB-992104' : 'CASH-001'}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            {breakdown && selectedGroup ? (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-5 text-slate-600 dark:text-slate-300">
                  <span>
                    Gross:{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrencyMinor(breakdown.grossAmountMinor, selectedGroup.currency)}
                    </strong>
                  </span>
                  <span>
                    Platform Fee:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatCurrencyMinor(breakdown.platformFeeMinor, selectedGroup.currency)}
                    </strong>
                  </span>
                  <span>
                    Mgmt Fee:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatCurrencyMinor(breakdown.managementFeeMinor, selectedGroup.currency)}
                    </strong>
                  </span>
                  <span>
                    Pool Credit:{' '}
                    <strong className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                      {formatCurrencyMinor(breakdown.netGroupFundMinor, selectedGroup.currency)}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  {canVerify && paymentMethod !== 'platform_deposit' ? (
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={confirmImmediately}
                        onChange={(e) => setConfirmImmediately(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                      />
                      <span>Confirm & send receipt immediately</span>
                    </label>
                  ) : null}
                  <button
                    type="submit"
                    disabled={busyAction === 'contribute'}
                    className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    {busyAction === 'contribute' ? 'Processing...' : t.submitContribution}
                  </button>
                </div>
              </div>
            ) : null}

            {error ? <p className="text-xs text-rose-600">{error}</p> : null}
          </form>
        )}
      </section>

      {/* Contributions Ledger */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Contributions & Payment Verification
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Member / Group</th>
                <th className="px-4 py-3 font-medium">Method / Ref</th>
                <th className="px-4 py-3 font-medium text-right">Round</th>
                <th className="px-4 py-3 font-medium text-right">Gross</th>
                <th className="px-4 py-3 font-medium text-right">Fees</th>
                <th className="px-4 py-3 font-medium text-right">Net Pool</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {overview.contributions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-8 text-center text-slate-500">
                    No contributions recorded yet.
                  </td>
                </tr>
              ) : (
                overview.contributions.map((c) => {
                  const receipt = overview.receipts.find((r) => r.contributionId === c.id);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-6 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {memberNameMap.get(c.workspaceMemberId) ?? `Member #${c.workspaceMemberId}`}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          {groupNameMap.get(c.groupId) ?? `Group #${c.groupId}`}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <span>{c.paymentMethod}</span>
                        {c.externalReference ? (
                          <span className="block font-mono text-[11px] text-slate-500">
                            {c.externalReference}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {c.roundNumber}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCurrencyMinor(c.grossAmountMinor, c.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatCurrencyMinor(
                          c.platformFeeMinor + c.managementFeeMinor,
                          c.currency,
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                        {formatCurrencyMinor(c.netGroupFundMinor, c.currency)}
                      </td>
                      <td className="px-4 py-3">
                        {c.status === 'confirmed' ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmed
                          </span>
                        ) : c.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Pending Verification
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3 text-right">
                        {c.status === 'pending_verification' && canVerify ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onVerifyContribution(c.id, 'confirm')}
                              disabled={busyAction === `verify-${c.id}`}
                              className="rounded border border-emerald-700 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500 dark:text-emerald-400"
                            >
                              {t.verifyConfirm}
                            </button>
                            <button
                              type="button"
                              onClick={() => onVerifyContribution(c.id, 'reject')}
                              disabled={busyAction === `verify-${c.id}`}
                              className="rounded border border-rose-700 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500 dark:text-rose-400"
                            >
                              {t.verifyReject}
                            </button>
                          </div>
                        ) : receipt ? (
                          <button
                            type="button"
                            onClick={() => setSelectedReceiptId(receipt.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            {receipt.receiptNumber}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedReceipt ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <p className="font-mono text-xs text-slate-500">{selectedReceipt.receiptNumber}</p>
              <h4 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                Digital Payment Receipt
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setSelectedReceiptId(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 text-xs md:grid-cols-4">
            <div>
              <p className="text-slate-500">Recipient</p>
              <p className="mt-1 font-medium text-slate-900 dark:text-white">
                {selectedReceipt.recipientName}
              </p>
              <p className="text-slate-500">{selectedReceipt.recipientEmail}</p>
            </div>
            <div>
              <p className="text-slate-500">Gross Paid</p>
              <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatCurrencyMinor(selectedReceipt.grossAmountMinor, selectedReceipt.currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Platform + Mgmt Fees</p>
              <p className="mt-1 font-mono tabular-nums">
                {formatCurrencyMinor(
                  selectedReceipt.platformFeeMinor + selectedReceipt.managementFeeMinor,
                  selectedReceipt.currency,
                )}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Email Delivery</p>
              <p className="mt-1 font-medium text-slate-900 dark:text-white">
                {selectedReceipt.deliveryStatus}
              </p>
              <p className="text-slate-500">{selectedReceipt.deliveryNote}</p>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
