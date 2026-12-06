export const INSTALL_SERVICE_SLUG = 'installationsservice';
export const DISPOSAL_SERVICE_SLUG = 'abholung-des-alten-haushaltsgeraets';

export const SERVICE_PRODUCT_SLUGS = [
  INSTALL_SERVICE_SLUG,
  DISPOSAL_SERVICE_SLUG,
] as const;

export interface ServiceAddonProduct {
  id: string;
  title: string;
  slug: string;
  price: number;
  image: string;
  subtitle: string;
  badge?: string;
}

const ELIGIBLE_CATEGORY_SLUGS = new Set([
  'grosse-haushaltsgeraete',
  'waschmaschinen',
  'frontlader-waschmaschinen',
  'toplader-waschmaschinen',
  'waschtrockner',
  'freistehende-waschtrockner',
  'trockner',
  'waermepumpentrockner',
  'kondenstrockner',
  'ablufttrockner',
  'kleine-trockner',
  'geschirrspueler',
  'einbau-geschirrspueler',
  'vollintegrierbare-geschirrspueler',
  'teilintegrierbare-geschirrspueler',
  'unterbaugeschirrspueler',
  'freistehende-geschirrspueler',
  'standgeschirrspueler',
  'tischgeschirrspueler',
  'xxl-geschirrspueler',
  'herde',
  'einbauherdsets',
  'einbau-induktionsherd',
  'einbau-elektroherd',
  'elektroherde',
  'glaskeramik-herd',
  'induktionsherde',
  'gasherde',
  'kochfelder',
  'induktions-kochfelder',
  'glaskeramik-kochfelder',
  'gas-kochfelder',
  'elektrokochfelder',
  'dunstabzugshauben',
  'kuehlen-gefrieren',
  'kuehlschraenke',
  'kuehl-gefrierkombinationen',
  'freistehende-kuehl-gefrierkombination',
  'french-door-kuehlschraenke',
  'side-by-side-kuehlgefrierkombinationen',
  'kuehlschraenke-mit-eiswuerfelspender',
  'kuehlschrank-mit-gefrierfach',
  'gefrierschraenke-freistehend',
  'heizen-klima',
  'split-klimaanlagen',
  'mobile-klimaanlagen-klimageraete',
  'einbau-mikrowellen',
]);

const APPLIANCE_TITLE_REGEX =
  /(waschmaschine|waschtrockner|frontlader|toplader|w[äa]rmepumpentrockner|kondenstrockner|ablufttrockner|trockner|geschirrsp[üu]ler|sp[üu]lmaschine|einbauherd|elektroherd|induktionsherd|gasherd|glaskeramikherd|backofen|kochfeld|induktionskochfeld|dunstabzug|k[üu]hlschrank|k[üu]hl-gefrier|gefrierschrank|side-by-side|french door|klimaanlage|klimager[äa]t|einbaumikrowelle|einbau-mikrowelle)/i;

const EXCLUDED_TITLE_REGEX =
  /(installationsservice|abholung des alten|dienstleistung|ps5|playstation|nintendo|switch|xbox|headset|lenkrad|controller|kaffeevollautomat|espressomaschine|saugroboter|staubsauger|k[üu]chenmaschine|waschmaschinenzubeh[öo]r)/i;

/**
 * Checks whether a product on the Product Detail page should offer
 * the optional installation & old-appliance pickup services.
 */
export function isProductEligibleForServices(product: {
  slug?: string | null;
  title?: string | null;
  categories?: Array<{ slug?: string | null; name?: string | null }>;
}): boolean {
  const slug = (product.slug || '').toLowerCase();
  if (
    slug === INSTALL_SERVICE_SLUG ||
    slug === DISPOSAL_SERVICE_SLUG
  ) {
    return false;
  }

  const cats = product.categories || [];
  // Never show on service items themselves
  if (cats.some((c) => (c.slug || '').toLowerCase() === 'dienstleistung')) {
    return false;
  }

  // Primary check: matches large household appliance or built-in microwave categories
  if (cats.some((c) => c.slug && ELIGIBLE_CATEGORY_SLUGS.has(c.slug.toLowerCase()))) {
    return true;
  }

  // Secondary check: title clearly indicates a large appliance
  const title = product.title || '';
  if (APPLIANCE_TITLE_REGEX.test(title) && !EXCLUDED_TITLE_REGEX.test(title)) {
    return true;
  }

  return false;
}

/**
 * Checks whether a CartItem is itself one of the optional services.
 */
export function isCartItemService(
  item: { productId?: string; title?: string },
  serviceAddons: ServiceAddonProduct[]
): boolean {
  if (item.productId && serviceAddons.some((s) => s.id === item.productId)) {
    return true;
  }
  const t = (item.title || '').toLowerCase();
  return t.includes('installationsservice') || t.includes('abholung des alten');
}

/**
 * Checks whether a CartItem (added from product page OR quick-buy card)
 * represents a large appliance eligible for installation / disposal upsell in Cart.
 */
export function isCartItemServiceEligible(
  item: { productId?: string; title?: string; isServiceEligible?: boolean },
  serviceAddons: ServiceAddonProduct[]
): boolean {
  if (isCartItemService(item, serviceAddons)) return false;
  if (item.isServiceEligible === true) return true;
  if (item.isServiceEligible === false) return false;

  // Fallback for items added from homepage/shop cards without explicit flag
  const title = item.title || '';
  return APPLIANCE_TITLE_REGEX.test(title) && !EXCLUDED_TITLE_REGEX.test(title);
}

export function getServiceDisplayMeta(slug: string): { subtitle: string; badge?: string } {
  if (slug === INSTALL_SERVICE_SLUG) {
    return {
      subtitle: 'Fachgerechter Anschluss & Inbetriebnahme Ihres Neugeräts bei Lieferung',
    };
  }
  if (slug === DISPOSAL_SERVICE_SLUG) {
    return {
      subtitle: 'Bequeme Mitnahme & umweltgerechte Entsorgung Ihres Altgeräts',
      badge: 'KOSTENLOS',
    };
  }
  return { subtitle: 'Optionaler Zusatzservice' };
}
