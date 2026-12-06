import { NextResponse } from 'next/server';
import { getStaffUser } from './staff';

export async function psychologistAccess(allowOnboarding = false) {
  const staff = await getStaffUser();
  if (!staff || staff.role !== 'psychologist') return { error: NextResponse.json({ error: 'Sign in with an active psychologist account.' }, { status: 403 }), staff: null };
  if (!allowOnboarding && !staff.onboardingComplete) return { error: NextResponse.json({ error: 'Complete your profile setup first.', redirect: '/admin/onboarding' }, { status: 403 }), staff: null };
  return { error: null, staff };
}
