import { APP_NAME } from '@snap5/shared';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { Fraunces, Inter } from 'next/font/google';
import { Providers } from '@/components/auth/auth-provider';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans' });
const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['SOFT', 'opsz'],
});

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — Private event photo hosting`, template: `%s · ${APP_NAME}` },
  description:
    'Invite-only photo galleries for weddings, birthdays, corporate, school and festival events.',
  // Marketing pages are indexable; event galleries set noindex themselves.
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <html lang={locale} className={`${sans.variable} ${display.variable}`}>
      <body className="min-h-screen font-sans">
        <NextIntlClientProvider messages={messages}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
