'use server';

import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { deleteFromR2ByUrl } from '@/lib/r2';

export async function getTrashedProducts() {
  await requireAdmin();
  return await prisma.product.findMany({
    where: { isDeleted: true },
    select: { id: true, title: true, images: true, deletedAt: true },
    orderBy: { deletedAt: 'desc' }
  });
}

export async function getTrashedMedia() {
  await requireAdmin();
  return await prisma.media.findMany({
    where: { isDeleted: true },
    orderBy: { deletedAt: 'desc' }
  });
}

export async function restoreProduct(id: string) {
  await requireAdmin();
  try {
    const product = await prisma.product.update({
      where: { id },
      data: { isDeleted: false, deletedAt: null }
    });

    // Also restore its images in the media library if they were deleted
    for (const url of product.images) {
      await prisma.media.updateMany({
        where: { url },
        data: { isDeleted: false, deletedAt: null }
      });
    }

    revalidatePath('/admin/products');
    revalidatePath('/admin/media');
    revalidatePath('/admin/trash');
    revalidatePath('/');
    return { success: true };
  } catch (error: any) {
    console.error('Error restoring product:', error);
    return { success: false, error: 'Erreur lors de la restauration du produit.' };
  }
}

export async function restoreMedia(id: string) {
  await requireAdmin();
  try {
    await prisma.media.update({
      where: { id },
      data: { isDeleted: false, deletedAt: null }
    });
    revalidatePath('/admin/media');
    revalidatePath('/admin/trash');
    return { success: true };
  } catch (error: any) {
    console.error('Error restoring media:', error);
    return { success: false, error: 'Erreur lors de la restauration du média.' };
  }
}

export async function permanentlyDeleteProduct(id: string) {
  await requireAdmin();
  try {
    // We already removed relations (orderItems, reviews) when soft deleting.
    // If not, we should do it here just in case.
    await prisma.orderItem.deleteMany({ where: { productId: id } });
    await prisma.review.deleteMany({ where: { productId: id } });
    
    // We do NOT physically delete the image from Cloudinary here unless we know it's not used by ANY product
    // including trashed products. To be safe, we just delete the product from DB.
    await prisma.product.delete({ where: { id } });
    
    revalidatePath('/admin/trash');
    return { success: true };
  } catch (error: any) {
    console.error('Error permanently deleting product:', error);
    return { success: false, error: 'Erreur lors de la suppression définitive du produit.' };
  }
}

export async function permanentlyDeleteMedia(id: string) {
  await requireAdmin();
  try {
    const media = await prisma.media.findUnique({ where: { id } });
    if (!media) return { success: false, error: 'Média introuvable' };

    // Delete object from Cloudflare R2 if hosted on R2
    try {
      await deleteFromR2ByUrl(media.url);
    } catch (e) {
      console.error('R2 delete error:', e);
      // Proceed to delete from DB anyway
    }

    await prisma.media.delete({ where: { id } });
    revalidatePath('/admin/trash');
    return { success: true };
  } catch (error: any) {
    console.error('Error permanently deleting media:', error);
    return { success: false, error: 'Erreur lors de la suppression définitive du média.' };
  }
}

export async function emptyTrash() {
  await requireAdmin();
  try {
    // Empty products
    const products = await prisma.product.findMany({ where: { isDeleted: true } });
    for (const p of products) {
      await permanentlyDeleteProduct(p.id);
    }

    // Empty media
    const media = await prisma.media.findMany({ where: { isDeleted: true } });
    for (const m of media) {
      await permanentlyDeleteMedia(m.id);
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error emptying trash:', error);
    return { success: false, error: 'Erreur lors du vidage de la corbeille.' };
  }
}
