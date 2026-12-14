import { formatCurrencyMinor } from '../lib/finance.ts';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface OverviewSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onNavigateTab: (tab: 'groups' | 'contributions' | 'draws' | 'members' | 'audit') => void;
  onSeedSample: () => Promise<void>;
  onRunDraw: (groupId: number) => Promise<void>;
  busyAction: string | null;
}

export function OverviewSection({
  locale,
  overview,
  onNavigateTab,
  onSeedSample,
  onRunDraw,
  busyAction,
}: OverviewSectionProps) {
  const t = TRANSLATIONS[locale];
  const curr = overview.workspace.defaultCurrency;
  const m = overview.metrics;
  const canManage = hasPermission(overview.role, 'group:manage');
  const canDraw = hasPermission(overview.role, 'draw:conduct');

  const kpis = [
    {
      label: t.kpiTotalContributions,
      value: formatCurrencyMinor(m.totalContributionsGrossMinor, curr),
      sub: `${overview.contributions.filter((c) => c.status === 'confirmed').length} confirmed`,
    },
    {
      label: t.kpiPlatformFees,
      value: formatCurrencyMinor(m.totalPlatformFeesMinor, curr),
      sub: 'Integer-precision ledger',
    },
    {
      label: t.kpiManagementFees,
      value: formatCurrencyMinor(m.totalManagementFeesMinor, curr),
      sub: 'Operator revenue',
    },
    {
      label: t.kpiAvailablePool,
      value: formatCurrencyMinor(m.availableGroupFundsMinor, curr),
      sub: `${overview.groupPerformance.filter((g) => g.status === 'active').length} active groups`,
    },
    {
      label: t.kpiOutstanding,
      value: formatCurrencyMinor(m.outstandingContributionsMinor, curr),
      sub: 'Current cycle due',
    },
    {
      label: t.kpiActiveMembers,
      value: String(m.activeMembersCount),
      sub: `${overview.memberships.filter((ms) => ms.status === 'approved').length} group seats`,
    },
    {
      label: t.kpiPayouts,
      value: `${m.completedPayoutsCount} / ${m.pendingPayoutsCount}`,
      sub: `${formatCurrencyMinor(m.completedPayoutsMinor, curr)} paid`,
    },
    {
      label: t.kpiRefundsCancelled,
      value: `${m.refundsCount} / ${m.cancelledMembershipsCount}`,
      sub: `${formatCurrencyMinor(m.refundsTotalMinor, curr)} refunded`,
    },
  ];

  return (
    <div className="space-y-8">
      {/* 8-Metric Structured Grid (Single Elevation, Hairline Borders) */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {kpis.map((item) => (
          <div key={item.label} className="p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="mt-2 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {item.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.sub}</p>
          </div>
        ))}
      </section>

      {/* Group-by-Group Financial Performance */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.groupPerformance}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {overview.workspace.name} · {overview.workspace.operatorType.replace('_', ' ')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {overview.groupPerformance.length === 0 && canManage ? (
              <button
                type="button"
                onClick={onSeedSample}
                disabled={busyAction === 'seed'}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {busyAction === 'seed' ? 'Loading...' : t.loadSampleData}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onNavigateTab('groups')}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              {canManage ? t.newGroup : t.navGroups}
            </button>
          </div>
        </div>

        {overview.groupPerformance.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {t.noGroupsTitle}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              {t.noGroupsDesc}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-6 py-3 font-medium">Group</th>
                  <th className="px-4 py-3 font-medium">Model / Cadence</th>
                  <th className="px-4 py-3 font-medium text-right">Round</th>
                  <th className="px-4 py-3 font-medium text-right">Members</th>
                  <th className="px-4 py-3 font-medium text-right">Total Gross</th>
                  <th className="px-4 py-3 font-medium text-right">Platform Fee</th>
                  <th className="px-4 py-3 font-medium text-right">Pool Balance</th>
                  <th className="px-4 py-3 font-medium text-right">Outstanding</th>
                  <th className="px-6 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {overview.groupPerformance.map((g) => (
                  <tr
                    key={g.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-6 py-3.5">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {locale === 'am' && g.nameAm ? g.nameAm : g.name}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {g.payoutMode === 'automatic' ? t.automatic : t.manual} · {g.currency}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                      {t[g.model]} · {t[g.cadence]}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {g.currentRound}/{g.totalRounds}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {g.activeMemberCount}/{g.maxMembers}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCurrencyMinor(g.totalGrossMinor, g.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatCurrencyMinor(g.totalPlatformFeeMinor, g.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                      {formatCurrencyMinor(g.poolBalanceMinor, g.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatCurrencyMinor(g.outstandingMinor, g.currency)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {canDraw && g.poolBalanceMinor > 0 && g.eligibleForDrawCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => onRunDraw(g.id)}
                          disabled={busyAction === `draw-${g.id}`}
                          className="rounded-md border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 whitespace-nowrap dark:border-teal-500 dark:text-teal-400 dark:hover:bg-teal-950"
                        >
                          {busyAction === `draw-${g.id}` ? 'Drawing...' : t.runDraw}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigateTab('contributions')}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap dark:text-slate-400 dark:hover:text-white"
                        >
                          View Ledger
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
