import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getSiteSettings } from '@/lib/site-settings';
import { SoftReveal } from '@/components/ui/SoftReveal';
import { ContactEnquiry } from './ContactEnquiry';

export const metadata: Metadata = { title: 'Contact us', description: 'Ask Manoyuti about therapy, research or wellbeing for your organisation. A simple way to start a conversation.' };

export default async function ContactPage() {
  const settings = await getSiteSettings();
  return (
    <div className="home-care contact-page-refresh">
      <section className="contact-page-heading" aria-labelledby="contact-title"><div className="wrap">
        <SoftReveal><span className="home-care-kicker">Contact Manoyuti</span><h1 id="contact-title">Let’s start with<br /><em>a conversation.</em></h1><p>Questions are welcome. Tell us a little about what you’re looking for, and we’ll help with the next step.</p></SoftReveal>
      </div></section>
      <section className="enquiry-experience contact-enquiry-section" aria-label="Contact details and enquiry form">
        <div className="wrap enquiry-layout">
          <SoftReveal className="enquiry-introduction contact-details-refresh">
            <div><span className="home-care-kicker">A note, at your own pace</span><h2>We’re here to listen.</h2><p>Send a short enquiry. We usually reply by email within 24 hours.</p></div>
            <dl><div><dt>Email</dt><dd><a href={`mailto:${settings.email}`}>{settings.email}</a></dd></div><div><dt>Where we work</dt><dd>{settings.location}</dd></div></dl>
            <div className="enquiry-booking"><span>Looking for a therapy appointment?</span><Link className="home-care-link" href="/booking/">Request a session<span aria-hidden="true">↗</span></Link></div>
            <p className="enquiry-note">For urgent support, please use the emergency contacts in the footer. This form isn’t monitored as an emergency service.</p>
          </SoftReveal>
          <SoftReveal delay={90}><Suspense fallback={<p role="status">Loading your enquiry form…</p>}><ContactEnquiry email={settings.email} /></Suspense></SoftReveal>
        </div>
      </section>
    </div>
  );
}
