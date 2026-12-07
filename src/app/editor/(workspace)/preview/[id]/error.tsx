"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="editor-panel">
      <p role="alert">This preview could not be opened.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
