import { Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { hasPermission } from '../lib/rbac.ts';
import type { WorkspaceOverview } from '../types/platform.ts';

interface AuditBackupSectionProps {
  locale: Locale;
  overview: WorkspaceOverview;
  onExportCsv: (kind: 'payments' | 'fees' | 'draws' | 'audit') => Promise<void>;
  onRunBackupVerify: () => Promise<void>;
  busyAction: string | null;
}

export function AuditBackupSection({
  locale,
  overview,
  onExportCsv,
  onRunBackupVerify,
  busyAction,
}: AuditBackupSectionProps) {
  const t = TRANSLATIONS[locale];
  const canExport = hasPermission(overview.role, 'export:csv');
  const canVerifyBackup = hasPermission(overview.role, 'ops:backup');

  return (
    <div className="space-y-8">
      {/* CSV Bookkeeping Exports */}
      {canExport ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Bookkeeping & Compliance Exports
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Formula-safe CSV reports generated directly from PostgreSQL records
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onExportCsv('payments')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t.exportPaymentsCsv}
              </button>
              <button
                type="button"
                onClick={() => onExportCsv('fees')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t.exportFeesCsv}
              </button>
              <button
                type="button"
                onClick={() => onExportCsv('draws')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t.exportDrawsCsv}
              </button>
              <button
                type="button"
                onClick={() => onExportCsv('audit')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t.exportAuditCsv}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Backup Encryption & Signed Manifest Verification */}
      {canVerifyBackup ? (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Asymmetric Backup Encryption & Signed Manifest Checks
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                RSA-OAEP + AES-256-GCM public-key-only encryption with Ed25519 manifest signatures
              </p>
            </div>
            <button
              type="button"
              onClick={onRunBackupVerify}
              disabled={busyAction === 'backup-verify'}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              {busyAction === 'backup-verify' ? 'Verifying...' : t.verifyBackupNow}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-6 py-3 font-medium">Backup ID</th>
                  <th className="px-4 py-3 font-medium">Job / PG Version</th>
                  <th className="px-4 py-3 font-medium">Ciphertext SHA-256</th>
                  <th className="px-6 py-3 font-medium">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {overview.backupRuns.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                      Run a backup signature drill or execute npm run staging:drill to record verification evidence.
                    </td>
                  </tr>
                ) : (
                  overview.backupRuns.map((run) => (
                    <tr key={run.id}>
                      <td className="px-6 py-3 font-mono text-slate-900 dark:text-white">
                        {run.backupId}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {run.jobType} · {run.pgVersion}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {run.ciphertextSha256.slice(0, 24)}...
                      </td>
                      <td className="px-6 py-3">
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {run.verified ? 'Verified' : 'Failed'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Immutable Audit Trail */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Immutable Financial Audit Trail
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Append-only SHA-256 hash-chained records for draws, payouts, refunds, and removals
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              overview.auditChainValid
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {overview.auditChainValid ? (
              <>
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {t.auditChainValid}
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                {t.auditChainBroken}
              </>
            )}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Action / Entity</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Details</th>
                <th className="px-6 py-3 font-medium">Entry Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {overview.auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-6 text-center text-slate-500">
                    No audit records visible for your current role.
                  </td>
                </tr>
              ) : (
                overview.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-6 py-3">
                      <p className="font-mono font-medium text-slate-900 dark:text-white">
                        {log.action}
                      </p>
                      <p className="text-slate-500">
                        {log.entityType} #{log.entityId}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {log.actorEmail} · {log.actorRole}
                    </td>
                    <td className="px-4 py-3 max-w-md truncate font-mono text-[11px] text-slate-500">
                      {log.detailsJson}
                    </td>
                    <td className="px-6 py-3 font-mono text-[11px] text-slate-500">
                      {log.entryHash.slice(0, 18)}...
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
