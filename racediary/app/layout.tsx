import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata: Metadata = {
  title: 'RaceDiary',
  description: 'Alpine ski racing training diary: training days, races, videos, snow, weather, equipment and progress.',
  applicationName: 'RaceDiary',
  manifest: `${base}/manifest.webmanifest`,
  icons: { icon: `${base}/icons/icon-192.png`, apple: `${base}/icons/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: 'RaceDiary', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#050506',
};

const noFlash = `try{var t=localStorage.getItem('rd.theme');if(t!=='light'){document.documentElement.classList.add('dark')}else{document.documentElement.style.colorScheme='light'}}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: noFlash }} />
        {/* first visit on a phone: how to add RaceDiary to the Home Screen (public/home-guide.js) */}
        <script src={`${base}/home-guide.js?v=2026-12-18c`} data-key="diary" data-lang="auto" data-lang-store="rd.lang"
          data-again="You can open this guide again in Settings." data-again-pl="Ten przewodnik otworzysz też w Ustawieniach." defer />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
