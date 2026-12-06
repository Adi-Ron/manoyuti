import { redirect } from 'next/navigation';
import { getStaffUser } from '@/lib/staff';
import { ProfileEditor } from '../../_components/ProfileEditor';

export const dynamic = 'force-dynamic';
export default async function MyProfilePage() {
  const staff = await getStaffUser();
  if (!staff) redirect('/admin/login');
  if (staff.role !== 'psychologist') redirect('/admin/people');
  if (!staff.onboardingComplete) redirect('/admin/onboarding');
  return <><div className="admin-top"><div><span className="admin-eyebrow">Always yours to update</span><h1>My profile</h1><p>Keep your introduction and professional details up to date.</p></div></div><ProfileEditor initialProfile={staff.psychologist!} /></>;
}
