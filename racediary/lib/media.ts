'use client';
import { db, uid } from './db';

/** Shrink a photo (longest side `max` px, JPEG) and store it on this device. Returns the blob id. */
export async function storePhoto(file: Blob, max = 1280, prefix = 'photo:'): Promise<string> {
  let blob: Blob = file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.86));
  } catch { /* keep the original file if the browser cannot decode it here (e.g. some HEIC files) */ }
  const id = prefix + uid();
  await db.blobs.put({ id, blob, kind: 'photo', createdAt: Date.now() });
  return id;
}
