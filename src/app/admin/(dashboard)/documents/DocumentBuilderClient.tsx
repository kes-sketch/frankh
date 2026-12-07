'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { searchCatalogForDocument } from '@/actions/documents';
import {
  calculateDocumentTotals,
  type DocumentLang,
  type DocumentLineItem,
  type DocumentType,
  type DiscountType,
  type ManualDocumentPayload,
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

export default function DocumentBuilderClient({ defaults }: { defaults: DocumentDefaults }) {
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
  };

  const removeItem = (idx: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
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

  const handleReset = () => {
    if (!confirm('Formular zurücksetzen und neues Dokument starten?')) return;
    setDocumentNumber(makeDocNumber(docType));
    setIssueDate(todayISO());
    setDueOrValidDate(addDaysISO(14));
    setDeliveryDate(todayISO());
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
    setShippingCost(0);
    setShippingMethodPreset('Standardversand (Paketdienst)');
    setCustomShippingMethod('');
    setDeliveryTime('');
    setDiscountValue(0);
    setIntroText('');
    setNotes(DEFAULT_NOTES[docType][language]);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleExportPDF = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!customerName.trim() && !customerCompany.trim()) {
      setErrorMsg('Bitte geben Sie mindestens den Namen oder die Firma des Kunden an.');
      return;
    }

    const validItems = items.filter((it) => it.description.trim().length > 0);
    if (validItems.length === 0) {
      setErrorMsg('Bitte fügen Sie mindestens eine Position mit Beschreibung hinzu.');
      return;
    }

    setIsExporting(true);
    try {
      const payload: ManualDocumentPayload = {
        type: docType,
        language,
        documentNumber: documentNumber.trim() || makeDocNumber(docType),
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
        items: validItems.map((it) => ({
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
        discountValue: Number(discountValue) || 0,
        discountType,
        introText,
        notes,
      };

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
      const filename = filenameMatch?.[1] || `${docType}_${documentNumber}.pdf`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setSuccessMsg(`PDF „${filename}“ erfolgreich erstellt und heruntergeladen.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Fehler beim Erstellen des PDFs.');
    } finally {
      setIsExporting(false);
    }
  };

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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Rechnung &amp; Angebot erstellen</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Felder manuell ausfüllen, Live-Vorschau prüfen und direkt als professionelles A4-PDF exportieren.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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
            onClick={handleExportPDF}
            disabled={isExporting}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-bold text-white shadow-sm transition cursor-pointer disabled:opacity-60 ${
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
            <span>{isExporting ? 'PDF wird erstellt...' : 'Als PDF exportieren'}</span>
          </button>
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

      {/* Main 2-column grid: Form (left) + Live A4 Preview (right) */}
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

          {/* 5. Custom Texts, Bank Details & Issuer */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-800 border-b border-gray-100 pb-2.5">
              5. Texte, Bankverbindung &amp; Absender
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
                {(effectiveShippingMethod || deliveryTime.trim()) ? (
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
        </div>
      </div>
    </div>
  );
}
