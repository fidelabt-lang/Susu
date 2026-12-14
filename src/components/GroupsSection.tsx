import { useMemo, useState, type FormEvent } from 'react';
import {
  computeContributionBreakdown,
  formatCurrencyMinor,
  toMinorUnits,
  type SupportedCurrency,
} from '../lib/finance.ts';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface GroupsSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onCreateGroup: (payload: {
    name: string;
    nameAm: string;
    model: 'equb' | 'chit_fund' | 'susu';
    cadence: 'daily' | 'weekly' | 'monthly';
    currency: SupportedCurrency;
    contributionMinor: number;
    platformFeeType: 'fixed' | 'percentage';
    platformFeeValue: number;
    managementFeeType: 'fixed' | 'percentage';
    managementFeeValue: number;
    payoutMode: 'automatic' | 'manual';
    maxMembers: number;
    totalRounds: number;
  }) => Promise<void>;
  onEnrollMember: (groupId: number, workspaceMemberId: number) => Promise<void>;
  onRunDraw: (groupId: number) => Promise<void>;
  busyAction: string | null;
}

export function GroupsSection({
  locale,
  overview,
  onCreateGroup,
  onEnrollMember,
  onRunDraw,
  busyAction,
}: GroupsSectionProps) {
  const t = TRANSLATIONS[locale];
  const canManage = hasPermission(overview.role, 'group:manage');
  const canDraw = hasPermission(overview.role, 'draw:conduct');

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [nameAm, setNameAm] = useState('');
  const [model, setModel] = useState<'equb' | 'chit_fund' | 'susu'>('equb');
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [currency, setCurrency] = useState<SupportedCurrency>(
    (overview.workspace.defaultCurrency as SupportedCurrency) || 'ETB',
  );
  const [contributionMajor, setContributionMajor] = useState('5000');
  const [platformFeeType, setPlatformFeeType] = useState<'fixed' | 'percentage'>('percentage');
  const [platformFeeInput, setPlatformFeeInput] = useState('1.5');
  const [managementFeeType, setManagementFeeType] = useState<'fixed' | 'percentage'>('fixed');
  const [managementFeeInput, setManagementFeeInput] = useState('50');
  const [payoutMode, setPayoutMode] = useState<'automatic' | 'manual'>('manual');
  const [maxMembers, setMaxMembers] = useState('12');
  const [totalRounds, setTotalRounds] = useState('12');
  const [formError, setFormError] = useState<string | null>(null);

  const [enrollGroupId, setEnrollGroupId] = useState<number | null>(null);
  const [enrollMemberId, setEnrollMemberId] = useState<number>(overview.currentMemberId);

  const previewBreakdown = useMemo(() => {
    try {
      const grossMinor = toMinorUnits(contributionMajor || '0');
      const pVal =
        platformFeeType === 'percentage'
          ? Math.round(Number(platformFeeInput || 0) * 100)
          : toMinorUnits(platformFeeInput || '0');
      const mVal =
        managementFeeType === 'percentage'
          ? Math.round(Number(managementFeeInput || 0) * 100)
          : toMinorUnits(managementFeeInput || '0');
      return computeContributionBreakdown(
        grossMinor,
        { type: platformFeeType, value: pVal },
        { type: managementFeeType, value: mVal },
      );
    } catch {
      return null;
    }
  }, [contributionMajor, platformFeeType, platformFeeInput, managementFeeType, managementFeeInput]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      const contributionMinor = toMinorUnits(contributionMajor);
      const platformFeeValue =
        platformFeeType === 'percentage'
          ? Math.round(Number(platformFeeInput) * 100)
          : toMinorUnits(platformFeeInput);
      const managementFeeValue =
        managementFeeType === 'percentage'
          ? Math.round(Number(managementFeeInput) * 100)
          : toMinorUnits(managementFeeInput);

      await onCreateGroup({
        name,
        nameAm,
        model,
        cadence,
        currency,
        contributionMinor,
        platformFeeType,
        platformFeeValue,
        managementFeeType,
        managementFeeValue,
        payoutMode,
        maxMembers: Number(maxMembers),
        totalRounds: Number(totalRounds),
      });
      setShowForm(false);
      setName('');
      setNameAm('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create group');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {t.navGroups}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Equb, Chit Fund, and Susu groups with configurable fees and draw eligibility
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            {showForm ? 'Close Form' : t.newGroup}
          </button>
        ) : null}
      </div>

      {showForm && canManage ? (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.groupName}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Bole Business Equb"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.groupNameAm}
              </label>
              <input
                type="text"
                value={nameAm}
                onChange={(e) => setNameAm(e.target.value)}
                placeholder="የቦሌ ነጋዴዎች እቁብ"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.model}
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as 'equb' | 'chit_fund' | 'susu')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="equb">{t.equb}</option>
                <option value="chit_fund">{t.chit_fund}</option>
                <option value="susu">{t.susu}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.cadence}
              </label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as 'daily' | 'weekly' | 'monthly')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="daily">{t.daily}</option>
                <option value="weekly">{t.weekly}</option>
                <option value="monthly">{t.monthly}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.currency}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ETB">ETB</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.contributionAmount} ({currency})
              </label>
              <input
                type="text"
                required
                value={contributionMajor}
                onChange={(e) => setContributionMajor(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.platformFee}
              </label>
              <div className="mt-1 flex gap-2">
                <select
                  value={platformFeeType}
                  onChange={(e) => setPlatformFeeType(e.target.value as 'fixed' | 'percentage')}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="percentage">%</option>
                  <option value="fixed">Fixed</option>
                </select>
                <input
                  type="text"
                  required
                  value={platformFeeInput}
                  onChange={(e) => setPlatformFeeInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.managementFee}
              </label>
              <div className="mt-1 flex gap-2">
                <select
                  value={managementFeeType}
                  onChange={(e) => setManagementFeeType(e.target.value as 'fixed' | 'percentage')}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="percentage">%</option>
                  <option value="fixed">Fixed</option>
                </select>
                <input
                  type="text"
                  required
                  value={managementFeeInput}
                  onChange={(e) => setManagementFeeInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.payoutMode}
              </label>
              <select
                value={payoutMode}
                onChange={(e) => setPayoutMode(e.target.value as 'automatic' | 'manual')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="manual">{t.manual}</option>
                <option value="automatic">{t.automatic}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.maxMembers}
              </label>
              <input
                type="number"
                min={2}
                value={maxMembers}
                onChange={(e) => setMaxMembers(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.totalRounds}
              </label>
              <input
                type="number"
                min={1}
                value={totalRounds}
                onChange={(e) => setTotalRounds(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {previewBreakdown ? (
            <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <span>
                Gross:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatCurrencyMinor(previewBreakdown.grossAmountMinor, currency)}
                </strong>
              </span>
              <span>
                Platform Fee:{' '}
                <strong className="font-mono tabular-nums">
                  {formatCurrencyMinor(previewBreakdown.platformFeeMinor, currency)}
                </strong>
              </span>
              <span>
                Management Fee:{' '}
                <strong className="font-mono tabular-nums">
                  {formatCurrencyMinor(previewBreakdown.managementFeeMinor, currency)}
                </strong>
              </span>
              <span>
                Net Group Pool:{' '}
                <strong className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                  {formatCurrencyMinor(previewBreakdown.netGroupFundMinor, currency)}
                </strong>
              </span>
            </div>
          ) : (
            <p className="mt-4 text-xs text-rose-600">
              Enter valid amounts where combined fees are less than the contribution amount.
            </p>
          )}

          {formError ? <p className="mt-3 text-xs text-rose-600">{formError}</p> : null}

          <div className="mt-5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'create-group'}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busyAction === 'create-group' ? 'Saving...' : t.newGroup}
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {overview.groupPerformance.map((g) => {
          const isEnrolling = enrollGroupId === g.id;
          const alreadyEnrolled = overview.memberships.some(
            (ms) =>
              ms.groupId === g.id &&
              ms.workspaceMemberId === overview.currentMemberId &&
              (ms.status === 'approved' || ms.status === 'pending'),
          );

          return (
            <div
              key={g.id}
              className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t[g.model]} · {t[g.cadence]} · {g.currency}
                  </p>
                  <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                    {locale === 'am' && g.nameAm ? g.nameAm : g.name}
                  </h3>
                </div>
                <span className="font-mono text-xs font-medium text-slate-700 tabular-nums dark:text-slate-300">
                  Round {g.currentRound}/{g.totalRounds}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-3 dark:divide-slate-800 dark:border-slate-800">
                <div className="pr-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Contribution</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatCurrencyMinor(g.contributionMinor, g.currency)}
                  </p>
                </div>
                <div className="px-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Pool Balance</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                    {formatCurrencyMinor(g.poolBalanceMinor, g.currency)}
                  </p>
                </div>
                <div className="pl-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Draw Eligible</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {g.eligibleForDrawCount} / {g.activeMemberCount}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Platform:{' '}
                  {g.platformFeeType === 'percentage'
                    ? `${(g.platformFeeValue / 100).toFixed(2)}%`
                    : formatCurrencyMinor(g.platformFeeValue, g.currency)}{' '}
                  · Mgmt:{' '}
                  {g.managementFeeType === 'percentage'
                    ? `${(g.managementFeeValue / 100).toFixed(2)}%`
                    : formatCurrencyMinor(g.managementFeeValue, g.currency)}
                </span>
                <div className="flex items-center gap-2">
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setEnrollGroupId(isEnrolling ? null : g.id)}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Enroll Member
                    </button>
                  ) : !alreadyEnrolled ? (
                    <button
                      type="button"
                      onClick={() => onEnrollMember(g.id, overview.currentMemberId)}
                      disabled={busyAction === `enroll-${g.id}`}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Apply to Join
                    </button>
                  ) : null}

                  {canDraw && g.poolBalanceMinor > 0 && g.eligibleForDrawCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => onRunDraw(g.id)}
                      disabled={busyAction === `draw-${g.id}`}
                      className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      {busyAction === `draw-${g.id}` ? 'Drawing...' : t.runDraw}
                    </button>
                  ) : null}
                </div>
              </div>

              {isEnrolling && canManage ? (
                <div className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <select
                    value={enrollMemberId}
                    onChange={(e) => setEnrollMemberId(Number(e.target.value))}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {overview.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.email})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      await onEnrollMember(g.id, enrollMemberId);
                      setEnrollGroupId(null);
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-teal-700"
                  >
                    Approve Seat
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
