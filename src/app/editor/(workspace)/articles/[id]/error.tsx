"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="editor-panel">
      <h1>The draft could not be opened.</h1>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
