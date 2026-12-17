import type { ReactNode } from 'react';
import { messages } from '@/lib/messages.pt-BR';

interface StateProps { title: string; description?: string; action?: { label: string; onClick: () => void }; children?: ReactNode }

function Box({ role, title, description, action }: StateProps & { role: 'status' | 'alert' }) {
  return (
    <div role={role} className="mx-auto max-w-md p-6 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-2 text-sm">{description}</p>}
      {action && <button type="button" onClick={action.onClick} className="mt-4 min-h-11 min-w-11 rounded px-4 py-2 bg-[var(--accent)] text-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2">{action.label}</button>}
    </div>
  );
}
export const StateEmpty = (p: StateProps) => <Box role="status" {...p} />;
export const StateLoading = (p: { slow?: boolean; onRetry?: () => void }) => (
  <Box role="status" title={p.slow ? messages.state.loadingSlow : messages.state.loading}
       action={p.slow && p.onRetry ? { label: messages.state.retry, onClick: p.onRetry } : undefined} />
);
export const StateError = (p: Omit<StateProps, 'title'> & { onRetry?: () => void }) => (
  <Box role="alert" title={messages.state.error} description={p.description}
       action={p.onRetry ? { label: messages.state.retry, onClick: p.onRetry } : undefined} />
);
export const StateOffline = (p: { keepsWorking?: string }) => (
  <Box role="status" title={messages.state.offline} description={p.keepsWorking} />
);
export const StateForbidden = () => <Box role="alert" title={messages.state.forbidden} description={messages.state.forbiddenHelp} />;
export const StateConsentNeeded = (p: { missing: string; unlocks: string; unchanged: string; onGo: () => void }) => (
  <Box role="alert" title={messages.state.consentNeeded(p.missing)}
       description={`${p.unlocks} ${p.unchanged}`} action={{ label: messages.state.consentGo, onClick: p.onGo }} />
);
