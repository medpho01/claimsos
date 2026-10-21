/**
 * Shared chrome for the public legal pages (/privacy, /terms).
 *
 * PUBLIC ON PURPOSE. These are registered outside PrivateRoute in App.tsx.
 * Google fetches them anonymously during OAuth verification, and a page behind
 * a session fails that check — the app was already rejected once for exactly
 * this class of problem.
 *
 * The canonical copies live on finclarity.ai; these exist so the domain a
 * hospital is actually looking at carries its own terms. Keep the two in step
 * — two versions of a privacy policy is worse than one in the wrong place.
 */

import React, { useEffect } from 'react';

interface LegalLayoutProps {
  title: string;
  updated: string;
  lede: React.ReactNode;
  canonical: string;
  children: React.ReactNode;
}

export const LegalLayout: React.FC<LegalLayoutProps> = ({
  title,
  updated,
  lede,
  canonical,
  children,
}) => {
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} — Finclarity`;

    // Point search engines at the finclarity.ai copy so the duplicate does not
    // compete with it.
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = canonical;
    document.head.appendChild(link);

    return () => {
      document.title = prev;
      document.head.removeChild(link);
    };
  }, [title, canonical]);

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950">
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <a
          href="https://finclarity.ai"
          className="inline-block text-[11px] font-medium uppercase tracking-[0.3em]
                     text-slate-900 hover:text-brand-600 dark:text-slate-100 dark:hover:text-brand-400"
        >
          Finclarity
        </a>

        <p className="mt-12 text-[11px] font-medium uppercase tracking-[0.2em] text-brand-600 dark:text-brand-400">
          Legal
        </p>
        <h1 className="mt-3 text-4xl font-normal tracking-tight text-slate-900 dark:text-white sm:text-5xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{updated}</p>

        <div className="mt-7 text-[17px] leading-relaxed text-slate-700 dark:text-slate-300">{lede}</div>

        <div
          className="legal-body mt-4 text-[15.5px] leading-[1.75] text-slate-700 dark:text-slate-300
                     [&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-normal [&_h2]:tracking-tight
                     [&_h2]:text-slate-900 dark:[&_h2]:text-white
                     [&_h3]:mt-7 [&_h3]:mb-2 [&_h3]:text-[15px] [&_h3]:font-semibold
                     [&_h3]:text-slate-900 dark:[&_h3]:text-white
                     [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:my-2
                     [&_strong]:font-semibold [&_strong]:text-slate-900 dark:[&_strong]:text-white
                     [&_a]:text-brand-600 [&_a]:underline [&_a]:underline-offset-2
                     dark:[&_a]:text-brand-400"
        >
          {children}
        </div>

        <div className="mt-16 flex flex-wrap justify-between gap-4 border-t border-slate-200
                        pt-6 text-[13px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>© 2026 Finclarity</span>
          <span className="space-x-2">
            <a href="/privacy" className="hover:text-brand-600 dark:hover:text-brand-400">Privacy</a>
            <span>·</span>
            <a href="/terms" className="hover:text-brand-600 dark:hover:text-brand-400">Terms</a>
            <span>·</span>
            <a href="https://finclarity.ai" className="hover:text-brand-600 dark:hover:text-brand-400">
              finclarity.ai
            </a>
          </span>
        </div>
      </div>
    </div>
  );
};

/** Highlighted paragraph — used for the Limited Use and no-adjudication notices. */
export const Callout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="my-6 rounded-r-md border-l-2 border-brand-500 bg-brand-50/60 px-5 py-4
                  dark:bg-brand-500/10">
    <p className="!mb-0">{children}</p>
  </div>
);

/** One OAuth scope and the reason we ask for it. */
export const Scope: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-5 py-4
                  dark:border-slate-800 dark:bg-slate-900">
    <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[13px] text-slate-900
                     dark:bg-slate-800 dark:text-slate-100">
      {name}
    </code>
    <p className="!mb-0 mt-2">{children}</p>
  </div>
);

export default LegalLayout;
