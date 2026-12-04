import { redirect } from 'next/navigation';
import { getStaffUser } from '@/lib/staff';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Admin sign in'
};

export default async function AdminLoginPage() {
  const admin = await getStaffUser();
  if (admin) redirect('/admin');
  return <LoginForm />;
}
