import Link from 'next/link';
import { SoftReveal } from '@/components/ui/SoftReveal';
import { CareIcon } from '@/components/ui/CareIcon';

const SERVICES = [
  {
    id: 'therapy', title: 'Therapy & care', icon: 'care' as const,
    intro: 'A private space to understand what you’re feeling, at a pace that feels right for you.',
    items: ['Individual & couples therapy', 'Women’s emotional wellbeing', 'Fertility & family counselling', 'Psychological assessments'],
    note: 'Online across India · In person in Bengaluru', href: '/therapy/', action: 'Explore therapy'
  },
  {
    id: 'research', title: 'Research & mentoring', icon: 'research' as const,
    intro: 'Thoughtful questions, grounded in science and the experience of everyday life.',
    items: ['Psychology & wellbeing research', 'Dissertation & thesis mentoring', 'Research collaborations'],
    note: 'For students, scholars & research teams', href: '/research/', action: 'Explore our research'
  },
  {
    id: 'organisations', title: 'Organisations & teams', icon: 'community' as const,
    intro: 'Practical support for safer workplaces, caring communities and healthier teams.',
    items: ['Employee wellbeing programmes', 'POSH & child-safety awareness', 'Workshops for schools & workplaces'],
    note: 'Shaped around your organisation', href: '/organisations/', action: 'Support your team'
  }
];

export function Practice() {
  return (
    <section id="services" className="home-care care-services" aria-labelledby="services-heading">
      <div className="wrap">
        <SoftReveal className="care-introduction">
          <span className="home-care-kicker">Our practice</span>
          <h2 id="services-heading">Care takes many forms.</h2>
          <p>Support for you, space for discovery, and care for the communities we share.</p>
        </SoftReveal>
        <div className="home-practice-grid">
          {SERVICES.map((service, index) => (
            <SoftReveal key={service.id} delay={index * 90} className={`care-service-panel care-tone-${service.id}`}>
              <article>
                <span className="care-service-icon"><CareIcon kind={service.icon} /></span>
                <h3>{service.title}</h3>
                <p>{service.intro}</p>
                <ul>{service.items.map(item => <li key={item}>{item}</li>)}</ul>
                <div className="care-service-bottom">
                  <small>{service.note}</small>
                  <Link className="home-care-link" href={service.href}>{service.action}<span aria-hidden="true">↗</span></Link>
                </div>
              </article>
            </SoftReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
