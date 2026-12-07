"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <div className="admin-panel">
      <p role="alert">Privacy controls could not be loaded.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
