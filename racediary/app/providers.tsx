'use client';
import { useEffect, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { PrefsProvider, usePrefs } from '@/lib/i18n';
import { ConfirmProvider } from '@/components/ui';
import { Shell } from '@/components/shell';
import { BASE } from '@/lib/util';
import { bootCloud } from '@/lib/cloud/boot';

function Toasts() {
  const { theme } = usePrefs();
  return <Toaster theme={theme} position="top-center" richColors closeButton toastOptions={{ style: { borderRadius: 16 } }} />;
}

function Boot() {
  useEffect(() => {
    bootCloud();
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => {});
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <PrefsProvider>
      <ConfirmProvider>
        <Boot />
        <Shell>{children}</Shell>
        <Toasts />
      </ConfirmProvider>
    </PrefsProvider>
  );
}
