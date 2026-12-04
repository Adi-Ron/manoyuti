import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { data, error } = await createServiceClient().from('psychologists').select('id,full_name,bio').eq('is_active', true).order('full_name');
    if (error) throw error;
    return NextResponse.json({ psychologists: data ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'The psychologist list could not be loaded. Please try again.' }, { status: 503 });
  }
}
