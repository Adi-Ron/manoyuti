'use client';
export default function Error({ reset }: { reset: () => void }) { return <div className="admin-panel"><p role="alert">Your calendar could not be loaded.</p><button className="btn" onClick={reset}>Try again</button></div>; }
