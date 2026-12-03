import type { ReactNode } from 'react';
import { Logo } from './logo';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="container flex justify-center py-12 sm:py-20">
      <div className="w-full max-w-md">
        <div className="card overflow-hidden">
          <div className="kente h-1.5" aria-hidden />
          <div className="p-6 sm:p-8">
            <Logo emblem className="mb-4 h-12" />
            <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-sm text-ink-500">{subtitle}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
        </div>
        {footer ? <div className="mt-6 text-center text-sm text-ink-500">{footer}</div> : null}
      </div>
    </div>
  );
}
