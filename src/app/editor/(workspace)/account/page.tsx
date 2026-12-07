import { EditorPasswordForm } from "./EditorPasswordForm";
export default function Account() {
  return (
    <>
      <div className="editor-page-heading">
        <div>
          <span className="editor-kicker">A little peace of mind</span>
          <h1>Your account</h1>
          <p>
            Use a unique password and keep your authenticator recovery
            information safe.
          </p>
        </div>
      </div>
      <EditorPasswordForm />
    </>
  );
}
