import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';

interface WorkspaceModalProps {
  locale: Locale;
  isOpen: boolean;
  canClose: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    operatorType: 'commercial_operator' | 'company_operated';
    defaultCurrency: 'ETB' | 'USD' | 'EUR' | 'GBP';
    contactEmail: string;
    seedSample: boolean;
  }) => Promise<void>;
}

export function WorkspaceModal({
  locale,
  isOpen,
  canClose,
  onClose,
  onSubmit,
}: WorkspaceModalProps) {
  const t = TRANSLATIONS[locale];
  const [name, setName] = useState('');
  const [operatorType, setOperatorType] = useState<'commercial_operator' | 'company_operated'>(
    'commercial_operator',
  );
  const [defaultCurrency, setDefaultCurrency] = useState<'ETB' | 'USD' | 'EUR' | 'GBP'>('ETB');
  const [contactEmail, setContactEmail] = useState('');
  const [seedSample, setSeedSample] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSubmit({ name, operatorType, defaultCurrency, contactEmail, seedSample });
      setName('');
      setContactEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {t.createWorkspace}
          </h2>
          {canClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Operator / Company Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Addis Commercial Equb Cooperative"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Business Model
              </label>
              <select
                value={operatorType}
                onChange={(e) =>
                  setOperatorType(
                    e.target.value as 'commercial_operator' | 'company_operated',
                  )
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="commercial_operator">Commercial Operator</option>
                <option value="company_operated">Company Operated</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.currency}
              </label>
              <select
                value={defaultCurrency}
                onChange={(e) =>
                  setDefaultCurrency(e.target.value as 'ETB' | 'USD' | 'EUR' | 'GBP')
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="ETB">ETB (Ethiopian Birr)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Operations Contact Email
            </label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="finance@operator.et"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={seedSample}
              onChange={(e) => setSeedSample(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700"
            />
            <span>{t.loadSampleData}</span>
          </label>

          {error ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            {canClose ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Creating...' : t.createWorkspace}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
