"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="wrap care-section">
      <h1>The journal is temporarily unavailable.</h1>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
