'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';

export const ENQUIRY_TOPICS = ['General enquiry', 'Therapy', 'Research mentoring', 'Research collaboration', 'Organisation programmes', 'Events', 'Careers', 'Something else'];

export function EnquiryForm({ initialInterest = '', initialMessage = '', email }: { initialInterest?: string; initialMessage?: string; email: string }) {
  const id = useId();
  const [fields, setFields] = useState({ name: '', email: '', interest: ENQUIRY_TOPICS.includes(initialInterest) ? initialInterest : 'General enquiry', message: initialMessage });
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const lock = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (result) resultRef.current?.focus(); }, [result]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = event.currentTarget;
    for (const key of ['name', 'message'] as const) {
      if (!fields[key].trim()) {
        const field = form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement;
        field.setCustomValidity(key === 'name' ? 'Please enter your name.' : 'Please add a short message.');
        field.reportValidity();
        return;
      }
    }
    lock.current = true;
    setSending(true);
    setResult(null);
    try {
      const response = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fields.name.trim(), email: fields.email.trim(), interest: fields.interest, message: fields.message.trim(), phone: null, preferred_time: null })
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.success !== true) throw new Error(body?.error || 'Your message couldn’t be sent. Please try again, or email us directly.');
      setResult({ type: 'success', message: 'Thank you for reaching out. We’ll reply to your email within 24 hours.' });
      setFields({ name: '', email: '', interest: 'General enquiry', message: '' });
    } catch (error) {
      setResult({ type: 'error', message: error instanceof Error && error.message !== 'Failed to fetch' ? error.message : 'We couldn’t connect. Your message is still here—please try again.' });
    } finally { lock.current = false; setSending(false); }
  }

  return (
    <form className="enquiry-form" onSubmit={send} aria-busy={sending} aria-labelledby={`${id}-heading`} onInput={event => {
      const field = event.target as HTMLInputElement;
      if (typeof field.setCustomValidity === 'function') field.setCustomValidity('');
    }}>
      {result?.type === 'success' ? (
        <div ref={resultRef} tabIndex={-1} role="status" className="enquiry-success">
          <span className="enquiry-success-mark" aria-hidden="true">✓</span>
          <span className="home-care-kicker">Message received</span>
          <h3 id={`${id}-heading`}>We’re glad you reached out.</h3>
          <p>{result.message}</p>
          <p className="enquiry-note">This is an enquiry, rather than an appointment confirmation. You can <Link href="/booking/">request a session here</Link>.</p>
          <button className="home-care-link" type="button" onClick={() => { setResult(null); requestAnimationFrame(() => nameRef.current?.focus()); }}>Send another message<span aria-hidden="true">→</span></button>
        </div>
      ) : (
        <>
          <div className="enquiry-form-heading"><h3 id={`${id}-heading`}>Send a little hello.</h3><p>All four fields below help us reply to you.</p></div>
          {result && <div ref={resultRef} tabIndex={-1} role="alert" className="enquiry-error"><strong>Your message hasn’t been sent.</strong><p>{result.message}</p><a href={`mailto:${email}`}>Email us instead</a></div>}
          <div className="enquiry-name-email">
            <div className="enquiry-field"><label htmlFor={`${id}-name`}>Your name</label><input ref={nameRef} id={`${id}-name`} name="name" autoComplete="name" required maxLength={120} value={fields.name} onChange={event => setFields(prev => ({ ...prev, name: event.target.value }))} /></div>
            <div className="enquiry-field"><label htmlFor={`${id}-email`}>Email address</label><input id={`${id}-email`} name="email" type="email" autoComplete="email" required maxLength={254} value={fields.email} onChange={event => setFields(prev => ({ ...prev, email: event.target.value }))} /></div>
          </div>
          <div className="enquiry-field"><label htmlFor={`${id}-interest`}>What would you like to talk about?</label><select id={`${id}-interest`} name="interest" value={fields.interest} onChange={event => setFields(prev => ({ ...prev, interest: event.target.value }))}>{ENQUIRY_TOPICS.map(topic => <option key={topic}>{topic}</option>)}</select></div>
          <div className="enquiry-field"><label htmlFor={`${id}-message`}>Your message</label><textarea id={`${id}-message`} name="message" rows={4} required maxLength={5000} aria-describedby={`${id}-privacy`} placeholder="A question or a few words about what you’re looking for…" value={fields.message} onChange={event => setFields(prev => ({ ...prev, message: event.target.value }))} /></div>
          <p id={`${id}-privacy`} className="enquiry-note">Keep it brief; please leave out sensitive health details. Read our <Link href="/policies/#privacy">privacy policy</Link>.</p>
          <div className="enquiry-send-row"><button className="home-care-button" type="submit" disabled={sending}>{sending ? 'Sending your message…' : 'Send message'}<span aria-hidden="true">→</span></button><span>We reply within 24 hours.</span></div>
        </>
      )}
    </form>
  );
}
