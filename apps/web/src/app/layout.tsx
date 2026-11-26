import { APP_NAME } from '@snap5/shared';
import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { Cormorant_Garamond, Manrope } from 'next/font/google';
import { Providers } from '@/components/auth/auth-provider';
import './globals.css';

// Type system: high-contrast editorial serif for display, refined geometric sans for UI.
const sans = Manrope({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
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
