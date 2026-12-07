import { redirect } from "next/navigation";
import { getStaffIdentity } from "@/lib/staff";
import { SecurityForm } from "./SecurityForm";
export const dynamic = "force-dynamic";
export default async function SecurityPage() {
  if (!(await getStaffIdentity())) redirect("/admin/login");
  return (
    <main className="admin-login">
      <section className="admin-login-card">
        <span className="admin-eyebrow">Protecting your clients</span>
        <h1>One more check.</h1>
        <p>
          Use an authenticator app to protect confidential client information.
          Verification lasts 30 minutes while you work.
        </p>
        <SecurityForm />
      </section>
    </main>
  );
}
