import Link from "next/link";
import { redirect } from "next/navigation";
import { getStaffUser, getStaffIdentity } from "@/lib/staff";
import { signOut } from "../actions";
import { ProfileEditor } from "../_components/ProfileEditor";

export const dynamic = "force-dynamic";
export default async function OnboardingPage() {
  const staff = await getStaffUser();
  if (!staff)
    redirect((await getStaffIdentity()) ? "/admin/security" : "/admin/login");
  if (staff.role !== "psychologist" || staff.onboardingComplete)
    redirect("/admin");
  return (
    <main className="onboarding-page">
      <header>
        <Link href="/" className="brand">
          <span className="mk" aria-hidden="true">
            <span />
          </span>
          <span>
            <b>Manoyuti</b>
            <small>Your practice, your space</small>
          </span>
        </Link>
        <form action={signOut}>
          <button type="submit" className="admin-text-link">
            Sign out
          </button>
        </form>
      </header>
      <div className="onboarding-welcome">
        <span className="admin-eyebrow">Welcome to the team</span>
        <h1>A thoughtful beginning.</h1>
        <p>Set up your profile once, then make this workspace your own.</p>
      </div>
      <ProfileEditor initialProfile={staff.psychologist!} onboarding />
    </main>
  );
}
