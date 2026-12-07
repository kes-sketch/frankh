import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import {
  generateManualDocumentPDF,
  type ManualDocumentPayload,
} from '@/lib/documentPdf';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as ManualDocumentPayload;

    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: 'Bitte fügen Sie mindestens eine Position hinzu.' },
        { status: 400 }
      );
    }

    if (!body.customerName?.trim() && !body.customerCompany?.trim()) {
      return NextResponse.json(
        { error: 'Bitte geben Sie einen Kunden- oder Firmennamen an.' },
        { status: 400 }
      );
    }

    const pdfBuffer = await generateManualDocumentPDF(body);

    const safeDocNum = String(body.documentNumber || 'DOK')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 50);

    const prefix =
      body.type === 'QUOTE'
        ? body.language === 'fr'
          ? 'Devis'
          : body.language === 'en'
            ? 'Quote'
            : 'Angebot'
        : body.language === 'fr'
          ? 'Facture'
          : body.language === 'en'
            ? 'Invoice'
            : 'Rechnung';

    const filename = `${prefix}_${safeDocNum}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    console.error('[POST /api/admin/documents/pdf] Error:', error);
    return NextResponse.json(
      { error: 'Fehler beim Erstellen des PDF-Dokuments.' },
      { status: 500 }
    );
  }
}
