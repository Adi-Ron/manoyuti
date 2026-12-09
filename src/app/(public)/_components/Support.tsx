import Link from 'next/link';
import { CareIcon } from '@/components/ui/CareIcon';
import { SoftReveal } from '@/components/ui/SoftReveal';

const CONCERNS = [
  { label: 'Anxiety & overthinking', icon: 'anxiety' },
  { label: 'Low mood', icon: 'mood' },
  { label: 'Stress & burnout', icon: 'stress' },
  { label: 'PCOD & PCOS', icon: 'womens-health' },
  { label: 'Relationships', icon: 'relationships' },
  { label: 'Grief & loss', icon: 'loss' },
  { label: 'Self-esteem', icon: 'confidence' },
  { label: 'Life changes', icon: 'change' }
] as const;

export function Support() {
  return (
    <section className="home-care care-support" aria-labelledby="support-heading">
      <div className="wrap">
        <SoftReveal className="care-introduction care-introduction-centered">
          <span className="home-care-kicker">Room for what you’re feeling</span>
          <h2 id="support-heading">You don’t have to carry it all alone.</h2>
          <p>Whatever brings you here, it deserves to be heard. These are some of the things we can work through together.</p>
        </SoftReveal>
        <ul className="care-concern-grid">
          {CONCERNS.map((concern, index) => (
            <li key={concern.icon}><SoftReveal delay={(index % 4) * 70}>
              <span className="care-concern-drawing"><CareIcon kind={concern.icon} /></span>
              <span>{concern.label}</span>
            </SoftReveal></li>
          ))}
        </ul>
        <SoftReveal className="care-support-invitation">
          <p>You don’t need to have the right words to begin.</p>
          <Link className="home-care-link" href="/therapy/">Find out about therapy<span aria-hidden="true">→</span></Link>
        </SoftReveal>
      </div>
    </section>
  );
}
