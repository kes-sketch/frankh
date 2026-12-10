export type DocumentType = 'INVOICE' | 'QUOTE';
export type DocumentLang = 'de' | 'fr' | 'en';
export type TaxMode = 'INCLUSIVE' | 'EXCLUSIVE';
export type DiscountType = 'AMOUNT' | 'PERCENT';
export type DeliveryAddressMode = 'SAME_AS_BILLING' | 'SINGLE_ADDRESS' | 'MULTIPLE_ADDRESSES';
export type DeliveryPaymentStatus = 'PENDING_PAYMENT' | 'PAID' | 'PARTIAL' | 'COD';

export interface DocumentLineItem {
  id?: string;
  description: string;
  details?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
}

export interface DeliveryItemAllocation {
  itemIndex: number;
  description?: string;
  unit?: string;
  quantity: number;
}

export interface DeliveryDestination {
  id?: string;
  label?: string;
  recipientName?: string;
  company?: string;
  address?: string;
  postalCity?: string;
  country?: string;
  phone?: string;
  paymentStatus?: DeliveryPaymentStatus;
  notes?: string;
  allocations?: DeliveryItemAllocation[];
}

export interface ManualDocumentPayload {
  type: DocumentType;
  language: DocumentLang;
  documentNumber: string;
  issueDate: string; // YYYY-MM-DD
  dueOrValidDate?: string; // YYYY-MM-DD (Zahlungsziel / Gültig bis)
  deliveryDate?: string; // YYYY-MM-DD (Lieferdatum, optional for invoices)
  paymentMethod?: string;
  paymentStatus?: string;

  // Issuer (Company)
  companyName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone?: string;
  companyWebsite?: string;
  companyTaxId?: string;

  // Bank Details
  showBankDetails?: boolean;
  bankAccountHolder?: string;
  bankName?: string;
  bankIban?: string;
  bankBic?: string;

  // Customer
  customerName: string;
  customerCompany?: string;
  customerAddress?: string;
  customerPostalCity?: string;
  customerCountry?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerTaxId?: string;
  customerReference?: string;

  // Items & Pricing
  items: DocumentLineItem[];
  taxMode: TaxMode; // INCLUSIVE (Brutto inkl. MwSt.) or EXCLUSIVE (Netto zzgl. MwSt.)
  taxRate: number; // e.g. 19
  shippingCost: number;
  shippingMethod?: string; // Lieferart / Versandart
  deliveryTime?: string; // Lieferzeit / Délai de livraison
  discountValue: number;
  discountType: DiscountType;

  // Delivery Address(es) & Delivery Slip (Lieferschein / Bordereau de livraison)
  deliveryAddressMode?: DeliveryAddressMode;
  includeDeliverySlip?: boolean;
  deliveryDestinations?: DeliveryDestination[];

  // Custom Texts
  introText?: string;
  notes?: string;
}

export interface SavedDocumentSummary {
  id: string;
  type: DocumentType;
  language: DocumentLang;
  documentNumber: string;
  issueDate: string;
  customerName: string;
  customerCompany: string;
  grandTotal: number;
  paymentStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export function calculateDocumentTotals(
  payload: Pick<
    ManualDocumentPayload,
    'items' | 'taxMode' | 'taxRate' | 'shippingCost' | 'discountValue' | 'discountType'
  >
) {
  const itemsSubtotal = (payload.items || []).reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unitPrice) || 0;
    return sum + qty * price;
  }, 0);

  const rawDiscount = Number(payload.discountValue) || 0;
  const discountAmount =
    payload.discountType === 'PERCENT'
      ? Math.min(itemsSubtotal, itemsSubtotal * (Math.max(0, Math.min(100, rawDiscount)) / 100))
      : Math.min(itemsSubtotal, Math.max(0, rawDiscount));

  const shipping = Math.max(0, Number(payload.shippingCost) || 0);
  const taxableBase = Math.max(0, itemsSubtotal - discountAmount) + shipping;
  const rate = Math.max(0, Number(payload.taxRate) || 0) / 100;

  let netAmount = taxableBase;
  let taxAmount = 0;
  let grandTotal = taxableBase;

  if (payload.taxMode === 'INCLUSIVE') {
    grandTotal = taxableBase;
    netAmount = rate > 0 ? grandTotal / (1 + rate) : grandTotal;
    taxAmount = grandTotal - netAmount;
  } else {
    netAmount = taxableBase;
    taxAmount = netAmount * rate;
    grandTotal = netAmount + taxAmount;
  }

  return {
    itemsSubtotal,
    discountAmount,
    shipping,
    netAmount,
    taxAmount,
    grandTotal,
  };
}
