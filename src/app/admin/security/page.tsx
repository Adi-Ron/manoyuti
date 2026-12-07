import { redirect } from "next/navigation";
import { getStaffIdentity } from "@/lib/staff";
import { SecurityForm } from "./SecurityForm";
export const dynamic = "force-dynamic";
export default async function SecurityPage() {
  const staff = await getStaffIdentity();
  if (!staff) redirect("/admin/login");
  return (
    <main className="admin-login">
      <section className="admin-login-card">
        <span className="admin-eyebrow">
          {staff.role === "editor"
            ? "Protecting your writing workspace"
            : "Protecting your clients"}
        </span>
        <h1>One more check.</h1>
        <p>
          {staff.role === "editor"
            ? "Use an authenticator app to protect your account and published articles."
            : "Use an authenticator app to protect confidential client information."}
          Verification lasts 30 minutes while you work.
        </p>
        <SecurityForm />
      </section>
    </main>
  );
}
