import { getRequestConfig } from 'next-intl/server';
import { headers } from 'next/headers';
import { getCachedSettings } from '@/lib/cache';

export default getRequestConfig(async () => {
  // Fetch language settings from 1-hour cached settings (avoids 2 uncached DB queries on every single page!)
  let activeLanguage = 'de';
  let translationScope = 'all'; // 'frontend_only', 'admin_only', 'all'

  try {
    const settings = await getCachedSettings();
    if (settings.active_language) activeLanguage = settings.active_language;
    if (settings.translation_scope) translationScope = settings.translation_scope;
  } catch (error) {
    console.error('Failed to fetch cached i18n settings', error);
  }

  // Only inspect request headers when scope actually differs between admin and storefront.
  // Calling headers() unconditionally forces EVERY page in Next.js to opt out of ISR / edge caching!
  let locale = activeLanguage || 'de';
  if (translationScope !== 'all') {
    let pathname = '/';
    try {
      const headersList = await headers();
      pathname = headersList.get('x-pathname') || '/';
    } catch {
      pathname = '/';
    }
    const isAdminRoute = pathname.startsWith('/admin');
    if (translationScope === 'frontend_only') {
      locale = isAdminRoute ? 'de' : activeLanguage;
    } else if (translationScope === 'admin_only') {
      locale = isAdminRoute ? activeLanguage : 'de';
    }
  }

  let messages;
  if (locale === 'pt') {
    messages = (await import('../../messages/pt.json')).default;
  } else if (locale === 'fr') {
    messages = (await import('../../messages/fr.json')).default;
  } else if (locale === 'es') {
    messages = (await import('../../messages/es.json')).default;
  } else if (locale === 'de') {
    messages = (await import('../../messages/de.json')).default;
  } else if (locale === 'en') {
    messages = (await import('../../messages/en.json')).default;
  } else {
    messages = (await import('../../messages/de.json')).default;
  }

  return {
    locale,
    messages,
  };
});
