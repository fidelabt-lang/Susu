import { useState, type FormEvent } from 'react';
import { formatCurrencyMinor, toMinorUnits } from '../lib/finance.ts';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface MembersWalletSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onAddMember: (payload: {
    email: string;
    fullName: string;
    phone: string;
    role: 'admin' | 'treasurer' | 'member' | 'auditor';
    status: 'approved' | 'pending';
    initialDepositMinor: number;
    currency: string;
  }) => Promise<void>;
  onUpdateMember: (
    memberId: number,
    patch: {
      status?: 'approved' | 'pending' | 'suspended' | 'removed';
      role?: 'admin' | 'treasurer' | 'member' | 'auditor';
    },
  ) => Promise<void>;
  onTopUpWallet: (workspaceMemberId: number, currency: string, amountMinor: number) => Promise<void>;
  onSelfLeave: (membershipId: number) => Promise<void>;
  busyAction: string | null;
}

export function MembersWalletSection({
  locale,
  overview,
  onAddMember,
  onUpdateMember,
  onTopUpWallet,
  onSelfLeave,
  busyAction,
}: MembersWalletSectionProps) {
  const t = TRANSLATIONS[locale];
  const canManage = hasPermission(overview.role, 'member:manage');

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'admin' | 'treasurer' | 'member' | 'auditor'>('member');
  const [depositMajor, setDepositMajor] = useState('0');
  const [memberError, setMemberError] = useState<string | null>(null);

  const [walletTargetId, setWalletTargetId] = useState<number>(overview.currentMemberId);
  const [walletCurrency, setWalletCurrency] = useState<string>(
    overview.workspace.defaultCurrency || 'ETB',
  );
  const [topUpMajor, setTopUpMajor] = useState('1000');

  const myWallets = overview.wallets.filter((w) => w.workspaceMemberId === overview.currentMemberId);
  const myMemberships = overview.memberships.filter(
    (m) => m.workspaceMemberId === overview.currentMemberId,
  );
  const groupMap = new Map(overview.groupPerformance.map((g) => [g.id, g]));

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    setMemberError(null);
    try {
      await onAddMember({
        email,
        fullName,
        phone,
        role,
        status: 'approved',
        initialDepositMinor: toMinorUnits(depositMajor || '0'),
        currency: overview.workspace.defaultCurrency,
      });
      setEmail('');
      setFullName('');
      setPhone('');
      setDepositMajor('0');
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : 'Failed to add member');
    }
  }

  return (
    <div className="space-y-8">
      {/* My Account & Deposit Wallet */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              My Account & Platform Deposit Wallet
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Role: <span className="font-medium text-slate-900 dark:text-white">{overview.role}</span> ·{' '}
              Member #{overview.currentMemberId}
            </p>
            <div className="mt-4 flex flex-wrap gap-6">
              {myWallets.length === 0 ? (
                <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrencyMinor(0, overview.workspace.defaultCurrency)}
                </p>
              ) : (
                myWallets.map((w) => (
                  <div key={w.id}>
                    <p className="text-xs text-slate-500">{w.currency} Wallet</p>
                    <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                      {formatCurrencyMinor(w.balanceMinor, w.currency)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onTopUpWallet(
                canManage ? walletTargetId : overview.currentMemberId,
                walletCurrency,
                toMinorUnits(topUpMajor),
              );
            }}
            className="flex flex-wrap items-end gap-2"
          >
            {canManage ? (
              <div>
                <label className="block text-[11px] text-slate-500">Member</label>
                <select
                  value={walletTargetId}
                  onChange={(e) => setWalletTargetId(Number(e.target.value))}
                  className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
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
              <label className="block text-[11px] text-slate-500">Currency</label>
              <select
                value={walletCurrency}
                onChange={(e) => setWalletCurrency(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ETB">ETB</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500">Amount</label>
              <input
                type="text"
                value={topUpMajor}
                onChange={(e) => setTopUpMajor(e.target.value)}
                className="mt-1 w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction === 'topup'}
              className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              {busyAction === 'topup' ? 'Crediting...' : t.topUpWallet}
            </button>
          </form>
        </div>

        {myMemberships.length > 0 ? (
          <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              My Savings Group Seats
            </h3>
            <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
              {myMemberships.map((ms) => {
                const g = groupMap.get(ms.groupId);
                return (
                  <div
                    key={ms.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {g?.name ?? `Group #${ms.groupId}`}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {ms.status} · Contributed{' '}
                        <span className="font-mono tabular-nums">
                          {formatCurrencyMinor(ms.totalContributedNetMinor, g?.currency ?? 'ETB')}
                        </span>
                      </span>
                    </div>
                    {ms.status === 'approved' ? (
                      <button
                        type="button"
                        onClick={() => onSelfLeave(ms.id)}
                        disabled={busyAction === `leave-${ms.id}`}
                        className="rounded border border-rose-700 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-500 dark:text-rose-400"
                      >
                        Leave & Claim Refund
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* Register Member & RBAC Directory (Staff Only) */}
      {canManage ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Register Member or Operator Staff
            </h3>
            <form onSubmit={handleAddMember} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-6">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Selamawit Bekele"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email (Links on Google Sign-In)
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="member@company.et"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Role (RBAC)
                </label>
                <select
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as 'admin' | 'treasurer' | 'member' | 'auditor')
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="member">Member</option>
                  <option value="treasurer">Treasurer</option>
                  <option value="admin">Administrator</option>
                  <option value="auditor">Auditor (Read-Only)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Initial Deposit
                </label>
                <input
                  type="text"
                  value={depositMajor}
                  onChange={(e) => setDepositMajor(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-4">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (e.g. +251 911 ...)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction === 'add-member'}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  {busyAction === 'add-member' ? 'Saving...' : 'Register & Approve Member'}
                </button>
              </div>
            </form>
            {memberError ? <p className="mt-2 text-xs text-rose-600">{memberError}</p> : null}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Workspace Members & Access Roles
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-6 py-3 font-medium">Name / Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-6 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {overview.members.map((m) => (
                    <tr key={m.id}>
                      <td className="px-6 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{m.fullName}</p>
                        <p className="text-slate-500">{m.email}</p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                        {m.role}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{m.status}</td>
                      <td className="px-6 py-3 text-right">
                        {m.role !== 'owner' ? (
                          <div className="inline-flex items-center gap-2">
                            {m.status !== 'approved' ? (
                              <button
                                type="button"
                                onClick={() => onUpdateMember(m.id, { status: 'approved' })}
                                className="rounded border border-emerald-700 px-2 py-1 text-xs font-medium text-emerald-700"
                              >
                                Approve
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onUpdateMember(m.id, { status: 'removed' })}
                                className="rounded border border-rose-700 px-2 py-1 text-xs font-medium text-rose-700"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Owner</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
