import Link from "next/link";
import { redirect } from "next/navigation";
import { getJournalActor } from "@/lib/journal-access";
import { getStaffIdentity } from "@/lib/staff";
import { signOut } from "@/app/admin/actions";
import { PrivateSession } from "@/app/admin/_components/PrivateSession";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await getJournalActor();
  if (!actor)
    redirect((await getStaffIdentity()) ? "/admin/security" : "/editor/login");
  return (
    <div className="editor-shell">
      <PrivateSession />
      <a className="admin-skip" href="#editor-content">
        Skip to writing workspace
      </a>
      <header className="editor-header">
        <Link href="/editor" className="editor-brand">
          <span className="editor-mark" aria-hidden="true">
            m.
          </span>
          <span>
            Manoyuti<small>The writing room</small>
          </span>
        </Link>
        <nav aria-label="Journal workspace">
          <Link href="/editor">Articles</Link>
          <Link href="/editor/profile">Author profile</Link>
          <Link href="/editor/account">Account</Link>
          {actor.isAdmin && <Link href="/admin">Practice admin</Link>}
        </nav>
        <form action={signOut}>
          <button className="editor-text-button">Sign out</button>
        </form>
      </header>
      <main id="editor-content" className="editor-main">
        <div className="editor-workspace-line">
          <span>Journal / {actor.name}</span>
          <span>Private workspace</span>
        </div>
        {children}
      </main>
    </div>
  );
}
