import { requireAdmin } from '@/lib/auth';
import { getSettings } from '@/actions/settings';
import { listManualDocuments } from '@/actions/documents';
import DocumentBuilderClient from './DocumentBuilderClient';

export const dynamic = 'force-dynamic';

export default async function AdminDocumentsPage() {
  await requireAdmin();
  const [settings, initialDocuments] = await Promise.all([
    getSettings(),
    listManualDocuments().catch(() => []),
  ]);

  const defaults = {
    companyName:
      settings.BANK_TRANSFER_ACCOUNT_HOLDER ||
      settings.STORE_NAME ||
      'Frank Hausgeräte e. K.',
    companyAddress:
      settings.CONTACT_ADDRESS ||
      settings.FOOTER_ADDRESS_1 ||
      'Wildbader Straße 51, 75394 Oberreichenbach, Deutschland',
    companyEmail:
      settings.CONTACT_EMAIL_DISPLAY ||
      settings.FOOTER_SUPPORT_EMAIL ||
      'kontakt@frankhausgeraete.de',
    companyPhone:
      settings.CONTACT_PHONE ||
      settings.FOOTER_SUPPORT_PHONE ||
      '',
    companyWebsite: 'www.frankhausgeraete.de',
    logoImage: settings.HEADER_LOGO_IMAGE || '',
    bankAccountHolder: settings.BANK_TRANSFER_ACCOUNT_HOLDER || 'Frank Hausgeräte e. K.',
    bankName: settings.BANK_TRANSFER_BANK_NAME || '',
    bankIban: settings.BANK_TRANSFER_IBAN || '',
    bankBic: settings.BANK_TRANSFER_BIC || '',
    defaultTaxRate: Number(settings.DEFAULT_VAT_RATE) || 19,
  };

  return <DocumentBuilderClient defaults={defaults} initialDocuments={initialDocuments} />;
}
