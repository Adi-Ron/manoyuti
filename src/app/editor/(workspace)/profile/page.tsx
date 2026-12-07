import { AuthorProfileForm } from "./AuthorProfileForm";
export default function AuthorProfilePage() {
  return (
    <>
      <div className="editor-page-heading">
        <div>
          <span className="editor-kicker">The person behind the words</span>
          <h1>Your author profile</h1>
          <p>
            Give readers a clear, accurate introduction to your experience and
            approach.
          </p>
        </div>
      </div>
      <AuthorProfileForm />
    </>
  );
}
