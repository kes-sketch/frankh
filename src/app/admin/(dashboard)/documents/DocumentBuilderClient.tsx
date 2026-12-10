'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  deleteManualDocument,
  getManualDocument,
  saveManualDocument,
  searchCatalogForDocument,
} from '@/actions/documents';
import {
  calculateDocumentTotals,
  type DeliveryAddressMode,
  type DeliveryDestination,
  type DeliveryPaymentStatus,
  type DocumentLang,
  type DocumentLineItem,
  type DocumentType,
  type DiscountType,
  type ManualDocumentPayload,
  type SavedDocumentSummary,
  type TaxMode,
} from '@/lib/documentTypes';

interface DocumentDefaults {
  companyName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  companyWebsite: string;
  logoImage: string;
  bankAccountHolder: string;
  bankName: string;
  bankIban: string;
  bankBic: string;
  defaultTaxRate: number;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeDocNumber(type: DocumentType): string {
  const now = new Date();
  const year = now.getFullYear();
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `${type === 'QUOTE' ? 'AN' : 'RE'}-${year}-${suffix}`;
}

function formatMoney(amount: number, lang: DocumentLang): string {
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'en' ? 'en-GB' : 'de-DE';
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(amount);
}

function formatDatePreview(dateStr: string, lang: DocumentLang): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'en' ? 'en-GB' : 'de-DE';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(d);
}

const SHIPPING_METHOD_OPTIONS = [
  'Standardversand (Paketdienst)',
  'Speditionslieferung (Frei Bordsteinkante)',
  'Speditionslieferung (2-Mann-Handling bis Aufstellort)',
  'Expressversand',
  'Kostenloser Versand',
  'Selbstabholung im Geschäft',
];

const DELIVERY_TIME_PRESETS = [
  '1–3 Werktage',
  '2–4 Werktage',
  '3–5 Werktage',
  '5–7 Werktage',
  '1–2 Wochen',
  'Sofort abholbereit',
];

const DELIVERY_PAYMENT_STATUS_LABELS: Record<DocumentLang, Record<DeliveryPaymentStatus, string>> = {
  de: {
    PENDING_PAYMENT: 'Zahlung ausstehend',
    PAID: 'Bezahlt',
    PARTIAL: 'Teilbezahlt',
    COD: 'Zahlung bei Lieferung',
  },
  fr: {
    PENDING_PAYMENT: 'En attente de paiement',
    PAID: 'Payé',
    PARTIAL: 'Partiellement payé',
    COD: 'Paiement à la livraison',
  },
  en: {
    PENDING_PAYMENT: 'Payment Pending',
    PAID: 'Paid',
    PARTIAL: 'Partially Paid',
    COD: 'Cash on Delivery',
  },
};

const DELIVERY_STATUS_BADGE_CLASS: Record<DeliveryPaymentStatus, string> = {
  PENDING_PAYMENT: 'bg-amber-100 text-amber-800 border-amber-300',
  PAID: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  PARTIAL: 'bg-blue-100 text-blue-800 border-blue-300',
  COD: 'bg-purple-100 text-purple-800 border-purple-300',
};

function createEmptyDestination(index: number): DeliveryDestination {
  return {
    id: `dest-${Date.now()}-${index}-${Math.floor(Math.random() * 1000)}`,
    label: '',
    recipientName: '',
    company: '',
    address: '',
    postalCity: '',
    country: 'Deutschland',
    phone: '',
    paymentStatus: 'PENDING_PAYMENT',
    notes: '',
    allocations: [],
  };
}

const DEFAULT_NOTES: Record<DocumentType, Record<DocumentLang, string>> = {
  INVOICE: {
    de: 'Bitte überweisen Sie den Rechnungsbetrag innerhalb von 14 Tagen unter Angabe der Rechnungsnummer auf das angegebene Konto.',
    fr: 'Merci de régler cette facture sous 14 jours en indiquant le numéro de facture en référence de virement.',
    en: 'Please remit payment within 14 days quoting the invoice number as payment reference.',
  },
  QUOTE: {
    de: 'Dieses Angebot ist unverbindlich und 14 Tage gültig. Bei Rückfragen oder zur Auftragsbestätigung stehen wir Ihnen gerne zur Verfügung.',
    fr: 'Ce devis est valable 14 jours. Pour valider votre commande ou pour toute question, n\'hésitez pas à nous contacter.',
    en: 'This quotation is valid for 14 days. Please reach out to confirm your order or if you have any questions.',
  },
};

export default function DocumentBuilderClient({
  defaults,
  initialDocuments = [],
}: {
  defaults: DocumentDefaults;
  initialDocuments?: SavedDocumentSummary[];
}) {
  const [activeTab, setActiveTab] = useState<'editor' | 'history'>('editor');
  const [savedDocs, setSavedDocs] = useState<SavedDocumentSummary[]>(initialDocuments);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'INVOICE' | 'QUOTE'>('ALL');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  const [docType, setDocType] = useState<DocumentType>('INVOICE');
  const [language, setLanguage] = useState<DocumentLang>('de');
  const [documentNumber, setDocumentNumber] = useState<string>(() => makeDocNumber('INVOICE'));
  const [issueDate, setIssueDate] = useState<string>(todayISO());
  const [dueOrValidDate, setDueOrValidDate] = useState<string>(addDaysISO(14));
  const [deliveryDate, setDeliveryDate] = useState<string>(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<string>('Banküberweisung (Vorkasse)');
  const [paymentStatus, setPaymentStatus] = useState<string>('Ausstehend');
  const [customerReference, setCustomerReference] = useState<string>('');

  // Issuer (pre-filled from Admin settings, editable)
  const [showIssuerEdit, setShowIssuerEdit] = useState(false);
  const [companyName, setCompanyName] = useState(defaults.companyName);
  const [companyAddress, setCompanyAddress] = useState(defaults.companyAddress);
  const [companyEmail, setCompanyEmail] = useState(defaults.companyEmail);
  const [companyPhone, setCompanyPhone] = useState(defaults.companyPhone);
  const [companyWebsite, setCompanyWebsite] = useState(defaults.companyWebsite);
  const [companyTaxId, setCompanyTaxId] = useState('');

  // Bank details
  const [showBankDetails, setShowBankDetails] = useState(true);
  const [bankAccountHolder, setBankAccountHolder] = useState(defaults.bankAccountHolder);
  const [bankName, setBankName] = useState(defaults.bankName);
  const [bankIban, setBankIban] = useState(defaults.bankIban);
  const [bankBic, setBankBic] = useState(defaults.bankBic);

  // Customer
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerPostalCity, setCustomerPostalCity] = useState('');
  const [customerCountry, setCustomerCountry] = useState('Deutschland');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');

  // Items
  const [items, setItems] = useState<DocumentLineItem[]>([
    { id: 'row-1', description: '', details: '', quantity: 1, unit: 'Stk.', unitPrice: 0 },
  ]);

  // Pricing & Tax
  const [taxMode, setTaxMode] = useState<TaxMode>('INCLUSIVE');
  const [taxRate, setTaxRate] = useState<number>(defaults.defaultTaxRate || 19);
  const [shippingCost, setShippingCost] = useState<number>(0);
  const [shippingMethodPreset, setShippingMethodPreset] = useState<string>('Standardversand (Paketdienst)');
  const [customShippingMethod, setCustomShippingMethod] = useState<string>('');
  const [deliveryTime, setDeliveryTime] = useState<string>('');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [discountType, setDiscountType] = useState<DiscountType>('AMOUNT');

  const effectiveShippingMethod =
    shippingMethodPreset === '__CUSTOM__'
      ? customShippingMethod.trim()
      : shippingMethodPreset;

  // Delivery Address(es) & Delivery Slip (Bordereau de livraison / Lieferschein)
  const [deliveryAddressMode, setDeliveryAddressMode] = useState<DeliveryAddressMode>('SAME_AS_BILLING');
  const [includeDeliverySlip, setIncludeDeliverySlip] = useState<boolean>(false);
  const [deliveryDestinations, setDeliveryDestinations] = useState<DeliveryDestination[]>([]);

  // Texts
  const [introText, setIntroText] = useState('');
  const [notes, setNotes] = useState(DEFAULT_NOTES.INVOICE.de);

  // Catalog quick-search
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogResults, setCatalogResults] = useState<Array<{ id: string; title: string; price: number; slug: string }>>([]);
  const [isSearchingCatalog, setIsSearchingCatalog] = useState(false);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Debounced catalog search
  useEffect(() => {
    const q = catalogQuery.trim();
    if (q.length < 2) {
      setCatalogResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingCatalog(true);
      try {
        const res = await searchCatalogForDocument(q);
        setCatalogResults(res);
      } catch {
        setCatalogResults([]);
      } finally {
        setIsSearchingCatalog(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [catalogQuery]);

  const handleSwitchType = (nextType: DocumentType) => {
    setDocType(nextType);
    // Update prefix RE- <-> AN- while preserving number
    setDocumentNumber((prev) => {
      if (nextType === 'QUOTE' && prev.startsWith('RE-')) return 'AN-' + prev.slice(3);
      if (nextType === 'INVOICE' && prev.startsWith('AN-')) return 'RE-' + prev.slice(3);
      return prev || makeDocNumber(nextType);
    });
    // Replace default note only if user hasn't customized it
    const isOldDefault = Object.values(DEFAULT_NOTES[docType]).includes(notes);
    if (isOldDefault || !notes.trim()) {
      setNotes(DEFAULT_NOTES[nextType][language]);
    }
  };

  const handleSwitchLang = (nextLang: DocumentLang) => {
    const isOldDefault = Object.values(DEFAULT_NOTES[docType]).includes(notes);
    setLanguage(nextLang);
    if (isOldDefault || !notes.trim()) {
      setNotes(DEFAULT_NOTES[docType][nextLang]);
    }
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      { id: 'row-' + Date.now() + '-' + prev.length, description: '', details: '', quantity: 1, unit: 'Stk.', unitPrice: 0 },
    ]);
  };

  const addCatalogProduct = (prod: { id: string; title: string; price: number }) => {
    setItems((prev) => {
      // If the only row is empty, fill it directly
      if (prev.length === 1 && !prev[0].description.trim() && prev[0].unitPrice === 0) {
        return [{ ...prev[0], description: prod.title, unitPrice: prod.price, quantity: 1 }];
      }
      return [
        ...prev,
        {
          id: 'row-' + Date.now(),
          description: prod.title,
          details: '',
          quantity: 1,
          unit: 'Stk.',
          unitPrice: prod.price,
        },
      ];
    });
    setCatalogQuery('');
    setCatalogResults([]);
  };

  const updateItem = (idx: number, field: keyof DocumentLineItem, value: string | number) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  const duplicateItem = (idx: number) => {
    setItems((prev) => {
      const copy = { ...prev[idx], id: 'row-' + Date.now() };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    // Shift allocation indexes after inserted position
    setDeliveryDestinations((prev) =>
      prev.map((dest) => ({
        ...dest,
        allocations: (dest.allocations || []).map((a) =>
          a.itemIndex > idx ? { ...a, itemIndex: a.itemIndex + 1 } : a
        ),
      }))
    );
  };

  const removeItem = (idx: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
    setDeliveryDestinations((prev) =>
      prev.map((dest) => ({
        ...dest,
        allocations: (dest.allocations || [])
          .filter((a) => a.itemIndex !== idx)
          .map((a) => (a.itemIndex > idx ? { ...a, itemIndex: a.itemIndex - 1 } : a)),
      }))
    );
  };

  // --- Delivery Destinations helpers ---
  const handleDeliveryModeChange = (nextMode: DeliveryAddressMode) => {
    setDeliveryAddressMode(nextMode);
    if (nextMode === 'SINGLE_ADDRESS') {
      setDeliveryDestinations((prev) => (prev.length >= 1 ? [prev[0]] : [createEmptyDestination(0)]));
    } else if (nextMode === 'MULTIPLE_ADDRESSES') {
      setIncludeDeliverySlip(true);
      setDeliveryDestinations((prev) => {
        if (prev.length >= 2) return prev;
        if (prev.length === 1) return [prev[0], createEmptyDestination(1)];
        return [createEmptyDestination(0), createEmptyDestination(1)];
      });
    }
  };

  const addDeliveryDestination = () => {
    setDeliveryDestinations((prev) => [...prev, createEmptyDestination(prev.length)]);
  };

  const duplicateDeliveryDestination = (dIdx: number) => {
    setDeliveryDestinations((prev) => {
      const src = prev[dIdx];
      const copy: DeliveryDestination = {
        ...src,
        id: `dest-${Date.now()}-${prev.length}`,
        label: src.label ? `${src.label} (Kopie)` : '',
        allocations: [],
      };
      const next = [...prev];
      next.splice(dIdx + 1, 0, copy);
      return next;
    });
  };

  const removeDeliveryDestination = (dIdx: number) => {
    setDeliveryDestinations((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== dIdx)
    );
  };

  const updateDeliveryDestination = (
    dIdx: number,
    field: keyof DeliveryDestination,
    value: string | DeliveryPaymentStatus
  ) => {
    setDeliveryDestinations((prev) =>
      prev.map((dest, i) => (i === dIdx ? { ...dest, [field]: value } : dest))
    );
  };

  const getAllocatedQtyForDest = (dest: DeliveryDestination, itemIdx: number): number => {
    const found = (dest.allocations || []).find((a) => a.itemIndex === itemIdx);
    return found ? Number(found.quantity) || 0 : 0;
  };

  const setAllocatedQtyForDest = (dIdx: number, itemIdx: number, qty: number) => {
    const safeQty = Math.max(0, Number.isFinite(qty) ? qty : 0);
    setDeliveryDestinations((prev) =>
      prev.map((dest, i) => {
        if (i !== dIdx) return dest;
        const existing = (dest.allocations || []).filter((a) => a.itemIndex !== itemIdx);
        if (safeQty > 0) {
          existing.push({
            itemIndex: itemIdx,
            description: items[itemIdx]?.description || '',
            unit: items[itemIdx]?.unit || 'Stk.',
            quantity: safeQty,
          });
        }
        return { ...dest, allocations: existing };
      })
    );
  };

  const allocationSummaryByItem = useMemo(() => {
    return items.map((it, idx) => {
      const ordered = Number(it.quantity) || 0;
      const allocated = deliveryDestinations.reduce(
        (sum, d) => sum + getAllocatedQtyForDest(d, idx),
        0
      );
      return {
        itemIndex: idx,
        description: it.description,
        unit: it.unit || 'Stk.',
        ordered,
        allocated,
        remaining: Number((ordered - allocated).toFixed(4)),
      };
    });
  }, [items, deliveryDestinations]);

  const assignRemainingItemToDest = (dIdx: number, itemIdx: number) => {
    const summary = allocationSummaryByItem[itemIdx];
    if (!summary) return;
    const current = getAllocatedQtyForDest(deliveryDestinations[dIdx], itemIdx);
    const nextQty = Math.max(0, Number((current + summary.remaining).toFixed(2)));
    setAllocatedQtyForDest(dIdx, itemIdx, nextQty);
  };

  const assignAllRemainingToDest = (dIdx: number) => {
    setDeliveryDestinations((prev) =>
      prev.map((dest, i) => {
        if (i !== dIdx) return dest;
        const nextAllocs = [...(dest.allocations || [])];
        for (const summary of allocationSummaryByItem) {
          if (summary.remaining > 0) {
            const current = getAllocatedQtyForDest(dest, summary.itemIndex);
            const target = Number((current + summary.remaining).toFixed(2));
            const idxInArr = nextAllocs.findIndex((a) => a.itemIndex === summary.itemIndex);
            const entry = {
              itemIndex: summary.itemIndex,
              description: summary.description,
              unit: summary.unit,
              quantity: target,
            };
            if (idxInArr >= 0) nextAllocs[idxInArr] = entry;
            else nextAllocs.push(entry);
          }
        }
        return { ...dest, allocations: nextAllocs };
      })
    );
  };

  const totals = useMemo(
    () =>
      calculateDocumentTotals({
        items,
        taxMode,
        taxRate,
        shippingCost,
        discountValue,
        discountType,
      }),
    [items, taxMode, taxRate, shippingCost, discountValue, discountType]
  );

  const upsertSavedDoc = (doc: SavedDocumentSummary) => {
    setSavedDocs((prev) => [doc, ...prev.filter((d) => d.id !== doc.id)]);
  };

  const resetFormFields = (targetType: DocumentType = docType) => {
    setEditingDocId(null);
    setDocType(targetType);
    setDocumentNumber(makeDocNumber(targetType));
    setIssueDate(todayISO());
    setDueOrValidDate(addDaysISO(14));
    setDeliveryDate(todayISO());
    setPaymentMethod('Banküberweisung (Vorkasse)');
    setPaymentStatus('Ausstehend');
    setCustomerCompany('');
    setCustomerName('');
    setCustomerAddress('');
    setCustomerPostalCity('');
    setCustomerCountry('Deutschland');
    setCustomerEmail('');
    setCustomerPhone('');
    setCustomerTaxId('');
    setCustomerReference('');
    setItems([{ id: 'row-1', description: '', details: '', quantity: 1, unit: 'Stk.', unitPrice: 0 }]);
    setTaxMode('INCLUSIVE');
    setTaxRate(defaults.defaultTaxRate || 19);
    setShippingCost(0);
    setShippingMethodPreset('Standardversand (Paketdienst)');
    setCustomShippingMethod('');
    setDeliveryTime('');
    setDeliveryAddressMode('SAME_AS_BILLING');
    setIncludeDeliverySlip(false);
    setDeliveryDestinations([]);
    setDiscountValue(0);
    setDiscountType('AMOUNT');
    setIntroText('');
    setNotes(DEFAULT_NOTES[targetType][language]);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleReset = () => {
    if (!confirm('Formular zurücksetzen und ein neues Dokument starten?')) return;
    resetFormFields(docType);
    setActiveTab('editor');
  };

  const hydrateFromPayload = (
    payload: ManualDocumentPayload,
    opts?: { editId?: string | null; convertToInvoice?: boolean; duplicate?: boolean }
  ) => {
    const nextType: DocumentType = opts?.convertToInvoice
      ? 'INVOICE'
      : payload.type === 'QUOTE'
        ? 'QUOTE'
        : 'INVOICE';
    const nextLang: DocumentLang =
      payload.language === 'fr' || payload.language === 'en' ? payload.language : 'de';

    setEditingDocId(opts?.editId ?? null);
    setDocType(nextType);
    setLanguage(nextLang);
    setDocumentNumber(
      opts?.convertToInvoice || opts?.duplicate
        ? makeDocNumber(nextType)
        : payload.documentNumber || makeDocNumber(nextType)
    );
    setIssueDate(
      opts?.convertToInvoice || opts?.duplicate
        ? todayISO()
        : payload.issueDate || todayISO()
    );
    setDueOrValidDate(
      opts?.convertToInvoice || opts?.duplicate
        ? addDaysISO(14)
        : payload.dueOrValidDate || addDaysISO(14)
    );
    setDeliveryDate(
      opts?.convertToInvoice
        ? todayISO()
        : payload.deliveryDate || todayISO()
    );
    setPaymentMethod(payload.paymentMethod || 'Banküberweisung (Vorkasse)');
    setPaymentStatus(payload.paymentStatus || 'Ausstehend');
    setCustomerReference(payload.customerReference || '');

    setCompanyName(payload.companyName || defaults.companyName);
    setCompanyAddress(payload.companyAddress || defaults.companyAddress);
    setCompanyEmail(payload.companyEmail || defaults.companyEmail);
    setCompanyPhone(payload.companyPhone || defaults.companyPhone);
    setCompanyWebsite(payload.companyWebsite || defaults.companyWebsite);
    setCompanyTaxId(payload.companyTaxId || '');

    setShowBankDetails(payload.showBankDetails !== false);
    setBankAccountHolder(payload.bankAccountHolder || defaults.bankAccountHolder);
    setBankName(payload.bankName || defaults.bankName);
    setBankIban(payload.bankIban || defaults.bankIban);
    setBankBic(payload.bankBic || defaults.bankBic);

    setCustomerCompany(payload.customerCompany || '');
    setCustomerName(payload.customerName || '');
    setCustomerAddress(payload.customerAddress || '');
    setCustomerPostalCity(payload.customerPostalCity || '');
    setCustomerCountry(payload.customerCountry || 'Deutschland');
    setCustomerEmail(payload.customerEmail || '');
    setCustomerPhone(payload.customerPhone || '');
    setCustomerTaxId(payload.customerTaxId || '');

    const loadedItems =
      Array.isArray(payload.items) && payload.items.length > 0
        ? payload.items.map((it, i) => ({
            id: `row-${Date.now()}-${i}`,
            description: it.description || '',
            details: it.details || '',
            quantity: Number(it.quantity) || 1,
            unit: it.unit || 'Stk.',
            unitPrice: Number(it.unitPrice) || 0,
          }))
        : [{ id: 'row-1', description: '', details: '', quantity: 1, unit: 'Stk.', unitPrice: 0 }];
    setItems(loadedItems);

    setTaxMode(payload.taxMode === 'EXCLUSIVE' ? 'EXCLUSIVE' : 'INCLUSIVE');
    setTaxRate(typeof payload.taxRate === 'number' ? payload.taxRate : defaults.defaultTaxRate || 19);
    setShippingCost(Number(payload.shippingCost) || 0);

    const sm = (payload.shippingMethod || '').trim();
    if (!sm) {
      setShippingMethodPreset('');
      setCustomShippingMethod('');
    } else if (SHIPPING_METHOD_OPTIONS.includes(sm)) {
      setShippingMethodPreset(sm);
      setCustomShippingMethod('');
    } else {
      setShippingMethodPreset('__CUSTOM__');
      setCustomShippingMethod(sm);
    }

    setDeliveryTime(payload.deliveryTime || '');
    const loadedMode: DeliveryAddressMode =
      payload.deliveryAddressMode === 'SINGLE_ADDRESS' ||
      payload.deliveryAddressMode === 'MULTIPLE_ADDRESSES'
        ? payload.deliveryAddressMode
        : 'SAME_AS_BILLING';
    setDeliveryAddressMode(loadedMode);
    setIncludeDeliverySlip(
      loadedMode === 'MULTIPLE_ADDRESSES' ? true : Boolean(payload.includeDeliverySlip)
    );
    setDeliveryDestinations(
      Array.isArray(payload.deliveryDestinations)
        ? payload.deliveryDestinations.map((d, idx) => ({
            ...createEmptyDestination(idx),
            ...d,
            id: d.id || `dest-${Date.now()}-${idx}`,
            paymentStatus: d.paymentStatus || 'PENDING_PAYMENT',
            allocations: Array.isArray(d.allocations) ? d.allocations : [],
          }))
        : []
    );
    setDiscountValue(Number(payload.discountValue) || 0);
    setDiscountType(payload.discountType === 'PERCENT' ? 'PERCENT' : 'AMOUNT');

    setIntroText(payload.introText || '');
    if (opts?.convertToInvoice) {
      const wasDefaultQuoteNote = Object.values(DEFAULT_NOTES.QUOTE).includes(payload.notes || '');
      setNotes(wasDefaultQuoteNote || !payload.notes ? DEFAULT_NOTES.INVOICE[nextLang] : payload.notes);
    } else {
      setNotes(payload.notes ?? DEFAULT_NOTES[nextType][nextLang]);
    }

    setErrorMsg(null);
    setActiveTab('editor');
  };

  const buildPayload = (): { payload?: ManualDocumentPayload; error?: string } => {
    if (!customerName.trim() && !customerCompany.trim()) {
      return { error: 'Bitte geben Sie mindestens den Namen oder die Firma des Kunden an.' };
    }

    const validItemEntries = items
      .map((it, originalIndex) => ({ it, originalIndex }))
      .filter(({ it }) => it.description.trim().length > 0);
    if (validItemEntries.length === 0) {
      return { error: 'Bitte fügen Sie mindestens eine Position mit Beschreibung hinzu.' };
    }

    const originalToValidIdx = new Map<number, number>();
    validItemEntries.forEach(({ originalIndex }, newIdx) => {
      originalToValidIdx.set(originalIndex, newIdx);
    });

    const sanitizedDestinations: DeliveryDestination[] =
      deliveryAddressMode === 'SAME_AS_BILLING'
        ? []
        : deliveryDestinations.map((dest) => ({
            id: dest.id,
            label: dest.label?.trim() || '',
            recipientName: dest.recipientName?.trim() || '',
            company: dest.company?.trim() || '',
            address: dest.address?.trim() || '',
            postalCity: dest.postalCity?.trim() || '',
            country: dest.country?.trim() || '',
            phone: dest.phone?.trim() || '',
            paymentStatus: dest.paymentStatus || 'PENDING_PAYMENT',
            notes: dest.notes?.trim() || '',
            allocations:
              deliveryAddressMode === 'MULTIPLE_ADDRESSES'
                ? (dest.allocations || [])
                    .filter((a) => Number(a.quantity) > 0 && originalToValidIdx.has(a.itemIndex))
                    .map((a) => {
                      const mappedIdx = originalToValidIdx.get(a.itemIndex)!;
                      const matchedItem = validItemEntries[mappedIdx].it;
                      return {
                        itemIndex: mappedIdx,
                        description: matchedItem.description.trim(),
                        unit: matchedItem.unit || 'Stk.',
                        quantity: Number(a.quantity) || 0,
                      };
                    })
                : [],
          }));

    const finalDocNumber = documentNumber.trim() || makeDocNumber(docType);
    if (!documentNumber.trim()) {
      setDocumentNumber(finalDocNumber);
    }

    return {
      payload: {
        type: docType,
        language,
        documentNumber: finalDocNumber,
        issueDate,
        dueOrValidDate,
        deliveryDate: docType === 'INVOICE' ? deliveryDate : undefined,
        paymentMethod: docType === 'INVOICE' ? paymentMethod : undefined,
        paymentStatus: docType === 'INVOICE' ? paymentStatus : undefined,
        companyName,
        companyAddress,
        companyEmail,
        companyPhone,
        companyWebsite,
        companyTaxId,
        showBankDetails,
        bankAccountHolder,
        bankName,
        bankIban,
        bankBic,
        customerName: customerName.trim(),
        customerCompany: customerCompany.trim(),
        customerAddress: customerAddress.trim(),
        customerPostalCity: customerPostalCity.trim(),
        customerCountry: customerCountry.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        customerTaxId: customerTaxId.trim(),
        customerReference: customerReference.trim(),
        items: validItemEntries.map(({ it }) => ({
          description: it.description.trim(),
          details: it.details?.trim() || '',
          quantity: Number(it.quantity) || 1,
          unit: it.unit || 'Stk.',
          unitPrice: Number(it.unitPrice) || 0,
        })),
        taxMode,
        taxRate: Number(taxRate) || 0,
        shippingCost: Number(shippingCost) || 0,
        shippingMethod: effectiveShippingMethod || undefined,
        deliveryTime: deliveryTime.trim() || undefined,
        deliveryAddressMode,
        includeDeliverySlip:
          deliveryAddressMode === 'MULTIPLE_ADDRESSES'
            ? true
            : deliveryAddressMode === 'SINGLE_ADDRESS'
              ? includeDeliverySlip
              : false,
        deliveryDestinations: sanitizedDestinations,
        discountValue: Number(discountValue) || 0,
        discountType,
        introText,
        notes,
      },
    };
  };

  const triggerPdfDownload = async (payload: ManualDocumentPayload) => {
    const res = await fetch('/api/admin/documents/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'PDF-Export fehlgeschlagen.');
    }

    const blob = await res.blob();
    const contentDisposition = res.headers.get('Content-Disposition') || '';
    const filenameMatch = contentDisposition.match(/filename="([^"]+)"/);
    const filename = filenameMatch?.[1] || `${payload.type}_${payload.documentNumber}.pdf`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    return filename;
  };

  const handleSaveOnly = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const { payload, error } = buildPayload();
    if (error || !payload) {
      setErrorMsg(error || 'Ungültige Eingaben.');
      return;
    }

    setIsSaving(true);
    try {
      const wasEditing = Boolean(editingDocId);
      const saved = await saveManualDocument({ id: editingDocId, payload });
      if (!saved.success) {
        throw new Error(saved.error);
      }
      setEditingDocId(saved.document.id);
      upsertSavedDoc(saved.document);
      setSuccessMsg(
        wasEditing
          ? `Änderungen für „${saved.document.documentNumber}“ wurden gespeichert.`
          : `Dokument „${saved.document.documentNumber}“ wurde gespeichert und ist im Verlauf abrufbar.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Fehler beim Speichern.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportPDF = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const { payload, error } = buildPayload();
    if (error || !payload) {
      setErrorMsg(error || 'Ungültige Eingaben.');
      return;
    }

    setIsExporting(true);
    try {
      // Automatically save / update in DB so every emitted quote or invoice can be retrieved & edited later
      const saved = await saveManualDocument({ id: editingDocId, payload });
      if (saved.success) {
        setEditingDocId(saved.document.id);
        upsertSavedDoc(saved.document);
      }

      const filename = await triggerPdfDownload(payload);
      setSuccessMsg(
        saved.success
          ? `PDF „${filename}“ erstellt, heruntergeladen & im Verlauf gespeichert.`
          : `PDF „${filename}“ erfolgreich erstellt und heruntergeladen.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Fehler beim Erstellen des PDFs.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoadDocument = async (
    docId: string,
    mode: 'edit' | 'duplicate' | 'convertToInvoice'
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoadingDocId(docId);
    try {
      const found = await getManualDocument(docId);
      if (!found) {
        setErrorMsg('Dokument wurde nicht gefunden.');
        return;
      }
      hydrateFromPayload(found.payload, {
        editId: mode === 'edit' ? found.summary.id : null,
        duplicate: mode === 'duplicate',
        convertToInvoice: mode === 'convertToInvoice',
      });
      if (mode === 'edit') {
        setSuccessMsg(`Dokument „${found.summary.documentNumber}“ zum Bearbeiten geladen.`);
      } else if (mode === 'convertToInvoice') {
        setSuccessMsg(
          `Angebot „${found.summary.documentNumber}“ als neue Rechnung übernommen. Bitte prüfen & speichern.`
        );
      } else {
        setSuccessMsg(`Kopie von „${found.summary.documentNumber}“ erstellt.`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Fehler beim Laden des Dokuments.');
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleQuickDownloadFromHistory = async (docId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoadingDocId(docId);
    try {
      const found = await getManualDocument(docId);
      if (!found) {
        setErrorMsg('Dokument wurde nicht gefunden.');
        return;
      }
      const filename = await triggerPdfDownload(found.payload);
      setSuccessMsg(`PDF „${filename}“ erneut heruntergeladen.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'PDF-Download fehlgeschlagen.');
    } finally {
      setLoadingDocId(null);
    }
  };

  const handleDeleteSavedDoc = async (doc: SavedDocumentSummary) => {
    if (!confirm(`Gespeichertes Dokument „${doc.documentNumber}“ dauerhaft löschen?`)) return;
    setDeletingDocId(doc.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await deleteManualDocument(doc.id);
      if (!res.success) {
        throw new Error(res.error || 'Löschen fehlgeschlagen.');
      }
      setSavedDocs((prev) => prev.filter((d) => d.id !== doc.id));
      if (editingDocId === doc.id) {
        setEditingDocId(null);
      }
      setSuccessMsg(`Dokument „${doc.documentNumber}“ wurde gelöscht.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Fehler beim Löschen.');
    } finally {
      setDeletingDocId(null);
    }
  };

  const filteredSavedDocs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return savedDocs.filter((doc) => {
      if (historyFilter !== 'ALL' && doc.type !== historyFilter) return false;
      if (!q) return true;
      return (
        doc.documentNumber.toLowerCase().includes(q) ||
        doc.customerName.toLowerCase().includes(q) ||
        doc.customerCompany.toLowerCase().includes(q) ||
        (doc.paymentStatus || '').toLowerCase().includes(q)
      );
    });
  }, [savedDocs, historyFilter, historySearch]);

  const savedInvoicesCount = useMemo(
    () => savedDocs.filter((d) => d.type === 'INVOICE').length,
    [savedDocs]
  );
  const savedQuotesCount = useMemo(
    () => savedDocs.filter((d) => d.type === 'QUOTE').length,
    [savedDocs]
  );

  const isQuote = docType === 'QUOTE';
  const accentText = isQuote ? 'text-blue-600' : 'text-orange-600';
  const accentBg = isQuote ? 'bg-blue-600' : 'bg-orange-600';

  const previewTitle =
    isQuote
      ? language === 'fr' ? 'DEVIS' : language === 'en' ? 'QUOTATION' : 'ANGEBOT'
      : language === 'fr' ? 'FACTURE' : language === 'en' ? 'INVOICE' : 'RECHNUNG';

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Rechnung &amp; Angebot erstellen</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Felder ausfüllen, automatisch speichern, später jederzeit wiederfinden &amp; bearbeiten oder als A4-PDF exportieren.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'editor' && (
              <>
                {/* Document Type Toggle */}
                <div className="inline-flex rounded-lg bg-gray-100 p-1 border border-gray-200">
                  <button
                    type="button"
                    onClick={() => handleSwitchType('INVOICE')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                      docType === 'INVOICE'
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Rechnung
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchType('QUOTE')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                      docType === 'QUOTE'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Angebot / Devis
                  </button>
                </div>

                {/* Language Select */}
                <select
                  value={language}
                  onChange={(e) => handleSwitchLang(e.target.value as DocumentLang)}
                  className="px-3 py-2 text-xs font-semibold border border-gray-300 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  title="PDF-Sprache"
                >
                  <option value="de">🇩🇪 Deutsch</option>
                  <option value="fr">🇫🇷 Français</option>
                  <option value="en">🇬🇧 English</option>
                </select>

                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3.5 py-2 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition cursor-pointer"
                >
                  Neu
                </button>

                <button
                  type="button"
                  onClick={handleSaveOnly}
                  disabled={isSaving || isExporting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-gray-800 bg-white border border-gray-300 hover:bg-gray-50 shadow-xs transition cursor-pointer disabled:opacity-60"
                >
                  <span>{isSaving ? 'Speichert...' : editingDocId ? 'Änderungen speichern' : 'Speichern'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPDF}
                  disabled={isExporting || isSaving}
                  className={`inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold text-white shadow-sm transition cursor-pointer disabled:opacity-60 ${
                    isQuote ? 'bg-blue-600 hover:bg-blue-700' : 'bg-orange-600 hover:bg-orange-700'
                  }`}
                >
                  {isExporting ? (
                    <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  )}
                  <span>{isExporting ? 'PDF wird erstellt...' : 'Speichern & PDF exportieren'}</span>
                </button>
              </>
            )}

            {activeTab === 'history' && (
              <button
                type="button"
                onClick={() => {
                  resetFormFields('INVOICE');
                  setActiveTab('editor');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold text-white bg-orange-600 hover:bg-orange-700 shadow-sm transition cursor-pointer"
              >
                <span>+ Neues Dokument erstellen</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs: Editor vs Saved History */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-100">
          <div className="inline-flex rounded-lg bg-gray-100 p-1 border border-gray-200">
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'editor'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <span>Editor</span>
              {editingDocId && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800 font-mono">
                  Bearbeitung: {documentNumber}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'history'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <span>Gespeicherte Rechnungen &amp; Angebote</span>
              <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-gray-200 text-gray-700">
                {savedDocs.length}
              </span>
            </button>
          </div>

          {activeTab === 'editor' && editingDocId && (
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              <span>
                Sie bearbeiten das gespeicherte Dokument <strong className="font-mono">{documentNumber}</strong>.
              </span>
              <button
                type="button"
                onClick={() => resetFormFields(docType)}
                className="underline font-bold hover:text-amber-950 cursor-pointer"
              >
                Neues Dokument starten
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium flex items-center gap-2">
          <span>⚠️</span>
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium flex items-center gap-2">
          <span>✓</span>
          <span>{successMsg}</span>
        </div>
      )}

      {/* SAVED DOCUMENTS HISTORY VIEW */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  historyFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                Alle ({savedDocs.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter('INVOICE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  historyFilter === 'INVOICE'
                    ? 'bg-orange-600 text-white'
                    : 'bg-orange-50 text-orange-700 hover:bg-orange-100'
                }`}
              >
                Rechnungen ({savedInvoicesCount})
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter('QUOTE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  historyFilter === 'QUOTE'
                    ? 'bg-blue-600 text-white'
                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                }`}
              >
                Angebote / Devis ({savedQuotesCount})
              </button>
            </div>

            <div className="w-full md:w-72">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Suchen nach Nr., Kunde oder Firma..."
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          {filteredSavedDocs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-sm font-semibold text-gray-700">
                {savedDocs.length === 0
                  ? 'Noch keine Rechnungen oder Angebote gespeichert.'
                  : 'Keine passenden Dokumente für diesen Filter gefunden.'}
              </div>
              <p className="text-xs text-gray-500">
                Jedes erstellte oder exportierte Angebot bzw. jede Rechnung wird hier automatisch gespeichert, damit Sie es jederzeit wieder öffnen und bearbeiten können.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase tracking-wider text-gray-500">
                    <th className="py-3 px-4 font-bold">Typ &amp; Nr.</th>
                    <th className="py-3 px-4 font-bold">Kunde / Firma</th>
                    <th className="py-3 px-4 font-bold">Datum</th>
                    <th className="py-3 px-4 font-bold text-right">Betrag</th>
                    <th className="py-3 px-4 font-bold text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredSavedDocs.map((doc) => {
                    const isRowQuote = doc.type === 'QUOTE';
                    const isBusy = loadingDocId === doc.id || deletingDocId === doc.id;
                    return (
                      <tr key={doc.id} className="hover:bg-gray-50/70 transition">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isRowQuote
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-orange-100 text-orange-700'
                              }`}
                            >
                              {isRowQuote ? 'Angebot' : 'Rechnung'}
                            </span>
                            <span className="font-mono font-bold text-gray-900 text-xs">
                              {doc.documentNumber}
                            </span>
                          </div>
                          {!isRowQuote && doc.paymentStatus && (
                            <div className="text-[11px] text-gray-500 mt-0.5">
                              Status: <span className="font-medium text-gray-700">{doc.paymentStatus}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {doc.customerCompany && (
                            <div className="font-semibold text-gray-900 text-xs">
                              {doc.customerCompany}
                            </div>
                          )}
                          <div className={doc.customerCompany ? 'text-xs text-gray-600' : 'font-semibold text-gray-900 text-xs'}>
                            {doc.customerName || '—'}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-xs text-gray-600">
                          <div>{formatDatePreview(doc.issueDate, doc.language)}</div>
                          <div className="text-[10px] text-gray-400">
                            Aktualisiert: {formatDatePreview(doc.updatedAt, 'de')}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right font-bold text-gray-900 text-xs">
                          {formatMoney(doc.grandTotal, doc.language)}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleLoadDocument(doc.id, 'edit')}
                              className="px-2.5 py-1.5 rounded-md text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
                            >
                              Bearbeiten
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickDownloadFromHistory(doc.id)}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 transition cursor-pointer disabled:opacity-50"
                              title="PDF erneut herunterladen"
                            >
                              PDF
                            </button>
                            {isRowQuote && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleLoadDocument(doc.id, 'convertToInvoice')}
                                className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 transition cursor-pointer disabled:opacity-50"
                                title="Aus diesem Angebot eine Rechnung erstellen"
                              >
                                → Rechnung
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleLoadDocument(doc.id, 'duplicate')}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white text-gray-600 hover:bg-gray-100 border border-gray-200 transition cursor-pointer disabled:opacity-50"
                              title="Als neues Dokument duplizieren"
                            >
                              Duplizieren
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteSavedDoc(doc)}
                              className="px-2 py-1.5 rounded-md text-xs font-semibold text-red-600 hover:bg-red-50 transition cursor-pointer disabled:opacity-50"
                              title="Löschen"
                            >
                              Löschen
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Main 2-column grid: Form (left) + Live A4 Preview (right) */}
      {activeTab === 'editor' && (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: FORM */}
        <div className="xl:col-span-7 space-y-6">
          {/* 1. Document Metadata */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800 border-b border-gray-100 pb-2.5">
              1. Dokumentdaten
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  {isQuote ? 'Angebotsnummer' : 'Rechnungsnummer'} *
                </label>
                <input
                  type="text"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Ausstellungsdatum</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  {isQuote ? 'Gültig bis' : 'Zahlungsziel / Fällig am'}
                </label>
                <input
                  type="date"
                  value={dueOrValidDate}
                  onChange={(e) => setDueOrValidDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>

            {!isQuote && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Liefer-/Leistungsdatum</label>
                  <input
                    type="date"
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Zahlungsart</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="Banküberweisung (Vorkasse)">Banküberweisung (Vorkasse)</option>
                    <option value="Kreditkarte / Stripe">Kreditkarte / Stripe</option>
                    <option value="PayPal">PayPal</option>
                    <option value="Barzahlung">Barzahlung</option>
                    <option value="Kauf auf Rechnung">Kauf auf Rechnung</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Zahlungsstatus</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="Ausstehend">Ausstehend (Offen)</option>
                    <option value="Bezahlt">Bezahlt</option>
                    <option value="Teilbezahlt">Teilbezahlt</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Kundenreferenz / Bestellnummer (optional)</label>
              <input
                type="text"
                value={customerReference}
                onChange={(e) => setCustomerReference(e.target.value)}
                placeholder="z. B. Projekt Küche / Bestellung #12345"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          {/* 2. Customer / Recipient Details */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800 border-b border-gray-100 pb-2.5">
              2. Kunden- / Empfängerdaten
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Vor- &amp; Nachname *</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="z. B. Max Mustermann"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Firma (optional)</label>
                <input
                  type="text"
                  value={customerCompany}
                  onChange={(e) => setCustomerCompany(e.target.value)}
                  placeholder="z. B. Muster GmbH"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Straße &amp; Hausnummer</label>
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Musterstraße 12"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">PLZ &amp; Ort</label>
                <input
                  type="text"
                  value={customerPostalCity}
                  onChange={(e) => setCustomerPostalCity(e.target.value)}
                  placeholder="70173 Stuttgart"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Land</label>
                <input
                  type="text"
                  value={customerCountry}
                  onChange={(e) => setCustomerCountry(e.target.value)}
                  placeholder="Deutschland"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">USt-IdNr. / Steuer-Nr. (optional)</label>
                <input
                  type="text"
                  value={customerTaxId}
                  onChange={(e) => setCustomerTaxId(e.target.value)}
                  placeholder="DE..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">E-Mail (optional)</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="kunde@beispiel.de"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Telefon (optional)</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+49 ..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>
          </div>

          {/* 3. Line Items */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-2.5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800">
                3. Positionen (Artikel &amp; Leistungen)
              </h2>

              {/* Optional Quick Catalog Search */}
              <div className="relative w-full sm:w-72">
                <input
                  type="text"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="🔍 Aus Katalog übernehmen..."
                  className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                {(catalogResults.length > 0 || isSearchingCatalog) && (
                  <div className="absolute right-0 left-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-30 max-h-60 overflow-y-auto">
                    {isSearchingCatalog ? (
                      <div className="p-3 text-xs text-gray-500 text-center">Suche...</div>
                    ) : (
                      catalogResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => addCatalogProduct(p)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-orange-50 border-b border-gray-100 last:border-b-0 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-medium text-gray-800 truncate">{p.title}</span>
                          <span className="font-bold text-orange-600 shrink-0">{formatMoney(p.price, language)}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-3.5 rounded-lg border border-gray-200 bg-gray-50/50 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-500">Position #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => duplicateItem(idx)}
                        title="Position duplizieren"
                        className="px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-200 rounded transition cursor-pointer"
                      >
                        Duplizieren
                      </button>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          title="Position entfernen"
                          className="px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                        >
                          Entfernen
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-6">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) => updateItem(idx, 'description', e.target.value)}
                        placeholder="Artikel- oder Leistungsbezeichnung *"
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.quantity}
                        onChange={(e) => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                        placeholder="Menge"
                        className="w-full px-2.5 py-2 text-sm border border-gray-300 rounded-lg bg-white text-right focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <select
                        value={item.unit || 'Stk.'}
                        onChange={(e) => updateItem(idx, 'unit', e.target.value)}
                        className="w-full px-2 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      >
                        <option value="Stk.">Stk.</option>
                        <option value="Pauschal">Pauschal</option>
                        <option value="Std.">Std.</option>
                        <option value="Set">Set</option>
                        <option value="Tag">Tag</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) => updateItem(idx, 'unitPrice', parseFloat(e.target.value) || 0)}
                        placeholder="Preis €"
                        className="w-full px-2.5 py-2 text-sm border border-gray-300 rounded-lg bg-white text-right focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <input
                      type="text"
                      value={item.details || ''}
                      onChange={(e) => updateItem(idx, 'details', e.target.value)}
                      placeholder="Zusatzbeschreibung / Modellnr. / Notiz (optional)"
                      className="flex-1 px-3 py-1.5 text-xs border border-gray-200 rounded-md bg-white text-gray-600 focus:outline-none focus:ring-1 focus:ring-orange-500"
                    />
                    <span className="text-xs font-bold text-gray-800 whitespace-nowrap">
                      Summe: {formatMoney((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), language)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition cursor-pointer"
            >
              <span>+</span>
              <span>Weitere Position hinzufügen</span>
            </button>
          </div>

          {/* 4. Taxes, Shipping & Discount */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800 border-b border-gray-100 pb-2.5">
              4. MwSt., Versand &amp; Rabatt
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Preisberechnung</label>
                <select
                  value={taxMode}
                  onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="INCLUSIVE">Brutto (inkl. MwSt.)</option>
                  <option value="EXCLUSIVE">Netto (zzgl. MwSt.)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">MwSt.-Satz (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={taxRate}
                  onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Versandkosten (€)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Rabatt</label>
                <div className="flex">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 text-sm border border-gray-300 rounded-l-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                    className="px-2 py-2 text-xs font-bold border border-l-0 border-gray-300 rounded-r-lg bg-gray-50"
                  >
                    <option value="AMOUNT">€</option>
                    <option value="PERCENT">%</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Delivery Method & Delivery Time (stacked) */}
            <div className="pt-4 border-t border-gray-100 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Lieferart / Versandart
                </label>
                <select
                  value={shippingMethodPreset}
                  onChange={(e) => setShippingMethodPreset(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                >
                  <option value="">— Keine Angabe (nicht auf dem PDF anzeigen) —</option>
                  {SHIPPING_METHOD_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Benutzerdefiniert (frei eingeben)...</option>
                </select>
                {shippingMethodPreset === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={customShippingMethod}
                    onChange={(e) => setCustomShippingMethod(e.target.value)}
                    placeholder="Eigene Lieferart eingeben, z. B. Lieferung inkl. Montage"
                    className="mt-2 w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Lieferzeit / Lieferfrist (optional)
                </label>
                <input
                  type="text"
                  value={deliveryTime}
                  onChange={(e) => setDeliveryTime(e.target.value)}
                  placeholder="z. B. 2–4 Werktage / ca. 5–7 Werktage nach Zahlungseingang"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {DELIVERY_TIME_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeliveryTime(preset)}
                      className={`px-2 py-0.5 text-[11px] rounded-md border transition cursor-pointer ${
                        deliveryTime === preset
                          ? 'bg-orange-50 border-orange-300 text-orange-700 font-semibold'
                          : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Delivery Address(es) & Bordereau de livraison / Lieferschein */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="border-b border-gray-100 pb-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800">
                5. Lieferadresse(n) &amp; Lieferschein / Bordereau de livraison
              </h2>
              {deliveryAddressMode === 'MULTIPLE_ADDRESSES' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  + Zusatzseite im PDF aktiv
                </span>
              )}
            </div>

            {/* Mode Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleDeliveryModeChange('SAME_AS_BILLING')}
                className={`px-3 py-2.5 rounded-lg border text-xs font-bold text-left transition cursor-pointer ${
                  deliveryAddressMode === 'SAME_AS_BILLING'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <div>Wie Rechnungsadresse</div>
                <div className={`text-[10px] font-normal mt-0.5 ${deliveryAddressMode === 'SAME_AS_BILLING' ? 'text-slate-300' : 'text-gray-500'}`}>
                  Keine abweichende Adresse
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleDeliveryModeChange('SINGLE_ADDRESS')}
                className={`px-3 py-2.5 rounded-lg border text-xs font-bold text-left transition cursor-pointer ${
                  deliveryAddressMode === 'SINGLE_ADDRESS'
                    ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <div>1 Lieferadresse</div>
                <div className={`text-[10px] font-normal mt-0.5 ${deliveryAddressMode === 'SINGLE_ADDRESS' ? 'text-orange-100' : 'text-gray-500'}`}>
                  Abweichend von Rechnungsadresse
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleDeliveryModeChange('MULTIPLE_ADDRESSES')}
                className={`px-3 py-2.5 rounded-lg border text-xs font-bold text-left transition cursor-pointer ${
                  deliveryAddressMode === 'MULTIPLE_ADDRESSES'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <div>Mehrere Lieferadressen</div>
                <div className={`text-[10px] font-normal mt-0.5 ${deliveryAddressMode === 'MULTIPLE_ADDRESSES' ? 'text-blue-100' : 'text-gray-500'}`}>
                  Mit Seite „Bordereau de livraison“
                </div>
              </button>
            </div>

            {/* SINGLE DELIVERY ADDRESS FORM */}
            {deliveryAddressMode === 'SINGLE_ADDRESS' && deliveryDestinations[0] && (
              <div className="p-4 rounded-lg border border-gray-200 bg-gray-50/60 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Empfänger / Ansprechpartner</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].recipientName || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'recipientName', e.target.value)}
                      placeholder="z. B. Max Mustermann"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Firma / Standort (optional)</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].company || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'company', e.target.value)}
                      placeholder="z. B. Lager Süd / Filiale Berlin"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Straße &amp; Hausnummer</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].address || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'address', e.target.value)}
                      placeholder="Lieferstraße 42"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">PLZ &amp; Ort</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].postalCity || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'postalCity', e.target.value)}
                      placeholder="80331 München"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Land</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].country || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'country', e.target.value)}
                      placeholder="Deutschland"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Telefon (optional)</label>
                    <input
                      type="tel"
                      value={deliveryDestinations[0].phone || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'phone', e.target.value)}
                      placeholder="+49 ..."
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Zahlungsstatus</label>
                    <select
                      value={deliveryDestinations[0].paymentStatus || 'PENDING_PAYMENT'}
                      onChange={(e) =>
                        updateDeliveryDestination(0, 'paymentStatus', e.target.value as DeliveryPaymentStatus)
                      }
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    >
                      <option value="PENDING_PAYMENT">{DELIVERY_PAYMENT_STATUS_LABELS[language].PENDING_PAYMENT}</option>
                      <option value="PAID">{DELIVERY_PAYMENT_STATUS_LABELS[language].PAID}</option>
                      <option value="PARTIAL">{DELIVERY_PAYMENT_STATUS_LABELS[language].PARTIAL}</option>
                      <option value="COD">{DELIVERY_PAYMENT_STATUS_LABELS[language].COD}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Lieferhinweis (optional)</label>
                    <input
                      type="text"
                      value={deliveryDestinations[0].notes || ''}
                      onChange={(e) => updateDeliveryDestination(0, 'notes', e.target.value)}
                      placeholder="z. B. Anlieferung über Hof B"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 pt-2 border-t border-gray-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDeliverySlip}
                    onChange={(e) => setIncludeDeliverySlip(e.target.checked)}
                    className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                  />
                  <span>Zusätzliche Seite „Lieferschein / Bordereau de livraison“ im PDF anhängen</span>
                </label>
              </div>
            )}

            {/* MULTIPLE DELIVERY ADDRESSES BUILDER */}
            {deliveryAddressMode === 'MULTIPLE_ADDRESSES' && (
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-2">
                  <div className="font-bold">
                    Automatische Zusatzseite: „{language === 'fr' ? 'BORDEREAU DE LIVRAISON' : language === 'en' ? 'DELIVERY SLIP' : 'LIEFERSCHEIN'}“
                  </div>
                  <p className="text-[11px] text-blue-800">
                    Ordnen Sie jeder Lieferadresse die entsprechenden Mengen und den Zahlungsstatus (standardmäßig „{DELIVERY_PAYMENT_STATUS_LABELS[language].PENDING_PAYMENT}“) zu. Das PDF erhält automatisch eine eigene Seite mit allen Adressen und Stückzahlen.
                  </p>

                  {/* Live Quantity Allocation Reconciliation */}
                  {items.some((it) => it.description.trim()) && (
                    <div className="pt-2 border-t border-blue-200/70 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        Mengenabgleich (Bestellt vs. Verteilt):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {allocationSummaryByItem
                          .filter((s) => s.description.trim())
                          .map((s) => {
                            const isComplete = Math.abs(s.remaining) < 0.0001;
                            const isOver = s.remaining < -0.0001;
                            return (
                              <span
                                key={s.itemIndex}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                  isComplete
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                    : isOver
                                      ? 'bg-red-50 text-red-700 border-red-300'
                                      : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                              >
                                <span className="max-w-[160px] truncate">{s.description}</span>
                                <span className="font-mono">
                                  {s.allocated} / {s.ordered} {s.unit}
                                </span>
                                {isComplete && <span>✓</span>}
                                {!isComplete && !isOver && <span>({s.remaining} offen)</span>}
                                {isOver && <span>({Math.abs(s.remaining)} zu viel!)</span>}
                              </span>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Destination Cards */}
                <div className="space-y-3">
                  {deliveryDestinations.map((dest, dIdx) => {
                    const destStatus: DeliveryPaymentStatus = dest.paymentStatus || 'PENDING_PAYMENT';
                    const destTotalUnits = (dest.allocations || []).reduce(
                      (sum, a) => sum + (Number(a.quantity) || 0),
                      0
                    );
                    return (
                      <div
                        key={dest.id || dIdx}
                        className="p-4 rounded-xl border border-gray-200 bg-gray-50/60 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-200">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold">
                              {dIdx + 1}
                            </span>
                            <span className="text-xs font-bold text-gray-800">
                              Lieferadresse #{dIdx + 1}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${DELIVERY_STATUS_BADGE_CLASS[destStatus]}`}
                            >
                              {DELIVERY_PAYMENT_STATUS_LABELS[language][destStatus]}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => assignAllRemainingToDest(dIdx)}
                              className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition cursor-pointer"
                              title="Alle noch nicht verteilten Restmengen dieser Adresse zuweisen"
                            >
                              Restmengen zuweisen
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateDeliveryDestination(dIdx)}
                              className="px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-200 rounded transition cursor-pointer"
                            >
                              Duplizieren
                            </button>
                            {deliveryDestinations.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeDeliveryDestination(dIdx)}
                                className="px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded transition cursor-pointer"
                              >
                                Entfernen
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Standort / Bezeichnung (optional)
                            </label>
                            <input
                              type="text"
                              value={dest.label || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'label', e.target.value)}
                              placeholder="z. B. Filiale München / Baustelle Nord"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Zahlungsstatus (für diese Lieferung)
                            </label>
                            <select
                              value={destStatus}
                              onChange={(e) =>
                                updateDeliveryDestination(
                                  dIdx,
                                  'paymentStatus',
                                  e.target.value as DeliveryPaymentStatus
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-semibold border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="PENDING_PAYMENT">
                                {DELIVERY_PAYMENT_STATUS_LABELS[language].PENDING_PAYMENT}
                              </option>
                              <option value="PAID">
                                {DELIVERY_PAYMENT_STATUS_LABELS[language].PAID}
                              </option>
                              <option value="PARTIAL">
                                {DELIVERY_PAYMENT_STATUS_LABELS[language].PARTIAL}
                              </option>
                              <option value="COD">
                                {DELIVERY_PAYMENT_STATUS_LABELS[language].COD}
                              </option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Empfänger / Kontaktperson
                            </label>
                            <input
                              type="text"
                              value={dest.recipientName || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'recipientName', e.target.value)}
                              placeholder="Vor- & Nachname"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Firma (optional)
                            </label>
                            <input
                              type="text"
                              value={dest.company || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'company', e.target.value)}
                              placeholder="Firmenname"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Straße &amp; Hausnummer *
                            </label>
                            <input
                              type="text"
                              value={dest.address || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'address', e.target.value)}
                              placeholder="Musterstraße 12"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              PLZ &amp; Ort *
                            </label>
                            <input
                              type="text"
                              value={dest.postalCity || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'postalCity', e.target.value)}
                              placeholder="70173 Stuttgart"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">Land</label>
                            <input
                              type="text"
                              value={dest.country || ''}
                              onChange={(e) => updateDeliveryDestination(dIdx, 'country', e.target.value)}
                              placeholder="Deutschland"
                              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                              Telefon / Lieferhinweis
                            </label>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="tel"
                                value={dest.phone || ''}
                                onChange={(e) => updateDeliveryDestination(dIdx, 'phone', e.target.value)}
                                placeholder="Tel. +49..."
                                className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              <input
                                type="text"
                                value={dest.notes || ''}
                                onChange={(e) => updateDeliveryDestination(dIdx, 'notes', e.target.value)}
                                placeholder="Hinweis..."
                                className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Item Quantity Allocation for this Destination */}
                        <div className="pt-2.5 border-t border-gray-200 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-600">
                              Artikel &amp; Mengen für Adresse #{dIdx + 1}
                            </span>
                            <span className="text-[11px] font-bold text-slate-700">
                              Gesamt: {destTotalUnits}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {items.map((it, itemIdx) => {
                              const allocatedHere = getAllocatedQtyForDest(dest, itemIdx);
                              const itemSummary = allocationSummaryByItem[itemIdx];
                              const rem = itemSummary?.remaining ?? 0;
                              return (
                                <div
                                  key={it.id || itemIdx}
                                  className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-medium text-gray-800 truncate">
                                      {it.description.trim() || (
                                        <span className="text-gray-400 italic">Position #{itemIdx + 1}</span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-gray-400">
                                      Bestellt: {it.quantity} {it.unit || 'Stk.'}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <input
                                      type="number"
                                      min="0"
                                      step="1"
                                      value={allocatedHere}
                                      onChange={(e) =>
                                        setAllocatedQtyForDest(
                                          dIdx,
                                          itemIdx,
                                          parseFloat(e.target.value) || 0
                                        )
                                      }
                                      className="w-20 px-2 py-1 text-xs font-bold text-right border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <span className="text-[11px] text-gray-500 w-9">
                                      {it.unit || 'Stk.'}
                                    </span>
                                    {rem > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => assignRemainingItemToDest(dIdx, itemIdx)}
                                        className="px-1.5 py-1 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 cursor-pointer"
                                        title={`Restmenge (${rem}) hier zuweisen`}
                                      >
                                        +{rem}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addDeliveryDestination}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition cursor-pointer"
                >
                  <span>+</span>
                  <span>Weitere Lieferadresse hinzufügen</span>
                </button>
              </div>
            )}
          </div>

          {/* 6. Custom Texts, Bank Details & Issuer */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800 border-b border-gray-100 pb-2.5">
              6. Texte, Bankverbindung &amp; Absender
            </h2>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Einleitungstext (optional)</label>
              <textarea
                rows={2}
                value={introText}
                onChange={(e) => setIntroText(e.target.value)}
                placeholder="z. B. Sehr geehrte(r) Kunde(in), gerne unterbreiten wir Ihnen folgendes Angebot..."
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Zahlungsbedingungen / Hinweise</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            {/* Bank Details */}
            <div className="pt-2 border-t border-gray-100 space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBankDetails}
                  onChange={(e) => setShowBankDetails(e.target.checked)}
                  className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                />
                <span>Bankverbindung auf dem PDF anzeigen</span>
              </label>

              {showBankDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 p-3.5 rounded-lg border border-gray-200">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Kontoinhaber</label>
                    <input
                      type="text"
                      value={bankAccountHolder}
                      onChange={(e) => setBankAccountHolder(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Bank</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">IBAN</label>
                    <input
                      type="text"
                      value={bankIban}
                      onChange={(e) => setBankIban(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">BIC / SWIFT</label>
                    <input
                      type="text"
                      value={bankBic}
                      onChange={(e) => setBankBic(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Issuer Settings */}
            <div className="pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setShowIssuerEdit(!showIssuerEdit)}
                className="text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1 cursor-pointer"
              >
                <span>{showIssuerEdit ? '▾' : '▸'}</span>
                <span>Absenderdaten anpassen ({companyName})</span>
              </button>

              {showIssuerEdit && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 bg-gray-50 p-3.5 rounded-lg border border-gray-200">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Firmenname</label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">USt-IdNr. / Steuer-Nr.</label>
                    <input
                      type="text"
                      value={companyTaxId}
                      onChange={(e) => setCompanyTaxId(e.target.value)}
                      placeholder="z. B. DE123456789"
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Adresse</label>
                    <input
                      type="text"
                      value={companyAddress}
                      onChange={(e) => setCompanyAddress(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">E-Mail</label>
                    <input
                      type="email"
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Telefon</label>
                    <input
                      type="text"
                      value={companyPhone}
                      onChange={(e) => setCompanyPhone(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE A4 DOCUMENT PREVIEW */}
        <div className="xl:col-span-5 xl:sticky xl:top-6">
          <div className="bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden">
            {/* Top accent bar */}
            <div className={`h-1.5 w-full ${accentBg}`} />

            <div className="p-6 sm:p-7 text-xs text-gray-700 space-y-5">
              {/* Header */}
              <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                  {defaults.logoImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={defaults.logoImage}
                      alt={companyName}
                      className="h-10 w-auto object-contain"
                    />
                  ) : (
                    <div className={`text-base font-black tracking-tight ${accentText}`}>
                      {companyName}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className={`text-lg font-black tracking-wide ${accentText}`}>
                    {previewTitle}
                  </div>
                  <div className="font-bold text-gray-900 mt-0.5">{companyName}</div>
                  <div className="text-[10px] text-gray-500 max-w-[220px] ml-auto">{companyAddress}</div>
                  <div className="text-[10px] text-gray-500">{companyEmail}</div>
                </div>
              </div>

              {/* Recipient + Meta */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-gray-400">
                    {isQuote ? 'Angebotsempfänger' : 'Rechnungsempfänger'}
                  </div>
                  {customerCompany && <div className="font-bold text-gray-900">{customerCompany}</div>}
                  <div className={customerCompany ? 'text-gray-800' : 'font-bold text-gray-900'}>
                    {customerName || <span className="text-gray-300 italic">Kundenname...</span>}
                  </div>
                  {customerAddress && <div className="text-[11px] text-gray-600">{customerAddress}</div>}
                  {customerPostalCity && <div className="text-[11px] text-gray-600">{customerPostalCity}</div>}
                  {customerCountry && <div className="text-[11px] text-gray-600">{customerCountry}</div>}
                  {customerEmail && <div className="text-[10px] text-gray-500 pt-1">{customerEmail}</div>}
                </div>

                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Nr.:</span>
                    <span className={`font-bold font-mono ${accentText}`}>{documentNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-500">Datum:</span>
                    <span className="font-semibold text-gray-900">{formatDatePreview(issueDate, language)}</span>
                  </div>
                  {dueOrValidDate && (
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-500">{isQuote ? 'Gültig bis:' : 'Fällig:'}</span>
                      <span className="font-semibold text-gray-900">{formatDatePreview(dueOrValidDate, language)}</span>
                    </div>
                  )}
                  {!isQuote && paymentStatus && (
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-500">Status:</span>
                      <span className="font-semibold text-gray-900">{paymentStatus}</span>
                    </div>
                  )}
                </div>
              </div>

              {introText.trim() && (
                <p className="text-[11px] text-gray-600 whitespace-pre-line leading-relaxed">{introText}</p>
              )}

              {/* Items Table Preview */}
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <div className="grid grid-cols-12 bg-slate-900 text-white text-[10px] font-bold px-3 py-2">
                  <div className="col-span-6">Artikel / Leistung</div>
                  <div className="col-span-2 text-right">Menge</div>
                  <div className="col-span-2 text-right">Preis</div>
                  <div className="col-span-2 text-right">Gesamt</div>
                </div>
                <div className="divide-y divide-gray-100">
                  {items.map((it, idx) => (
                    <div key={it.id || idx} className="grid grid-cols-12 px-3 py-2 text-[11px] items-start">
                      <div className="col-span-6 pr-2">
                        <div className="font-semibold text-gray-900">
                          {it.description || <span className="text-gray-300 italic">Position {idx + 1}</span>}
                        </div>
                        {it.details && <div className="text-[10px] text-gray-500">{it.details}</div>}
                      </div>
                      <div className="col-span-2 text-right text-gray-600">
                        {it.quantity} {it.unit}
                      </div>
                      <div className="col-span-2 text-right text-gray-600">
                        {formatMoney(Number(it.unitPrice) || 0, language)}
                      </div>
                      <div className="col-span-2 text-right font-bold text-gray-900">
                        {formatMoney((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), language)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Delivery Info (left) + Totals Preview (right) */}
              <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                {(effectiveShippingMethod ||
                  deliveryTime.trim() ||
                  (deliveryAddressMode !== 'SAME_AS_BILLING' && deliveryDestinations.length > 0)) ? (
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-[10px] space-y-1.5 w-full sm:w-48 shrink-0">
                    <div className="font-bold text-gray-800">
                      {language === 'fr'
                        ? 'Informations de livraison'
                        : language === 'en'
                          ? 'Delivery Information'
                          : 'Lieferinformationen'}
                    </div>
                    {effectiveShippingMethod && (
                      <div>
                        <div className="text-gray-500">
                          {language === 'fr'
                            ? 'Type de livraison :'
                            : language === 'en'
                              ? 'Delivery Method:'
                              : 'Lieferart:'}
                        </div>
                        <div className="font-semibold text-gray-900">{effectiveShippingMethod}</div>
                      </div>
                    )}
                    {deliveryTime.trim() && (
                      <div>
                        <div className="text-gray-500">
                          {language === 'fr'
                            ? 'Délai de livraison :'
                            : language === 'en'
                              ? 'Delivery Time:'
                              : 'Lieferzeit:'}
                        </div>
                        <div className="font-semibold text-gray-900">{deliveryTime.trim()}</div>
                      </div>
                    )}
                    {deliveryAddressMode === 'SINGLE_ADDRESS' && deliveryDestinations[0] && (
                      <div className="pt-1 border-t border-gray-200 space-y-0.5">
                        <div className="text-gray-500">
                          {language === 'fr'
                            ? 'Adresse de livraison :'
                            : language === 'en'
                              ? 'Delivery Address:'
                              : 'Lieferadresse:'}
                        </div>
                        {deliveryDestinations[0].company && (
                          <div className="font-semibold text-gray-900">{deliveryDestinations[0].company}</div>
                        )}
                        {deliveryDestinations[0].recipientName && (
                          <div className="text-gray-800">{deliveryDestinations[0].recipientName}</div>
                        )}
                        {deliveryDestinations[0].address && (
                          <div className="text-gray-700">{deliveryDestinations[0].address}</div>
                        )}
                        {deliveryDestinations[0].postalCity && (
                          <div className="text-gray-700">{deliveryDestinations[0].postalCity}</div>
                        )}
                        <div className="pt-1">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                              DELIVERY_STATUS_BADGE_CLASS[
                                deliveryDestinations[0].paymentStatus || 'PENDING_PAYMENT'
                              ]
                            }`}
                          >
                            {
                              DELIVERY_PAYMENT_STATUS_LABELS[language][
                                deliveryDestinations[0].paymentStatus || 'PENDING_PAYMENT'
                              ]
                            }
                          </span>
                        </div>
                      </div>
                    )}
                    {deliveryAddressMode === 'MULTIPLE_ADDRESSES' && deliveryDestinations.length > 0 && (
                      <div className="pt-1 border-t border-gray-200">
                        <div className="text-gray-500">
                          {language === 'fr'
                            ? 'Adresses de livraison :'
                            : language === 'en'
                              ? 'Delivery Addresses:'
                              : 'Lieferadressen:'}
                        </div>
                        <div className={`font-bold ${accentText}`}>
                          {deliveryDestinations.length}{' '}
                          {language === 'fr'
                            ? 'adresses'
                            : language === 'en'
                              ? 'addresses'
                              : 'Lieferadressen'}
                        </div>
                        <div className="text-[9px] text-gray-500">
                          (
                          {language === 'fr'
                            ? 'voir Bordereau de livraison'
                            : language === 'en'
                              ? 'see Delivery Slip'
                              : 'siehe Lieferschein'}
                          )
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div />
                )}

                <div className="w-full sm:w-64 space-y-1.5 text-[11px] ml-auto">
                  <div className="flex justify-between text-gray-600">
                    <span>Zwischensumme:</span>
                    <span>{formatMoney(totals.itemsSubtotal, language)}</span>
                  </div>
                  {totals.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Rabatt:</span>
                      <span>- {formatMoney(totals.discountAmount, language)}</span>
                    </div>
                  )}
                  {totals.shipping > 0 && (
                    <div className="flex justify-between text-gray-600">
                      <span>Versandkosten:</span>
                      <span>{formatMoney(totals.shipping, language)}</span>
                    </div>
                  )}
                  {taxRate > 0 && (
                    <>
                      <div className="flex justify-between text-gray-500">
                        <span>Nettobetrag:</span>
                        <span>{formatMoney(totals.netAmount, language)}</span>
                      </div>
                      <div className="flex justify-between text-gray-500">
                        <span>{taxMode === 'INCLUSIVE' ? `Inkl. ${taxRate}% MwSt.:` : `Zzgl. ${taxRate}% MwSt.:`}</span>
                        <span>{formatMoney(totals.taxAmount, language)}</span>
                      </div>
                    </>
                  )}
                  <div
                    className={`flex justify-between items-center gap-2 px-2.5 py-1.5 mt-1.5 rounded-md border text-xs font-black ${
                      isQuote
                        ? 'bg-blue-50/70 border-blue-500 text-blue-600'
                        : 'bg-orange-50/80 border-orange-500 text-orange-600'
                    }`}
                  >
                    <span className="text-gray-900 whitespace-nowrap">
                      {isQuote
                        ? language === 'fr'
                          ? 'Total TTC du devis :'
                          : language === 'en'
                            ? 'Quote Total:'
                            : 'Gesamtbetrag (Angebot):'
                        : language === 'fr'
                          ? 'Total TTC à payer :'
                          : language === 'en'
                            ? 'Total Due:'
                            : 'Rechnungsbetrag:'}
                    </span>
                    <span className="whitespace-nowrap">{formatMoney(totals.grandTotal, language)}</span>
                  </div>
                </div>
              </div>

              {/* Bank preview */}
              {showBankDetails && (bankIban || bankName) && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-[10px] space-y-0.5">
                  <div className="font-bold text-gray-800 mb-1">Bankverbindung</div>
                  {bankAccountHolder && <div>Kontoinhaber: <strong>{bankAccountHolder}</strong></div>}
                  {bankName && <div>Bank: <strong>{bankName}</strong></div>}
                  {bankIban && <div>IBAN: <strong className="font-mono">{bankIban}</strong></div>}
                  {bankBic && <div>BIC: <strong className="font-mono">{bankBic}</strong></div>}
                </div>
              )}

              {notes.trim() && (
                <div className="text-[10px] text-gray-500 border-t border-gray-100 pt-3 whitespace-pre-line leading-relaxed">
                  {notes}
                </div>
              )}
            </div>
          </div>

          {/* LIVE PAGE 2 PREVIEW: BORDEREAU DE LIVRAISON / LIEFERSCHEIN */}
          {((deliveryAddressMode === 'MULTIPLE_ADDRESSES' && deliveryDestinations.length > 0) ||
            (deliveryAddressMode === 'SINGLE_ADDRESS' && includeDeliverySlip && deliveryDestinations.length > 0)) && (
            <div className="mt-4 bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden">
              <div className={`h-1.5 w-full ${accentBg}`} />
              <div className="p-5 text-xs text-gray-700 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-gray-200 pb-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-gray-400">Seite 2 (PDF-Anhang)</div>
                    <div className={`text-sm font-black tracking-wide ${accentText}`}>
                      {language === 'fr'
                        ? 'BORDEREAU DE LIVRAISON'
                        : language === 'en'
                          ? 'DELIVERY SLIP'
                          : 'LIEFERSCHEIN'}
                    </div>
                  </div>
                  <div className="text-right text-[10px] text-gray-500">
                    <div className="font-mono font-bold text-gray-800">{documentNumber}</div>
                    <div>{formatDatePreview(issueDate, language)}</div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {deliveryDestinations.map((dest, dIdx) => {
                    const st: DeliveryPaymentStatus = dest.paymentStatus || 'PENDING_PAYMENT';
                    const allocs =
                      deliveryAddressMode === 'MULTIPLE_ADDRESSES'
                        ? (dest.allocations || []).filter((a) => Number(a.quantity) > 0)
                        : items
                            .map((it, idx) => ({
                              itemIndex: idx,
                              description: it.description,
                              unit: it.unit || 'Stk.',
                              quantity: Number(it.quantity) || 0,
                            }))
                            .filter((a) => a.quantity > 0);
                    return (
                      <div
                        key={dest.id || dIdx}
                        className="border border-gray-200 rounded-lg overflow-hidden text-[10px]"
                      >
                        <div className="bg-slate-100 px-3 py-1.5 flex items-center justify-between gap-2 border-b border-gray-200">
                          <span className="font-bold text-gray-900 truncate">
                            #{dIdx + 1} {dest.label || dest.company || dest.recipientName || 'Lieferadresse'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 ${DELIVERY_STATUS_BADGE_CLASS[st]}`}
                          >
                            {DELIVERY_PAYMENT_STATUS_LABELS[language][st]}
                          </span>
                        </div>
                        <div className="p-2.5 space-y-1.5">
                          <div className="text-gray-600">
                            {[dest.company, dest.recipientName, dest.address, dest.postalCity, dest.country]
                              .filter(Boolean)
                              .join(', ') || <span className="italic text-gray-400">Adresse eingeben...</span>}
                          </div>
                          {allocs.length > 0 ? (
                            <div className="border-t border-gray-100 pt-1.5 space-y-0.5">
                              {allocs.map((a, aIdx) => {
                                const it = items[a.itemIndex];
                                return (
                                  <div key={aIdx} className="flex justify-between gap-2">
                                    <span className="text-gray-800 truncate">
                                      {it?.description || a.description || `Position #${a.itemIndex + 1}`}
                                    </span>
                                    <span className={`font-bold shrink-0 ${accentText}`}>
                                      {a.quantity} {it?.unit || a.unit || 'Stk.'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-gray-400 italic">Noch keine Mengen zugeordnet</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
