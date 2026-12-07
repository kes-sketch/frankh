'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import {
  calculateDocumentTotals,
  type DocumentLang,
  type DocumentType,
  type ManualDocumentPayload,
  type SavedDocumentSummary,
} from '@/lib/documentTypes';
import type { Prisma } from '@prisma/client';

function toSummary(row: {
  id: string;
  type: string;
  language: string;
  documentNumber: string;
  issueDate: string;
  customerName: string;
  customerCompany: string;
  grandTotal: number;
  paymentStatus: string | null;
  createdAt: Date;
  updatedAt: Date;
}): SavedDocumentSummary {
  return {
    id: row.id,
    type: (row.type === 'QUOTE' ? 'QUOTE' : 'INVOICE') as DocumentType,
    language: (row.language === 'fr' || row.language === 'en' ? row.language : 'de') as DocumentLang,
    documentNumber: row.documentNumber,
    issueDate: row.issueDate,
    customerName: row.customerName,
    customerCompany: row.customerCompany,
    grandTotal: row.grandTotal,
    paymentStatus: row.paymentStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function searchCatalogForDocument(query: string) {
  await requireAdmin();
  const q = (query || '').trim();
  if (q.length < 2) return [];

  const products = await prisma.product.findMany({
    where: {
      isDeleted: false,
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { gtin: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: {
      id: true,
      title: true,
      price: true,
      slug: true,
    },
    take: 8,
    orderBy: { createdAt: 'desc' },
  });

  return products;
}

export async function listManualDocuments(): Promise<SavedDocumentSummary[]> {
  await requireAdmin();

  const rows = await prisma.manualDocument.findMany({
    select: {
      id: true,
      type: true,
      language: true,
      documentNumber: true,
      issueDate: true,
      customerName: true,
      customerCompany: true,
      grandTotal: true,
      paymentStatus: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 250,
  });

  return rows.map(toSummary);
}

export async function getManualDocument(
  id: string
): Promise<{ summary: SavedDocumentSummary; payload: ManualDocumentPayload } | null> {
  await requireAdmin();

  const row = await prisma.manualDocument.findUnique({
    where: { id },
  });

  if (!row) return null;

  return {
    summary: toSummary(row),
    payload: row.payload as unknown as ManualDocumentPayload,
  };
}

export async function saveManualDocument(input: {
  id?: string | null;
  payload: ManualDocumentPayload;
}): Promise<{ success: true; document: SavedDocumentSummary } | { success: false; error: string }> {
  await requireAdmin();

  try {
    const { id, payload } = input;
    if (!payload) {
      return { success: false, error: 'Ungültige Dokumentdaten.' };
    }

    const totals = calculateDocumentTotals(payload);
    const data = {
      type: payload.type === 'QUOTE' ? 'QUOTE' : 'INVOICE',
      language: payload.language || 'de',
      documentNumber: (payload.documentNumber || '').trim() || 'DOK',
      issueDate: payload.issueDate || new Date().toISOString().slice(0, 10),
      customerName: (payload.customerName || '').trim(),
      customerCompany: (payload.customerCompany || '').trim(),
      grandTotal: Number(totals.grandTotal.toFixed(2)),
      paymentStatus: payload.type === 'INVOICE' ? payload.paymentStatus || null : null,
      payload: payload as unknown as Prisma.InputJsonValue,
    };

    const row = id
      ? await prisma.manualDocument.update({
          where: { id },
          data,
        })
      : await prisma.manualDocument.create({
          data,
        });

    return { success: true, document: toSummary(row) };
  } catch (error: any) {
    console.error('[saveManualDocument] Error:', error);
    return {
      success: false,
      error: 'Dokument konnte nicht gespeichert werden.',
    };
  }
}

export async function deleteManualDocument(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();

  try {
    await prisma.manualDocument.delete({ where: { id } });
    return { success: true };
  } catch (error: any) {
    console.error('[deleteManualDocument] Error:', error);
    return { success: false, error: 'Dokument konnte nicht gelöscht werden.' };
  }
}
