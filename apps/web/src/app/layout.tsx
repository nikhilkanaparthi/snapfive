import { APP_NAME } from '@snap5/shared';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { Geist } from 'next/font/google';
import { Providers } from '@/components/auth/auth-provider';
import './globals.css';

// Type system: one family, Geist. Headings use heavy weights with tight tracking
// (see .font-display in globals.css); body and UI use regular/medium.
const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — Private event photo hosting`, template: `%s · ${APP_NAME}` },
  description:
    'Invite-only photo galleries for weddings, birthdays, corporate, school and festival events.',
  // Marketing pages are indexable; event galleries set noindex themselves.
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <html lang={locale} className={sans.variable}>
      <body className="min-h-screen font-sans">
        <NextIntlClientProvider messages={messages}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
