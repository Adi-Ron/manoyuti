'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/** Visible without JavaScript; animate once and only when motion is welcome. */
export function SoftReveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!element || motion.matches || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        element.dataset.reveal = 'visible';
        observer.disconnect();
      }
    }, { threshold: 0.08 });
    element.dataset.reveal = 'waiting';
    observer.observe(element);
    const stopMotion = () => {
      if (motion.matches) {
        element.dataset.reveal = 'visible';
        observer.disconnect();
      }
    };
    motion.addEventListener('change', stopMotion);
    return () => { observer.disconnect(); motion.removeEventListener('change', stopMotion); };
  }, []);
  return <div ref={ref} className={`soft-reveal ${className}`} style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}>{children}</div>;
}
