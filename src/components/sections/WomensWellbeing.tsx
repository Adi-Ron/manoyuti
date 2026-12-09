import Link from 'next/link';
import { CareIcon } from '@/components/ui/CareIcon';
import { SoftReveal } from '@/components/ui/SoftReveal';

export function WomensWellbeing() {
  return (
    <section id="womens-health" className="home-care womens-wellbeing" aria-labelledby="womens-health-heading">
      <div className="wrap"><SoftReveal className="womens-wellbeing-panel">
        <span className="womens-wellbeing-drawing"><CareIcon kind="loss" /></span>
        <div><span className="home-care-kicker">Women’s emotional wellbeing</span><h2 id="womens-health-heading">Your cycle. Your feelings.<br />Space for both.</h2><p>Periods, PCOD, PCOS and hormonal changes can bring questions about mood, body image, relationships and everyday life. We offer a space to talk, understand what you’re experiencing and find ways to cope, alongside your medical care.</p><Link className="home-care-link" href="/booking/?service=individual">Find emotional support<span aria-hidden="true">→</span></Link></div>
      </SoftReveal></div>
    </section>
  );
}
