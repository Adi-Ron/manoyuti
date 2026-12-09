import { JOURNEY_STEPS } from '@/lib/utils';
import { getSiteSettings } from '@/lib/site-settings';
import { Hero } from './_components/Hero';
import { Journey } from './_components/Journey';
import { Practice } from './_components/Practice';
import { Support } from './_components/Support';
import { Enquiry } from './_components/Enquiry';
import { WomensWellbeing } from '@/components/sections/WomensWellbeing';

export default async function HomePage() {
  const settings = await getSiteSettings();

  return (
    <>
      <Hero settings={settings} />
      <Journey steps={JOURNEY_STEPS} />
      <Practice />
      <Support />
      <WomensWellbeing />
      <Enquiry email={settings.email} />
    </>
  );
}
