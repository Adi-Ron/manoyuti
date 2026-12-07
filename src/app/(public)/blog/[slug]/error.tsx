"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <section className="wrap care-section">
      <h1>The article is temporarily unavailable.</h1>
      <p>Please try again in a moment.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
