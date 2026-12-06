import { NextResponse } from 'next/server';
import { getStaffUser } from '@/lib/staff';

export const dynamic = 'force-dynamic';
export async function GET() {
  const staff = await getStaffUser();
  if (!staff) return NextResponse.json({ error: 'This account does not have an active practice workspace. Please contact the administrator.' }, { status: 403 });
  return NextResponse.json({ role: staff.role, onboardingComplete: staff.onboardingComplete }, { headers: { 'Cache-Control': 'no-store' } });
}
