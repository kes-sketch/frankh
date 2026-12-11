import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import crypto from 'crypto';
import sharp from 'sharp';

function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  const publicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

export function isR2Configured(): boolean {
  const cfg = getR2Config();
  return Boolean(
    cfg.accountId &&
      cfg.accessKeyId &&
      cfg.secretAccessKey &&
      cfg.bucketName &&
      cfg.publicUrl
  );
}

let cachedClient: S3Client | null = null;
let cachedKey = '';

function getR2Client(): { client: S3Client; bucketName: string; publicUrl: string } {
  const cfg = getR2Config();
  if (!cfg.accountId || !cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucketName || !cfg.publicUrl) {
    throw new Error(
      'Cloudflare R2 ist nicht vollständig konfiguriert (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL).'
    );
  }

  const sig = `${cfg.accountId}:${cfg.accessKeyId}`;
  if (!cachedClient || cachedKey !== sig) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
    cachedKey = sig;
  }

  return { client: cachedClient, bucketName: cfg.bucketName, publicUrl: cfg.publicUrl };
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogg',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
};

const OPTIMIZABLE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/tiff',
  'image/avif',
]);

function sanitizeSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export interface UploadToR2Options {
  folder?: string;
  filename?: string;
  contentType?: string;
  optimizeImage?: boolean;
  /** Optional deterministic key (without leading slash) to allow idempotent migrations */
  customKey?: string;
}

export async function uploadBufferToR2(
  inputBuffer: Buffer,
  options: UploadToR2Options = {}
): Promise<string> {
  const { client, bucketName, publicUrl } = getR2Client();

  let bodyBuffer = inputBuffer;
  let contentType = (options.contentType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  let ext = MIME_TO_EXT[contentType] || '';

  // Infer extension from filename if contentType wasn't specific
  if (!ext && options.filename) {
    const m = options.filename.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    if (m) ext = m[1];
  }

  // Convert raster images (except GIF/SVG) to optimized WebP for fast loading & tiny storage footprint
  const shouldOptimize =
    options.optimizeImage !== false &&
    (OPTIMIZABLE_IMAGE_MIMES.has(contentType) ||
      (!contentType || contentType === 'application/octet-stream') && ['jpg', 'jpeg', 'png', 'webp'].includes(ext));

  if (shouldOptimize) {
    try {
      const optimized = await sharp(inputBuffer)
        .rotate()
        .resize({
          width: 1600,
          height: 1600,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();

      bodyBuffer = optimized;
      contentType = 'image/webp';
      ext = 'webp';
    } catch {
      // Fallback gracefully to original buffer if sharp cannot decode
    }
  }

  const folder = (options.folder || 'media').replace(/^\/+|\/+$/g, '');
  let key: string;
  if (options.customKey) {
    key = options.customKey.replace(/^\/+/, '');
  } else {
    const baseName = options.filename ? sanitizeSlug(options.filename) : '';
    const suffix = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
    const finalExt = ext || 'bin';
    key = `${folder}/${baseName ? `${baseName}-${suffix}` : suffix}.${finalExt}`;
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: bodyBuffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );

  return `${publicUrl}/${key}`;
}

export async function uploadUrlToR2(
  sourceUrl: string,
  options: Omit<UploadToR2Options, 'contentType'> = {}
): Promise<string | null> {
  try {
    const response = await fetch(sourceUrl, {
      headers: { 'User-Agent': 'FrankHausgeraete-MediaSync/1.0' },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let inferredName = options.filename;
    if (!inferredName) {
      try {
        const u = new URL(sourceUrl);
        inferredName = u.pathname.split('/').pop() || undefined;
      } catch {
        // ignore
      }
    }

    return await uploadBufferToR2(buffer, {
      ...options,
      filename: inferredName,
      contentType,
    });
  } catch (error) {
    console.error(`[R2] Error downloading/uploading ${sourceUrl}:`, error);
    return null;
  }
}

export async function objectExistsInR2(key: string): Promise<boolean> {
  try {
    const { client, bucketName } = getR2Client();
    await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key.replace(/^\/+/, '') }));
    return true;
  } catch {
    return false;
  }
}

export async function deleteFromR2ByUrl(url: string): Promise<boolean> {
  try {
    if (!url || !isR2Configured()) return false;
    const { client, bucketName, publicUrl } = getR2Client();

    let key: string | null = null;
    if (url.startsWith(publicUrl + '/')) {
      key = url.slice(publicUrl.length + 1).split('?')[0];
    } else if (/\.r2\.dev\//i.test(url)) {
      const parsed = new URL(url);
      key = parsed.pathname.replace(/^\/+/, '');
    }

    if (!key) return false;

    await client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: decodeURIComponent(key),
      })
    );
    return true;
  } catch (error) {
    console.error('[R2] Delete error:', error);
    return false;
  }
}
