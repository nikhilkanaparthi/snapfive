import { getRequestConfig } from 'next-intl/server';

// Single locale for now; Hindi plugs in here later without touching components.
export default getRequestConfig(async () => {
  const locale = 'en';
  return { locale, messages: (await import(`@snap5/shared/messages/${locale}.json`)).default };
});
