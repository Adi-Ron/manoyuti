type IconKind = 'care' | 'research' | 'community' | 'anxiety' | 'mood' | 'stress' | 'womens-health' | 'relationships' | 'loss' | 'confidence' | 'change';

/** Open line drawings rather than diagnostic symbols. */
export function CareIcon({ kind }: { kind: IconKind }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {kind === 'care' && <><path d="M32 43S15 33 15 23a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 10-17 20-17 20Z"/><path d="m9 40 10 10h22l14-14c-5-4-8 0-13 5H28c-5 0-5-7 0-7h8"/></>}
      {kind === 'research' && <><path d="M32 19c-7-6-16-6-24-3v31c9-3 16-2 24 3 8-5 15-6 24-3V16c-8-3-17-3-24 3Zm0 0v31M15 25c4-1 7 0 10 2M15 33c4-1 7 0 10 2M39 27l4 4 7-8"/></>}
      {kind === 'community' && <><circle cx="32" cy="21" r="7"/><path d="M19 49v-5a13 13 0 0 1 26 0v5M12 19a6 6 0 0 0 0 12M52 19a6 6 0 0 1 0 12M8 47v-6a9 9 0 0 1 9-9M56 47v-6a9 9 0 0 0-9-9"/></>}
      {kind === 'anxiety' && <><path d="M13 23c5-11 32-14 38 0 8 20-9 31-23 27"/><path d="M21 25c3-5 18-7 22 0 5 8-3 17-11 14-9-3-2-13 3-8M15 42l13 8-1-14"/></>}
      {kind === 'mood' && <><path d="M16 36c-12-4-6-22 5-19 5-14 27-10 28 4 12 0 12 17 1 18H23"/><path d="M23 46v8M33 44v6M43 46v8M25 28h.1M39 28h.1M28 35c2-3 6-3 8 0"/></>}
      {kind === 'stress' && <><path d="M17 46c6-5 11 5 17 0s11 5 17 0M17 54h34M27 38c-6-6 5-10 0-16M39 38c-6-6 5-10 0-16M12 24l5 3M52 24l-5 3M32 8v6"/><path d="M17 38V34M49 38v-4"/></>}
      {kind === 'womens-health' && <><path d="M32 20c-7-12-20-2-11 7-15-1-15 16-1 15-6 12 10 19 12 5 2 14 18 7 12-5 14 1 14-16-1-15 9-9-4-19-11-7Z"/><circle cx="32" cy="33" r="5"/></>}
      {kind === 'relationships' && <><path d="M32 49 13 31C-1 16 22 3 32 20 42 3 65 16 51 31L32 49Z"/><path d="m19 30 8 1 5-8 5 16 5-8h7"/></>}
      {kind === 'loss' && <><path d="M32 53V31M32 42C15 43 12 34 13 25c13-1 20 5 19 17ZM32 35c0-15 8-20 19-19 0 13-6 20-19 19Z"/><path d="M22 54h20M30 11l2-4 2 4M12 12l2 2M51 44l2 2"/></>}
      {kind === 'confidence' && <><path d="M32 11v6M11 32h6M47 32h6M17 17l4 4M43 43l4 4M47 17l-4 4M17 47l4-4"/><circle cx="32" cy="32" r="12"/><path d="m26 32 4 4 8-8M28 53h8"/></>}
      {kind === 'change' && <><circle cx="32" cy="32" r="23"/><path d="M18 44h9V34h10V24h10M42 19l5 5-5 5"/></>}
    </svg>
  );
}
