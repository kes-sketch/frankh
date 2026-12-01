'use client';

import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { loadStripe, type Stripe, type StripeElementStyle } from '@stripe/stripe-js';
import {
  Elements,
  CardNumberElement,
  CardExpiryElement,
  CardCvcElement,
  useStripe,
  useElements,
} from '@stripe/react-stripe-js';
import { useLocale } from 'next-intl';

export interface StripeCardBillingDetails {
  name?: string;
  email?: string;
  phone?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    postal_code?: string;
  };
}

export interface StripeCardHandle {
  isReady: () => boolean;
  validateComplete: () => string | null;
  confirmCardPayment: (
    clientSecret: string,
    billingDetails: StripeCardBillingDetails
  ) => Promise<{ paymentIntentId?: string; error?: string }>;
}

const ELEMENT_STYLE: StripeElementStyle = {
  base: {
    fontSize: '14px',
    color: '#111827',
    fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
    '::placeholder': {
      color: '#9ca3af',
    },
  },
  invalid: {
    color: '#dc2626',
    iconColor: '#dc2626',
  },
};

// Cache Stripe promises per publishable key so Stripe is only loaded once
const stripePromiseCache = new Map<string, Promise<Stripe | null>>();
function getStripePromise(publishableKey: string) {
  if (!stripePromiseCache.has(publishableKey)) {
    stripePromiseCache.set(publishableKey, loadStripe(publishableKey));
  }
  return stripePromiseCache.get(publishableKey)!;
}

const InnerCardFields = forwardRef<StripeCardHandle, { externalError?: string | null }>(
  function InnerCardFields({ externalError }, ref) {
    const stripe = useStripe();
    const elements = useElements();

    const [numberComplete, setNumberComplete] = useState(false);
    const [expiryComplete, setExpiryComplete] = useState(false);
    const [cvcComplete, setCvcComplete] = useState(false);
    const [fieldError, setFieldError] = useState<string | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        isReady: () => Boolean(stripe && elements),
        validateComplete: () => {
          if (!stripe || !elements) {
            const msg = 'Stripe wird noch geladen. Bitte warten Sie einen Moment.';
            setFieldError(msg);
            return msg;
          }
          if (!numberComplete) {
            const msg = 'Bitte geben Sie eine gültige Kartennummer ein.';
            setFieldError(msg);
            return msg;
          }
          if (!expiryComplete) {
            const msg = 'Bitte geben Sie das Ablaufdatum (MM/JJ) ein.';
            setFieldError(msg);
            return msg;
          }
          if (!cvcComplete) {
            const msg = 'Bitte geben Sie den Sicherheitscode (CVC) ein.';
            setFieldError(msg);
            return msg;
          }
          setFieldError(null);
          return null;
        },
        confirmCardPayment: async (clientSecret, billingDetails) => {
          if (!stripe || !elements) {
            return { error: 'Stripe ist noch nicht bereit. Bitte versuchen Sie es erneut.' };
          }
          const cardNumberElement = elements.getElement(CardNumberElement);
          if (!cardNumberElement) {
            return { error: 'Kartenfeld nicht gefunden. Bitte laden Sie die Seite neu.' };
          }

          setFieldError(null);
          const result = await stripe.confirmCardPayment(clientSecret, {
            payment_method: {
              card: cardNumberElement,
              billing_details: {
                name: billingDetails.name || undefined,
                email: billingDetails.email || undefined,
                phone: billingDetails.phone || undefined,
                address: billingDetails.address,
              },
            },
          });

          if (result.error) {
            const errMsg = result.error.message || 'Kartenzahlung fehlgeschlagen. Bitte prüfen Sie Ihre Angaben.';
            setFieldError(errMsg);
            return { error: errMsg };
          }

          if (result.paymentIntent?.status === 'succeeded') {
            return { paymentIntentId: result.paymentIntent.id };
          }

          const fallbackErr = 'Die Zahlung konnte nicht abgeschlossen werden.';
          setFieldError(fallbackErr);
          return { error: fallbackErr };
        },
      }),
      [stripe, elements, numberComplete, expiryComplete, cvcComplete]
    );

    const displayError = externalError || fieldError;

    return (
      <div className="space-y-3.5">
        {/* Card Network Badges + SSL Notice */}
        <div className="flex items-center justify-between flex-wrap gap-2 pb-1">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <svg className="w-3.5 h-3.5 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
            <span>256-Bit SSL verschlüsselt via Stripe</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight bg-white border border-gray-200 rounded text-blue-800">VISA</span>
            <span className="px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight bg-white border border-gray-200 rounded text-red-600">Mastercard</span>
            <span className="px-1.5 py-0.5 text-[10px] font-extrabold tracking-tight bg-white border border-gray-200 rounded text-sky-700">AMEX</span>
          </div>
        </div>

        {/* Card Number */}
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
            Kartennummer <span className="text-red-500">*</span>
          </label>
          <div className="w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 transition">
            <CardNumberElement
              options={{ style: ELEMENT_STYLE, showIcon: true }}
              onChange={(e) => {
                setNumberComplete(e.complete);
                if (e.error) setFieldError(e.error.message);
                else setFieldError(null);
              }}
            />
          </div>
        </div>

        {/* Expiry & CVC */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Ablaufdatum <span className="text-red-500">*</span>
            </label>
            <div className="w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 transition">
              <CardExpiryElement
                options={{ style: ELEMENT_STYLE }}
                onChange={(e) => {
                  setExpiryComplete(e.complete);
                  if (e.error) setFieldError(e.error.message);
                  else setFieldError(null);
                }}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              CVC / Sicherheitscode <span className="text-red-500">*</span>
            </label>
            <div className="w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-orange-500 focus-within:border-orange-500 transition">
              <CardCvcElement
                options={{ style: ELEMENT_STYLE }}
                onChange={(e) => {
                  setCvcComplete(e.complete);
                  if (e.error) setFieldError(e.error.message);
                  else setFieldError(null);
                }}
              />
            </div>
          </div>
        </div>

        {displayError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 font-medium flex items-start gap-2">
            <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{displayError}</span>
          </div>
        )}
      </div>
    );
  }
);

export const StripeCardFields = forwardRef<
  StripeCardHandle,
  { publishableKey: string; externalError?: string | null }
>(function StripeCardFields({ publishableKey, externalError }, ref) {
  const locale = useLocale();
  const stripePromise = useMemo(() => getStripePromise(publishableKey), [publishableKey]);
  const stripeLocale = (['de', 'fr', 'en', 'es', 'pt'].includes(locale) ? locale : 'auto') as any;

  return (
    <Elements stripe={stripePromise} options={{ locale: stripeLocale }}>
      <InnerCardFields ref={ref} externalError={externalError} />
    </Elements>
  );
});
