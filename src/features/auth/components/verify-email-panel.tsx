'use client';

import { useState } from 'react';
import { AlertCircle, MailCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { resendVerificationAction } from '@/features/auth/actions';

type State =
  | { kind: 'idle' }
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string };

export function VerifyEmailPanel({ email }: { email: string }) {
  const [value, setValue] = useState(email);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setState({ kind: 'idle' });
    try {
      const result = await resendVerificationAction(value.trim());
      if (result.error) {
        setState({ kind: 'error', message: result.error });
      } else if (result.success) {
        setState({ kind: 'success', message: result.success });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      {state.kind === 'success' ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-success/20 bg-success/10 px-3 py-2 text-sm text-success"
        >
          <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{state.message}</span>
        </p>
      ) : null}

      {state.kind === 'error' ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/20 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{state.message}</span>
        </p>
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="verify-email">Elektron pochta</Label>
          <Input
            id="verify-email"
            type="email"
            autoComplete="email"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
        </div>
        <Button type="submit" className="w-full" loading={pending} disabled={!value.trim()}>
          Xatni qayta yuborish
        </Button>
      </form>
    </div>
  );
}
