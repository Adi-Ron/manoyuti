import Link from 'next/link';
import { EnquiryForm } from '@/components/sections/EnquiryForm';
import { SoftReveal } from '@/components/ui/SoftReveal';

export function Enquiry({ email }: { email: string }) {
  return (
    <section id="contact" className="home-care enquiry-experience" aria-labelledby="enquiry-heading">
      <div className="wrap enquiry-layout">
        <SoftReveal className="enquiry-introduction">
          <span className="home-care-kicker">A conversation is a good start</span>
          <h2 id="enquiry-heading">A question.<br />A first step.<br /><em>Your own pace.</em></h2>
          <p>You don’t have to have everything figured out. Ask us about therapy, research or support for your team.</p>
          <div className="enquiry-booking"><span>Ready to meet a therapist?</span><Link className="home-care-link" href="/booking/">Request a session<span aria-hidden="true">↗</span></Link></div>
          <a className="enquiry-email" href={`mailto:${email}`}>{email}</a>
        </SoftReveal>
        <SoftReveal delay={90}><EnquiryForm email={email} /></SoftReveal>
      </div>
    </section>
  );
}
