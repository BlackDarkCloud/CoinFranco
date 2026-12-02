'use client';
import { useActionState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from './ui';
import type { ActionState } from '@/lib/errors';

/**
 * Wraps a server action with translated error/success messages.
 * The action returns { error: 'code' } or { ok: 'namespace.key' }.
 */
export function ActionForm({
  action,
  children,
  className = 'space-y-5'
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const tErr = useTranslations('errors');
  const t = useTranslations();
  return (
    <form action={formAction} className={className}>
      {state?.error ? <Alert>{tErr(state.error as 'generic')}</Alert> : null}
      {state?.ok ? <Alert kind="success">{t(state.ok as 'common.saved')}</Alert> : null}
      {children}
    </form>
  );
}
