import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  BookOpenCheck,
  Building2,
  Coins,
  LayoutDashboard,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { TRANSLATIONS, type Locale } from './lib/i18n.ts';
import { isStaffRole } from './lib/rbac.ts';
import type {
  UserRecord,
  WorkspaceMembershipSummary,
  WorkspaceOverview,
} from './types/platform.ts';
import { LandingAuthView } from './components/LandingAuthView.tsx';
import { WorkspaceModal } from './components/WorkspaceModal.tsx';
import { OverviewSection } from './components/OverviewSection.tsx';
import { GroupsSection } from './components/GroupsSection.tsx';
import { ContributionsSection } from './components/ContributionsSection.tsx';
import { DrawsPayoutsSection } from './components/DrawsPayoutsSection.tsx';
import { MembersWalletSection } from './components/MembersWalletSection.tsx';
import { AuditBackupSection } from './components/AuditBackupSection.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';

type NavTab = 'overview' | 'groups' | 'contributions' | 'draws' | 'members' | 'audit';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [locale, setLocale] = useState<Locale>('en');
  const [darkMode, setDarkMode] = useState(false);

  const [dbUser, setDbUser] = useState<UserRecord | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceMembershipSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null);
  const [overview, setOverview] = useState<WorkspaceOverview | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadSession = useCallback(async () => {
    if (!firebaseUser) return;
    setBannerError(null);
    try {
      const res = await authFetch('/api/session');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load session');
      setDbUser(data.user);
      setWorkspaces(data.workspaces);

      if (data.workspaces.length > 0) {
        setActiveWorkspaceId((prev) => {
          const exists = data.workspaces.some(
            (w: WorkspaceMembershipSummary) => w.workspaceId === prev,
          );
          return exists ? prev : data.workspaces[0].workspaceId;
        });
      } else {
        setActiveWorkspaceId(null);
        setOverview(null);
        setShowWorkspaceModal(true);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Session load error');
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (firebaseUser) {
      loadSession();
    } else {
      setDbUser(null);
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setOverview(null);
    }
  }, [firebaseUser, loadSession]);

  const loadOverview = useCallback(async (wsId: number) => {
    setLoadingWorkspace(true);
    setBannerError(null);
    try {
      const res = await authFetch(`/api/workspaces/${wsId}/overview`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load workspace');
      setOverview(data);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load workspace overview');
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (activeWorkspaceId) {
      loadOverview(activeWorkspaceId);
    }
  }, [activeWorkspaceId, loadOverview]);

  async function handleSignIn() {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSigningIn(false);
    }
  }

  async function apiAction<T>(
    actionKey: string,
    url: string,
    init: RequestInit,
    successMsg?: string,
  ): Promise<T> {
    setBusyAction(actionKey);
    setBannerError(null);
    setBannerNotice(null);
    try {
      const res = await authFetch(url, init);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Request failed');
      }
      if (successMsg) setBannerNotice(successMsg);
      if (activeWorkspaceId) {
        await loadOverview(activeWorkspaceId);
      }
      return data as T;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      setBannerError(msg);
      throw err;
    } finally {
      setBusyAction(null);
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-400">
        Loading...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LandingAuthView
        locale={locale}
        onToggleLocale={setLocale}
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const t = TRANSLATIONS[locale];
  const staffMode = overview ? isStaffRole(overview.role) : true;

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; show: boolean }> =
    [
      { id: 'overview', label: t.navOverview, icon: LayoutDashboard, show: true },
      { id: 'groups', label: t.navGroups, icon: Building2, show: true },
      { id: 'contributions', label: t.navContributions, icon: Coins, show: true },
      { id: 'draws', label: t.navDraws, icon: ArrowLeftRight, show: true },
      { id: 'members', label: t.navMembers, icon: Users, show: true },
      { id: 'audit', label: t.navAudit, icon: ShieldCheck, show: staffMode },
    ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Left Sidebar (260px desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white px-4 py-5 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="px-2">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {t.brand}
            </span>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Equb · Chit Fund · Susu
            </p>
          </div>

          {/* Workspace Switcher */}
          <div className="mt-6">
            <label className="block px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Operator Workspace
            </label>
            <div className="mt-1.5 flex items-center gap-1.5">
              <select
                value={activeWorkspaceId ?? ''}
                onChange={(e) => setActiveWorkspaceId(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {workspaces.map((w) => (
                  <option key={w.workspaceId} value={w.workspaceId}>
                    {w.name} ({w.role})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(true)}
                title={t.createWorkspace}
                className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <nav className="mt-6 space-y-1">
            {navItems
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <p className="truncate px-2 text-xs font-medium text-slate-900 dark:text-white">
            {dbUser?.fullName || firebaseUser.displayName || firebaseUser.email}
          </p>
          <p className="truncate px-2 text-[11px] text-slate-500">{firebaseUser.email}</p>
          <button
            type="button"
            onClick={() => logOut()}
            className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {t.signOut}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Contextual Workspace Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <BookOpenCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span className="font-medium text-slate-900 dark:text-white">
              {overview?.workspace.name ?? t.brand}
            </span>
            <span aria-hidden="true">/</span>
            <span>{navItems.find((i) => i.id === activeTab)?.label}</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  locale === 'en'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale('am')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  locale === 'am'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                አማ
              </button>
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setShowWorkspaceModal(true)}
              className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              {t.createWorkspace}
            </button>
          </div>
        </header>

        {/* Mobile Tab Bar */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden dark:border-slate-800 dark:bg-slate-900">
          {navItems
            .filter((item) => item.show)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6 lg:p-8">
          {bannerError ? (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
            >
              {bannerError}
            </div>
          ) : null}

          {bannerNotice ? (
            <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              {bannerNotice}
            </div>
          ) : null}

          {workspaces.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.noWorkspaceTitle}
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-400">
                {t.noWorkspaceDesc}
              </p>
              <button
                type="button"
                onClick={() => setShowWorkspaceModal(true)}
                className="mt-6 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {t.createWorkspace}
              </button>
            </div>
          ) : loadingWorkspace && !overview ? (
            <div className="space-y-4">
              <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
              <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            </div>
          ) : overview ? (
            <>
              {activeTab === 'overview' ? (
                <OverviewSection
                  locale={locale}
                  overview={overview}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onSeedSample={async () => {
                    await apiAction(
                      'seed',
                      `/api/workspaces/${overview.workspace.id}/seed-sample`,
                      { method: 'POST' },
                      'Sample Equb & Susu groups loaded.',
                    );
                  }}
                  onRunDraw={async (groupId) => {
                    await apiAction(
                      `draw-${groupId}`,
                      `/api/workspaces/${overview.workspace.id}/groups/${groupId}/draw`,
                      { method: 'POST' },
                      'Cryptographic draw completed and verified.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}

              {activeTab === 'groups' ? (
                <GroupsSection
                  locale={locale}
                  overview={overview}
                  onCreateGroup={async (payload) => {
                    await apiAction(
                      'create-group',
                      `/api/workspaces/${overview.workspace.id}/groups`,
                      { method: 'POST', body: JSON.stringify(payload) },
                      'Savings group created.',
                    );
                  }}
                  onEnrollMember={async (groupId, workspaceMemberId) => {
                    await apiAction(
                      `enroll-${groupId}`,
                      `/api/workspaces/${overview.workspace.id}/groups/${groupId}/enroll`,
                      { method: 'POST', body: JSON.stringify({ workspaceMemberId }) },
                      'Member enrolled in group.',
                    );
                  }}
                  onRunDraw={async (groupId) => {
                    await apiAction(
                      `draw-${groupId}`,
                      `/api/workspaces/${overview.workspace.id}/groups/${groupId}/draw`,
                      { method: 'POST' },
                      'Cryptographic draw completed.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}

              {activeTab === 'contributions' ? (
                <ContributionsSection
                  locale={locale}
                  overview={overview}
                  onSubmitContribution={async (payload) => {
                    await apiAction(
                      'contribute',
                      `/api/workspaces/${overview.workspace.id}/contributions`,
                      { method: 'POST', body: JSON.stringify(payload) },
                      'Contribution recorded.',
                    );
                  }}
                  onVerifyContribution={async (contributionId, decision) => {
                    await apiAction(
                      `verify-${contributionId}`,
                      `/api/workspaces/${overview.workspace.id}/contributions/${contributionId}/verify`,
                      { method: 'POST', body: JSON.stringify({ decision }) },
                      decision === 'confirm'
                        ? 'Payment confirmed and receipt dispatched.'
                        : 'Payment rejected.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}

              {activeTab === 'draws' ? (
                <DrawsPayoutsSection
                  locale={locale}
                  overview={overview}
                  onRunDraw={async (groupId) => {
                    await apiAction(
                      `draw-${groupId}`,
                      `/api/workspaces/${overview.workspace.id}/groups/${groupId}/draw`,
                      { method: 'POST' },
                      'Cryptographic draw completed.',
                    );
                  }}
                  onDisbursePayout={async (payoutId, disbursementMethod, disbursementReference) => {
                    await apiAction(
                      `payout-${payoutId}`,
                      `/api/workspaces/${overview.workspace.id}/payouts/${payoutId}/disburse`,
                      {
                        method: 'POST',
                        body: JSON.stringify({ disbursementMethod, disbursementReference }),
                      },
                      'Payout disbursed.',
                    );
                  }}
                  onProcessRefund={async (payload) => {
                    await apiAction(
                      'refund',
                      `/api/workspaces/${overview.workspace.id}/memberships/${payload.membershipId}/refund`,
                      { method: 'POST', body: JSON.stringify(payload) },
                      'Member exit and eligible refund processed.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}

              {activeTab === 'members' ? (
                <MembersWalletSection
                  locale={locale}
                  overview={overview}
                  onAddMember={async (payload) => {
                    await apiAction(
                      'add-member',
                      `/api/workspaces/${overview.workspace.id}/members`,
                      { method: 'POST', body: JSON.stringify(payload) },
                      'Member registered.',
                    );
                  }}
                  onUpdateMember={async (memberId, patch) => {
                    await apiAction(
                      `member-${memberId}`,
                      `/api/workspaces/${overview.workspace.id}/members/${memberId}`,
                      { method: 'PATCH', body: JSON.stringify(patch) },
                      'Member updated.',
                    );
                  }}
                  onTopUpWallet={async (workspaceMemberId, currency, amountMinor) => {
                    await apiAction(
                      'topup',
                      `/api/workspaces/${overview.workspace.id}/wallets/deposit`,
                      {
                        method: 'POST',
                        body: JSON.stringify({ workspaceMemberId, currency, amountMinor }),
                      },
                      'Deposit wallet credited.',
                    );
                  }}
                  onSelfLeave={async (membershipId) => {
                    await apiAction(
                      `leave-${membershipId}`,
                      `/api/workspaces/${overview.workspace.id}/memberships/${membershipId}/refund`,
                      {
                        method: 'POST',
                        body: JSON.stringify({
                          exitType: 'left',
                          reason: 'Member self-exit',
                          disbursementMethod: 'platform_deposit',
                        }),
                      },
                      'Left group and credited eligible refund to wallet.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}

              {activeTab === 'audit' ? (
                <AuditBackupSection
                  locale={locale}
                  overview={overview}
                  onExportCsv={async (kind) => {
                    const res = await authFetch(
                      `/api/workspaces/${overview.workspace.id}/exports/${kind}.csv`,
                    );
                    if (!res.ok) {
                      const err = await res.json();
                      setBannerError(err.error || 'CSV export failed');
                      return;
                    }
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `workspace-${overview.workspace.id}-${kind}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  }}
                  onRunBackupVerify={async () => {
                    await apiAction(
                      'backup-verify',
                      `/api/workspaces/${overview.workspace.id}/backups/verify`,
                      { method: 'POST' },
                      'Backup asymmetric encryption and Ed25519 manifest verified.',
                    );
                  }}
                  busyAction={busyAction}
                />
              ) : null}
            </>
          ) : null}
        </main>
      </div>

      <WorkspaceModal
        locale={locale}
        isOpen={showWorkspaceModal}
        canClose={workspaces.length > 0}
        onClose={() => setShowWorkspaceModal(false)}
        onSubmit={async (payload) => {
          const res = await authFetch('/api/workspaces', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to create workspace');
          setShowWorkspaceModal(false);
          await loadSession();
          setActiveWorkspaceId(data.workspace.id);
        }}
      />
      <OfflineIndicator />
    </div>
  );
}
