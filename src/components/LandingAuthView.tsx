import { Lock, ShieldCheck, Globe } from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../lib/i18n.ts';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton.tsx';

interface LandingAuthViewProps {
  locale: Locale;
  onToggleLocale: (next: Locale) => void;
  onSignIn: () => void;
  signingIn: boolean;
  authError: string | null;
}

export function LandingAuthView({
  locale,
  onToggleLocale,
  onSignIn,
  signingIn,
  authError,
}: LandingAuthViewProps) {
  const t = TRANSLATIONS[locale];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-8 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
        >
          {t.brand}
        </a>

        <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-400">
          <a
            href="#models"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
          >
            {t.equb} · {t.susu}
          </a>
          <a
            href="#capabilities"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
          >
            {t.navAudit}
          </a>
          <a
            href="#capabilities"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
          >
            Telebirr & Cash
          </a>
          <a
            href="#platforms"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 dark:hover:text-white"
          >
            Web & Windows
          </a>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {signingIn ? '...' : t.signIn}
          </button>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-6 py-12 lg:py-16">
        {/* Locale Switcher toolbar below header */}
        <div className="mb-8 flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.heroKicker} · ETB / USD / EUR / GBP
          </p>
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onToggleLocale('en')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                locale === 'en'
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onToggleLocale('am')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                locale === 'am'
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              አማርኛ
            </button>
          </div>
        </div>

        {/* 2-Column Hero Split with equal height */}
        <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <h1
                className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                {t.heroTitle}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                {t.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="rounded-lg bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  {t.heroPrimaryCta}
                </button>
                <PWAInstallButton />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  PostgreSQL · Firebase Auth · RBAC
                </span>
              </div>

              {authError ? (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  {authError}
                </div>
              ) : null}
            </div>

            <div
              id="models"
              className="mt-10 grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 pt-6 dark:divide-slate-800 dark:border-slate-800"
            >
              <div className="pr-4">
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {t.equb}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Daily · Weekly · Monthly
                </p>
              </div>
              <div className="px-4">
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {t.chit_fund}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Fixed · % Admin Fee
                </p>
              </div>
              <div className="pl-4">
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {t.susu}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Auto · Manual Payout
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 lg:h-full dark:border-slate-800 dark:bg-slate-900">
              <img
                src="/src/assets/images/equb_platform_hero_1797251514696.jpg"
                alt="Adera Ledger modern cooperative financial studio"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-white">
                <p className="text-xs font-medium text-slate-200">
                  Equb · Chit Fund · Susu Operations
                </p>
                <p className="mt-1 font-display text-base font-semibold">
                  Central PostgreSQL ledger shared across Web and Windows Desktop
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid */}
        <section
          id="capabilities"
          className="mt-14 border-t border-slate-200 pt-10 dark:border-slate-800"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {t.heroCapabilitiesTitle}
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <Globe className="h-5 w-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.cap1Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {t.cap1Body}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <ShieldCheck
                className="h-5 w-5 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.cap2Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {t.cap2Body}
              </p>
            </div>
            <div
              id="platforms"
              className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <Lock className="h-5 w-5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.cap3Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {t.cap3Body}
              </p>
            </div>
          </div>
        </section>
      </main>
      <OfflineIndicator />
    </div>
  );
}
