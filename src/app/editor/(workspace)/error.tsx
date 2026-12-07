"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="editor-panel">
      <h1>Your workspace is temporarily unavailable.</h1>
      <p>Your published articles have not been changed.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
