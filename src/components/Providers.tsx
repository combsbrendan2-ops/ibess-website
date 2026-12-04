'use client';
import { SessionProvider } from 'next-auth/react';
import { Toaster } from 'react-hot-toast';

// Global Client Providers
export default function Providers({
  children,
}: {
  children: React.ReactNode;
}) {

  return (
    <SessionProvider 
      refetchOnWindowFocus={false}
      refetchWhenOffline={false}
    >
      {children}
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'text-sm font-medium',
          style: { background: 'var(--color-panel)', color: 'var(--color-ink)' },
          success: {
            style: { background: 'var(--color-ledger-soft)', color: 'var(--color-ledger)' },
          },
          error: {
            style: { background: 'var(--color-alert-soft)', color: 'var(--color-alert)' },
          },
        }}
      />
    </SessionProvider>
  );
}
