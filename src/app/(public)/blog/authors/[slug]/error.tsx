"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="wrap care-section">
      <p role="alert">The author profile could not be loaded.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
