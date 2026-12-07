'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';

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
