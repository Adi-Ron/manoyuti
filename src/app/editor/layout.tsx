import "../admin/admin.css";
import "@/styles/journal.css";
import "./editor.css";
// The staff CSP uses a fresh nonce per request; these pages must never be prerendered.
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Journal workspace",
  robots: { index: false, follow: false },
};
export default function EditorRoot({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="editor-root">{children}</div>;
}
