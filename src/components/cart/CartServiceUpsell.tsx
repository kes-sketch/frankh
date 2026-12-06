'use client';

import Link from 'next/link';
import { useCartStore } from '@/store/cartStore';
import Price from '@/components/Price';
import {
  INSTALL_SERVICE_SLUG,
  isCartItemServiceEligible,
  type ServiceAddonProduct,
} from '@/lib/services';

interface CartServiceUpsellProps {
  serviceAddons?: ServiceAddonProduct[];
  compact?: boolean;
  onNavigate?: () => void;
}

export default function CartServiceUpsell({
  serviceAddons = [],
  compact = false,
  onNavigate,
}: CartServiceUpsellProps) {
  const { items, addItem } = useCartStore();

  if (!serviceAddons || serviceAddons.length === 0 || items.length === 0) {
    return null;
  }

  // Only suggest services if the cart contains at least one eligible large appliance
  const hasEligibleAppliance = items.some((item) =>
    isCartItemServiceEligible(item, serviceAddons)
  );
  if (!hasEligibleAppliance) {
    return null;
  }

  // Only show services not yet in the cart
  const missingServices = serviceAddons.filter(
    (service) => !items.some((i) => i.productId === service.id)
  );
  if (missingServices.length === 0) {
    return null;
  }

  const handleAddService = (service: ServiceAddonProduct) => {
    addItem({
      id: service.id,
      productId: service.id,
      title: service.title,
      price: service.price,
      image: service.image || '',
      quantity: 1,
      isServiceEligible: false,
    });
  };

  return (
    <div
      className={`rounded-xl border border-orange-200/90 bg-orange-50/50 ${
        compact ? 'p-3 mt-4' : 'p-4 mt-6'
      }`}
    >
      <div className="flex items-center gap-2 mb-2.5">
        <svg
          className="w-4 h-4 text-orange-600 shrink-0"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 10V3L4 14h7v7l9-11h-7z"
          />
        </svg>
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-800">
          Passende Services für Ihr Großgerät
        </h3>
      </div>

      <div className="space-y-2">
        {missingServices.map((service) => {
          const isInstall = service.slug === INSTALL_SERVICE_SLUG;
          return (
            <div
              key={service.id}
              className="flex items-center justify-between gap-2.5 bg-white border border-stone-200/90 rounded-lg p-2.5 shadow-2xs"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div
                  className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                    isInstall
                      ? 'bg-orange-50 text-orange-600 border border-orange-100'
                      : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                  }`}
                >
                  {isInstall ? (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"
                      />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <Link
                    href={`/produkt/${service.slug}`}
                    onClick={onNavigate}
                    className="text-xs font-bold text-stone-900 hover:text-red-600 transition line-clamp-1 block"
                  >
                    {service.title}
                  </Link>
                  <div className="flex items-center gap-2 mt-0.5">
                    {service.price === 0 ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-extrabold uppercase rounded bg-emerald-100 text-emerald-800">
                        {service.badge || 'KOSTENLOS'}
                      </span>
                    ) : (
                      <span className="text-xs font-extrabold text-stone-800">
                        + <Price amount={service.price} />
                      </span>
                    )}
                    {!compact && (
                      <span className="text-[11px] text-stone-500 truncate">
                        • {service.subtitle}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleAddService(service)}
                className="px-2.5 py-1.5 rounded-md bg-stone-900 hover:bg-red-600 text-white text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                + Hinzufügen
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
