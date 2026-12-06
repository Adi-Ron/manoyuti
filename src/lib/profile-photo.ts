import sharp from 'sharp';
import { PeopleError, UUID } from './psychologists';

export const PHOTO_BUCKET = 'psychologist-photos';
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export function ownPhotoPath(id: string, value: unknown): value is string {
  return UUID.test(id) && typeof value === 'string' && value.startsWith(`${id}/`) && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/i.test(value);
}
export async function preparePhoto(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) throw new PeopleError('Choose a JPEG, PNG or WebP picture under 3 MB.');
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, failOn: 'error' });
    const info = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(info.format || '') || (info.pages || 1) > 1) throw new Error();
    return await image.rotate().resize(640, 640, { fit: 'cover', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch { throw new PeopleError('This picture could not be read. Choose a still JPEG, PNG or WebP image.'); }
}
