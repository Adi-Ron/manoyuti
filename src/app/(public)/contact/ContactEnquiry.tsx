'use client';

import { useSearchParams } from 'next/navigation';
import { EnquiryForm } from '@/components/sections/EnquiryForm';

export function ContactEnquiry({ email }: { email: string }) {
  const params = useSearchParams();
  const interest = params.get('interest') || '';
  const about = params.get('about') || '';
  return <EnquiryForm key={`${interest}:${about}`} email={email} initialInterest={interest} initialMessage={about ? `I’d like to find out about ${about}.` : ''} />;
}
