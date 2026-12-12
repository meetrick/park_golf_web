import type { ReactNode } from 'react';

export type PlayStatus = 'ready' | 'moving' | 'holed' | 'penalty' | 'error';

export interface StatusMessageProps {
  readonly status: PlayStatus;
  readonly children: ReactNode;
}

export function StatusMessage({ status, children }: StatusMessageProps) {
  return (
    <p className={`pg-status pg-status--${status}`} role="status" aria-live="polite">
      <span className="pg-status__mark" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
