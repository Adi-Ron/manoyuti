import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { psychologistAccess } from '@/lib/staff-access';
import { isSameOrigin } from '@/lib/request-origin';
import { createServiceClient } from '@/lib/supabase/service';
import { PeopleError } from '@/lib/psychologists';
import { MAX_PHOTO_BYTES, PHOTO_BUCKET, ownPhotoPath, preparePhoto } from '@/lib/profile-photo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  const access = await psychologistAccess(true);
  if (access.error) return access.error;
  const path = access.staff.psychologist?.photo_path;
  if (!ownPhotoPath(access.staff.user.id, path)) return new NextResponse(null, { status: 404 });
  const { data, error } = await createServiceClient().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) return new NextResponse(null, { status: 404 });
  return new NextResponse(data, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await psychologistAccess(true);
  if (access.error) return access.error;
  if (Number(request.headers.get('content-length')) > 4 * 1024 * 1024) return NextResponse.json({ error: 'Choose a picture under 3 MB.' }, { status: 413 });
  try {
    const form = await request.formData();
    const file = form.get('photo');
    if (!(file instanceof File) || file.size > MAX_PHOTO_BYTES) return NextResponse.json({ error: 'Choose a JPEG, PNG or WebP picture under 3 MB.' }, { status: 400 });
    const bytes = await preparePhoto(new Uint8Array(await file.arrayBuffer()));
    const db = createServiceClient();
    const path = `${access.staff.user.id}/${randomUUID()}.webp`;
    const { error: uploadError } = await db.storage.from(PHOTO_BUCKET).upload(path, bytes, { contentType: 'image/webp', upsert: false });
    if (uploadError) throw new Error();
    const { data, error } = await db.from('psychologists').update({ photo_path: path, updated_at: new Date().toISOString() }).eq('id', access.staff.user.id).eq('is_active', true).select('id').maybeSingle();
    if (error || !data) {
      await db.storage.from(PHOTO_BUCKET).remove([path]);
      throw new Error();
    }
    const previous = access.staff.psychologist?.photo_path;
    if (ownPhotoPath(access.staff.user.id, previous) && previous !== path) await db.storage.from(PHOTO_BUCKET).remove([previous]);
    return NextResponse.json({ photo_path: path, photo_url: `/api/staff/profile/photo?v=${randomUUID()}` });
  } catch (error) {
    return NextResponse.json({ error: error instanceof PeopleError ? error.message : 'Your picture could not be saved. Please try again.' }, { status: error instanceof PeopleError ? 400 : 503 });
  }
}
