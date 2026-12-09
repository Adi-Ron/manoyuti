import Link from 'next/link';
import { FAQ_DATA } from '@/lib/utils';
import { SoftReveal } from '@/components/ui/SoftReveal';

const GROUPS = [
  { id: 'start', title: 'Starting therapy', intro: 'Finding the right support, format and pace for you.' },
  { id: 'care', title: 'How we work', intro: 'Our approach, your privacy and the care we offer.' }
];

export function FAQ() {
  return (
    <section id="faq" className="home-care faq-refresh" aria-labelledby="faq-h">
      <div className="wrap">
        <SoftReveal className="faq-overview">
          <div><span className="home-care-kicker">A little clarity, before you start</span><h2 id="faq-h">Before we begin.</h2><p>You don’t need to know everything before reaching out. Here are a few answers to the questions we hear most often.</p></div>
          <Link className="home-care-link" href="/contact/">Have another question?<span aria-hidden="true">↗</span></Link>
        </SoftReveal>
        <div className="faq-group-grid">
          {GROUPS.map((group, index) => (
            <SoftReveal key={group.id} delay={index * 90} className="faq-group">
              <section aria-labelledby={`faq-group-${group.id}`}>
                <header><h3 id={`faq-group-${group.id}`}>{group.title}</h3><p>{group.intro}</p></header>
                <div className="faq-questions">
                  {FAQ_DATA.filter(item => item.group === group.id).map(item => (
                    <details key={item.q} className="faq-question">
                      <summary><span>{item.q}</span><span className="faq-toggle" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><path d="M4 10h12M10 4v12" /></svg></span></summary>
                      <div className="faq-answer"><p>{item.a}</p></div>
                    </details>
                  ))}
                </div>
              </section>
            </SoftReveal>
          ))}
        </div>
        <aside className="faq-support-note"><span className="faq-support-symbol" aria-hidden="true">i</span><div><strong>Need immediate support?</strong><p>Manoyuti is not an emergency service. In a crisis, call <a href="tel:14416">Tele-MANAS on 14416</a> or visit your nearest hospital.</p></div></aside>
      </div>
    </section>
  );
}
