export interface ShippingMethodItem {
  id: string;
  type: string;
  rate: number;
  minOrderAmount?: number | null;
}

export function isStorePickupMethod(method: Pick<ShippingMethodItem, 'type'>): boolean {
  const t = (method.type || '').toLowerCase();
  return (
    t.includes('collect') ||
    t.includes('abhol') ||
    t.includes('magasin') ||
    t.includes('showroom') ||
    t.includes('tienda') ||
    t.includes('pickup')
  );
}

export function isFreeShippingMethod(method: Pick<ShippingMethodItem, 'type' | 'rate'>): boolean {
  if (isStorePickupMethod(method)) return false;
  const t = (method.type || '').toLowerCase();
  return (
    method.rate === 0 ||
    t.includes('kostenlos') ||
    t.includes('gratuit') ||
    t.includes('free') ||
    t.includes('gratis')
  );
}

export function isStandardShippingMethod(method: Pick<ShippingMethodItem, 'type' | 'rate'>): boolean {
  if (isFreeShippingMethod(method) || isStorePickupMethod(method)) return false;
  const t = (method.type || '').toLowerCase();
  return t.includes('standard');
}

/**
 * Filters and sorts shipping methods for a zone based on cart subtotal:
 * 1. Excludes methods whose minOrderAmount is not met (subtotal < minOrderAmount).
 * 2. When a free shipping option is unlocked (e.g. >= 150 € in Germany), hides
 *    standard paid shipping so standard shipping only shows below the threshold.
 * 3. Orders free shipping first, then standard, then express / others.
 */
export function getEligibleShippingMethods<T extends ShippingMethodItem>(
  methods: T[],
  subtotal: number
): T[] {
  const byThreshold = (methods || []).filter((m) => {
    if (m.minOrderAmount && m.minOrderAmount > 0) {
      return subtotal >= m.minOrderAmount;
    }
    return true;
  });

  const hasEligibleFreeShipping = byThreshold.some((m) => isFreeShippingMethod(m));

  const filtered = hasEligibleFreeShipping
    ? byThreshold.filter((m) => !isStandardShippingMethod(m))
    : byThreshold;

  return [...filtered].sort((a, b) => {
    const aRank = isFreeShippingMethod(a) ? 0 : isStandardShippingMethod(a) ? 1 : 2;
    const bRank = isFreeShippingMethod(b) ? 0 : isStandardShippingMethod(b) ? 1 : 2;
    if (aRank !== bRank) return aRank - bRank;
    return a.rate - b.rate;
  });
}

/**
 * Picks the default shipping zone (prioritizes Deutschland / Germany if available).
 */
export function getDefaultShippingZone<T extends { name: string }>(zones: T[]): T | undefined {
  if (!zones || zones.length === 0) return undefined;
  return (
    zones.find((z) => {
      const n = z.name.trim().toLowerCase();
      return n === 'deutschland' || n === 'germany' || n === 'allemagne';
    }) || zones[0]
  );
}
