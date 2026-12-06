'use client';
export default function Error({ reset }: { reset: () => void }) { return <main className="onboarding-page"><p role="alert">Your profile could not be loaded. Your saved details are unchanged.</p><button className="btn" onClick={reset}>Try again</button></main>; }
