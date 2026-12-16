'use client';

import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
  return (
    <SonnerToaster
      position="top-right"
      toastOptions={{
        classNames: {
          toast:
            'rounded-lg border border-border bg-card text-navy shadow-raised text-sm',
          description: 'text-muted-foreground',
          actionButton: 'bg-navy text-white',
          cancelButton: 'bg-mist text-navy',
        },
      }}
    />
  );
}
