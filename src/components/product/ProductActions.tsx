'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCartStore } from '@/store/cartStore';
import { useWishlistStore } from '@/store/wishlistStore';
import { useCurrency } from '@/components/CurrencyProvider';
import { useTranslations } from 'next-intl';
import Image from "next/image";
import { INSTALL_SERVICE_SLUG, type ServiceAddonProduct } from '@/lib/services';

interface ProductActionsProps {
  product: {
    id: string;
    title: string;
    price: number;
    compareAtPrice?: number | null;
    type: string;
    stock: number | null;
    images: string[];
    attributes?: { name: string; options: string[] }[];
    variations?: { id: string; price: string; stock?: string; image?: string; attributes: Record<string, string> }[];
    forceSales?: any[];
    saleTogether?: any[];
  };
  enableBuyNow?: boolean;
  onVariationChange?: (image: string | null) => void;
  shippingInfo?: string[];
  contactSlug?: string;
  serviceAddons?: ServiceAddonProduct[];
}

export default function ProductActions({ product, enableBuyNow = false, onVariationChange, shippingInfo, contactSlug = 'contact', serviceAddons = [] }: ProductActionsProps) {
  const [quantity, setQuantity] = useState(1);
  const router = useRouter();
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const { formatPrice } = useCurrency();
  const [addedItemName, setAddedItemName] = useState<string | null>(null);
  const [wishlistedItemName, setWishlistedItemName] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [selectedSaleTogether, setSelectedSaleTogether] = useState<string[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const actionButtonsRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const t = useTranslations('Product');

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    if (!actionButtonsRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    observer.observe(actionButtonsRef.current);
    return () => observer.disconnect();
  }, []);
  
  const cartStore = useCartStore();
  const wishlistStore = useWishlistStore();
  
  const isWishlisted = wishlistStore.hasItem(product.id);

  // For variable products, we check if a variation matches the selected attributes
  const isVariable = product.type === 'VARIABLE';
  const attributes = product.attributes || [];
  const variations = product.variations || [];

  let currentVariation: { id: string; price: string; stock?: string; image?: string; attributes: Record<string, string> } | null = null;
  if (isVariable && Object.keys(selectedAttributes).length === attributes.length) {
    currentVariation = variations.find(v => {
      return Object.entries(selectedAttributes).every(([key, value]) => v.attributes[key] === value);
    }) || null;
  }

  // Notifier le parent de l'image de la variation courante
  useEffect(() => {
    if (onVariationChange) {
      onVariationChange(currentVariation?.image || null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVariation?.id]);

  // Prix et stock dynamiques
  const currentPrice = currentVariation ? parseFloat(currentVariation.price) : product.price;
  const currentStock = currentVariation 
    ? (currentVariation.stock ? parseInt(currentVariation.stock) : null) 
    : product.stock;

  const getCartItemBase = (prod: any, price: number, qty: number = 1, currentVar: any = null, attrs: any = undefined) => ({
    id: currentVar ? `${prod.id}-${currentVar.id}` : prod.id,
    productId: prod.id,
    variationId: currentVar?.id,
    title: prod.title,
    price: price,
    image: currentVar?.image || prod.images?.[0] || '',
    quantity: qty,
    attributes: attrs,
  });

  const getLinkedItemsForCart = (qty: number) => {
    // Les forceSales sont forcés et prennent la quantité du produit principal
    const fsItems = (product.forceSales || []).map(fs => getCartItemBase(fs, fs.price, qty));
    
    // Les saleTogether cochés
    const stItems = (product.saleTogether || [])
      .filter(st => selectedSaleTogether.includes(st.id))
      .map(st => getCartItemBase(st, st.price, 1)); // ou `qty` selon la logique métier, mettons 1 par défaut pour un accessoire

    return [...fsItems, ...stItems];
  };

  const getSelectedServiceItemsForCart = () => {
    return serviceAddons
      .filter(s => selectedServices.includes(s.id))
      .map(s => ({
        id: s.id,
        productId: s.id,
        title: s.title,
        price: s.price,
        image: s.image || '',
        quantity: 1,
        isServiceEligible: false,
      }));
  };

  const handleAddToCart = () => {
    if (isVariable && !currentVariation) {
      alert(t('select_options_cart'));
      return;
    }

    const mainItem = {
      ...getCartItemBase(product, currentPrice, quantity, currentVariation, currentVariation ? selectedAttributes : undefined),
      isServiceEligible: serviceAddons.length > 0,
    };
    const linkedItems = getLinkedItemsForCart(quantity);
    const serviceItems = getSelectedServiceItemsForCart();
    
    cartStore.addItem(mainItem, linkedItems, serviceItems);
    cartStore.setIsOpen(true);
    setSelectedServices([]);
    
    setAddedItemName(product.title);
    setTimeout(() => {
      setAddedItemName(null);
    }, 5000);
  };

  const handleBuyNow = () => {
    if (isVariable && !currentVariation) {
      alert(t('select_options_buy'));
      return;
    }

    const mainItem = {
      ...getCartItemBase(product, currentPrice, quantity, currentVariation, currentVariation ? selectedAttributes : undefined),
      isServiceEligible: serviceAddons.length > 0,
    };
    const linkedItems = getLinkedItemsForCart(quantity);
    const serviceItems = getSelectedServiceItemsForCart();
    
    cartStore.addItem(mainItem, linkedItems, serviceItems);
    setSelectedServices([]);
    
    router.push('/checkout');
  };

  const notificationPortal = isClient ? document.getElementById('cart-notification-portal') : null;

  const handleToggleWishlist = () => {
    const wasWishlisted = wishlistStore.hasItem(product.id);
    wishlistStore.toggleItem(product.id);
    
    // Only show notification and open drawer when ADDING to wishlist
    if (!wasWishlisted) {
      setWishlistedItemName(product.title);
      wishlistStore.setIsOpen(true);
      setTimeout(() => {
        setWishlistedItemName(null);
      }, 5000);
    }
  };

  return (
    <div>
      {addedItemName && notificationPortal && createPortal(
        <div className="bg-[#1b8448] text-white px-6 py-4 mb-8 flex flex-col sm:flex-row items-center justify-between shadow-sm rounded-sm">
          <div className="flex items-center gap-3 text-sm font-medium">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
            <span>{t('added_to_cart', { name: addedItemName })}</span>
          </div>
          <Link href="/cart" className="mt-4 sm:mt-0 text-xs font-bold tracking-wider hover:underline whitespace-nowrap bg-black/10 hover:bg-black/20 transition-colors px-6 py-3 rounded-sm">
            {t('view_cart_caps')}
          </Link>
        </div>,
        notificationPortal
      )}

      {wishlistedItemName && notificationPortal && createPortal(
        <div className="bg-orange-600 text-white px-6 py-4 mb-8 flex flex-col sm:flex-row items-center justify-between shadow-sm rounded-sm">
          <div className="flex items-center gap-3 text-sm font-medium">
            <svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
            <span>{t('added_to_wishlist', { name: wishlistedItemName })}</span>
          </div>
          <Link href="/wishlist" className="mt-4 sm:mt-0 text-xs font-bold tracking-wider hover:underline whitespace-nowrap bg-black/10 hover:bg-black/20 transition-colors px-6 py-3 rounded-sm">
            {t('view_wishlist_caps')}
          </Link>
        </div>,
        notificationPortal
      )}

      {/* Price Display */}
      <div className="mb-6 flex flex-col gap-1">
        <div className="flex items-center">
          {product.compareAtPrice && !currentVariation && (
            <span className="text-2xl text-gray-500 line-through mr-3">{formatPrice(product.compareAtPrice)}</span>
          )}
          <span className="text-3xl font-bold text-red-600">{formatPrice(currentPrice)}</span>
        </div>
        
        {/* Total dynamique si des produits saleTogether ou services sont cochés */}
        {(selectedSaleTogether.length > 0 || selectedServices.length > 0) && (
          <div className="text-sm font-semibold text-gray-700 mt-2 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-md inline-block w-fit">
            {t('total_with_options')}{' '}
            <span className="text-red-600 font-bold ml-1">
              {formatPrice(
                (currentPrice * quantity) +
                (product.saleTogether || []).filter(st => selectedSaleTogether.includes(st.id)).reduce((acc, curr) => acc + curr.price, 0) +
                serviceAddons.filter(s => selectedServices.includes(s.id)).reduce((acc, curr) => acc + curr.price, 0)
              )}
            </span>
          </div>
        )}
      </div>

      {/* Force Sales UI */}
      {product.forceSales && product.forceSales.length > 0 && (
        <div className="mb-6 border-2 border-orange-500 bg-orange-50 rounded-lg p-4">
          <h4 className="text-sm font-bold text-orange-700 uppercase tracking-wide mb-3 flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            {t('force_sales_title')}
          </h4>
          <div className="space-y-3">
            {product.forceSales.map(fs => (
              <div key={fs.id} className="flex items-center gap-3 bg-white p-2 rounded shadow-sm border border-orange-100">
                {fs.images?.[0] && <Image width={800} height={800} src={fs.images[0]} alt={fs.title} className="w-12 h-12 object-cover rounded" />}
                <div>
                  <div className="text-sm font-medium text-gray-900 leading-tight">{fs.title}</div>
                  <div className="text-sm font-bold text-gray-700">{formatPrice(fs.price)}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-orange-700 mt-3 leading-relaxed">
            {t('force_sales_msg')}
          </p>
        </div>
      )}

      {/* Attributes Selection (Only if Variable) */}
      {isVariable && attributes.length > 0 && (
        <div className="space-y-4 mb-6">
          {attributes.map(attr => (
            <div key={attr.name}>
              <span className="text-sm text-gray-500 mb-2 block">{attr.name} {selectedAttributes[attr.name] && <span className="text-gray-900 font-semibold ml-1">: {selectedAttributes[attr.name]}</span>}</span>
              <div className="flex flex-wrap gap-2">
                {attr.options.map((opt: string) => {
                  const isSelected = selectedAttributes[attr.name] === opt;
                  return (
                    <button
                      key={opt}
                      onClick={() => setSelectedAttributes({ ...selectedAttributes, [attr.name]: opt })}
                      className={`px-3 py-1 border rounded-md text-sm transition ${
                        isSelected ? 'border-orange-500 bg-orange-50 text-orange-700 font-semibold ring-1 ring-orange-500' : 'border-gray-200 text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Stock status */}
      <p className="text-teal-600 font-semibold mb-6">
        {currentStock === null ? t('in_stock') : t('in_stock_count', { count: currentStock })}
      </p>

      {/* Shipping Info */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-8 space-y-3">
        {shippingInfo?.[0] && (
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-gray-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            <div className="text-sm text-gray-700 whitespace-pre-wrap">
              {shippingInfo[0]}
            </div>
          </div>
        )}
        {shippingInfo?.[1] && (
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-gray-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <div className="text-sm text-gray-700 whitespace-pre-wrap">
              {shippingInfo[1]}
            </div>
          </div>
        )}
        {shippingInfo?.[2] && (
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-gray-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0zM13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} /></svg>
            <div className="text-sm text-gray-700 whitespace-pre-wrap">
              {shippingInfo[2]}
            </div>
          </div>
        )}
        {shippingInfo?.[3] && (
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-gray-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
            <div className="text-sm text-gray-700 whitespace-pre-wrap">
              {shippingInfo[3]}
            </div>
          </div>
        )}
      </div>

      {/* Optional Appliance Services (Installation & Old Appliance Pickup) */}
      {serviceAddons.length > 0 && (
        <div className="mb-6 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-800 flex items-center gap-2">
              <svg className="w-4 h-4 text-red-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              Optionale Services hinzubuchen
            </h4>
          </div>

          <div className="space-y-2.5">
            {serviceAddons.map((service) => {
              const isChecked = selectedServices.includes(service.id);
              const alreadyInCart = isClient && cartStore.items.some((i) => i.productId === service.id);
              const isInstall = service.slug === INSTALL_SERVICE_SLUG;

              return (
                <div
                  key={service.id}
                  onClick={() => {
                    setSelectedServices((prev) =>
                      prev.includes(service.id)
                        ? prev.filter((id) => id !== service.id)
                        : [...prev, service.id]
                    );
                  }}
                  role="checkbox"
                  aria-checked={isChecked}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      setSelectedServices((prev) =>
                        prev.includes(service.id)
                          ? prev.filter((id) => id !== service.id)
                          : [...prev, service.id]
                      );
                    }
                  }}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-all select-none ${
                    isChecked
                      ? 'bg-white border-red-500 ring-1 ring-red-500/40 shadow-xs'
                      : 'bg-white border-stone-200 hover:border-stone-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    tabIndex={-1}
                    aria-label={service.title}
                    className="mt-1 w-4 h-4 rounded border-stone-300 text-red-600 focus:ring-red-500 pointer-events-none shrink-0"
                  />

                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    isInstall ? 'bg-orange-50 text-orange-600 border border-orange-100' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                  }`}>
                    {isInstall ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-stone-900 leading-snug">
                        {service.title}
                      </span>
                      {service.price === 0 ? (
                        <span className="px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                          {service.badge || 'KOSTENLOS'}
                        </span>
                      ) : (
                        <span className="text-sm font-extrabold text-stone-900 whitespace-nowrap shrink-0">
                          + {formatPrice(service.price)}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">
                      {service.subtitle}
                    </p>

                    <div className="flex items-center gap-3 mt-1.5">
                      <Link
                        href={`/produkt/${service.slug}`}
                        target="_blank"
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] font-semibold text-red-600 hover:underline inline-flex items-center gap-0.5"
                      >
                        Details ansehen
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </Link>
                      {alreadyInCart && (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                          ✓ Bereits im Warenkorb
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Actions (Quantity + Cart + Buy) */}
      <div ref={actionButtonsRef} className="flex flex-col gap-4 mb-6">
        <div className="flex gap-4 w-full">
          {/* Qty */}
          <div className="flex border border-gray-300 rounded-md overflow-hidden bg-gray-50 w-32 shrink-0">
            <button onClick={() => setQuantity(Math.max(1, quantity - 1))} className="px-4 py-2 text-gray-600 hover:bg-gray-200 font-bold cursor-pointer">-</button>
            <input type="text" value={quantity} readOnly className="w-full text-center bg-transparent font-semibold border-x border-gray-300" />
            <button onClick={() => setQuantity(quantity + 1)} className="px-4 py-2 text-gray-600 hover:bg-gray-200 font-bold cursor-pointer">+</button>
          </div>
          
          <button 
            onClick={handleAddToCart}
            disabled={isVariable && !currentVariation}
            className={`flex-1 font-semibold rounded-md transition shadow-sm py-3 px-4 cursor-pointer ${
              (isVariable && !currentVariation)
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : 'bg-red-600 hover:bg-red-700 active:scale-98 text-white'
            }`}
          >
            {(isVariable && !currentVariation) ? t('select_options_btn') : t('add_to_cart')}
          </button>
        </div>
        
        {enableBuyNow && (
          <button 
            onClick={handleBuyNow}
            className="w-full bg-amber-400 hover:bg-amber-500 text-gray-900 font-semibold rounded-md transition shadow-sm py-3 cursor-pointer"
          >
            {t('buy_now')}
          </button>
        )}
      </div>

      {/* Sale Together UI */}
      {product.saleTogether && product.saleTogether.length > 0 && (
        <div className="mb-8 border border-gray-200 rounded-lg p-4 bg-gray-50/50">
          <h4 className="text-sm font-bold text-gray-900 mb-4">{t('frequently_bought_together')}</h4>
          <div className="space-y-3">
            {product.saleTogether.map(st => (
              <label key={st.id} className="flex items-center gap-3 cursor-pointer p-2 hover:bg-white rounded transition border border-transparent hover:border-gray-200">
                <input 
                  type="checkbox"
                  checked={selectedSaleTogether.includes(st.id)}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedSaleTogether(prev => [...prev, st.id]);
                    else setSelectedSaleTogether(prev => prev.filter(id => id !== st.id));
                  }}
                  className="w-5 h-5 text-orange-700 rounded border-gray-300 focus:ring-orange-500"
                />
                {st.images?.[0] && <Image width={800} height={800} src={st.images[0]} alt={st.title} className="w-12 h-12 object-cover rounded bg-white border border-gray-100" />}
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-900 leading-tight line-clamp-1">{st.title}</div>
                  <div className="text-sm font-bold text-gray-700">{formatPrice(st.price)}</div>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Secondary Actions */}
      <div className="flex flex-wrap gap-3 mb-8">
        <button 
          onClick={handleToggleWishlist}
          className={`flex items-center gap-2 text-sm font-medium px-4 py-2 rounded-md border transition ${
            isWishlisted ? 'bg-orange-500 text-white border-orange-500' : 'text-gray-600 hover:text-orange-600 bg-orange-50/50 border-orange-100'
          }`}
        >
          <svg className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
          {isWishlisted ? t('remove_wishlist') : t('add_wishlist')}
        </button>
        <button 
          type="button"
          onClick={() => router.push('/compare')}
          className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-orange-600 bg-orange-50/50 px-4 py-2 rounded-md border border-orange-100 transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
          {t('compare')}
        </button>
        <button 
          type="button"
          onClick={() => router.push(`/${contactSlug}`)}
          className="flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-orange-600 bg-orange-50/50 px-4 py-2 rounded-md border border-orange-100 transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          {t('ask_question')}
        </button>
      </div>

      {/* Mobile Sticky Bottom Add-to-Cart Bar */}
      {showStickyBar && (
        <aside 
          aria-label="Ações rápidas de compra"
          className="lg:hidden fixed bottom-[52px] left-0 right-0 bg-white/95 backdrop-blur-md border-t border-stone-200 z-50 p-2.5 px-4 shadow-[0_-4px_15px_rgba(0,0,0,0.1)] flex items-center justify-between gap-3 animate-in slide-in-from-bottom duration-200 pb-safe"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {product.images?.[0] && (
              <div className="w-10 h-10 rounded-lg bg-stone-100 overflow-hidden shrink-0 border border-stone-200 relative">
                <Image
                  src={currentVariation?.image || product.images[0]}
                  alt={product.title}
                  width={40}
                  height={40}
                  className="w-full h-full object-contain p-0.5"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-stone-900 truncate leading-tight">{product.title}</p>
              <p className="text-xs font-black text-red-600">{formatPrice(currentPrice)}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            disabled={isVariable && !currentVariation}
            className={`font-extrabold text-xs py-2.5 px-4 rounded-xl shrink-0 shadow-md transition-all cursor-pointer ${
              isVariable && !currentVariation
                ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                : 'bg-red-600 hover:bg-red-700 active:scale-95 text-white'
            }`}
          >
            {(isVariable && !currentVariation) ? t('select_options_btn') : t('add_to_cart')}
          </button>
        </aside>
      )}
    </div>
  );
}
