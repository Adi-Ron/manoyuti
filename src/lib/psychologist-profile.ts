import { PeopleError, type Psychologist } from './psychologists';

export const EXPERIENCE_OPTIONS = [
  { value: 'under_1', label: 'Less than 1 year' },
  { value: '1_3', label: '1–3 years' },
  { value: '4_7', label: '4–7 years' },
  { value: '8_12', label: '8–12 years' },
  { value: '13_plus', label: '13+ years' }
];

export function validateProfile(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new PeopleError('Please complete your profile.');
  const body = input as Record<string, unknown>;
  const text = (key: string, min: number, max: number) => {
    const value = typeof body[key] === 'string' ? (body[key] as string).trim() : '';
    if (value.length < min || value.length > max) throw new PeopleError(`Please check your ${key.replaceAll('_', ' ')}.`);
    return value;
  };
  const full_name = text('full_name', 1, 120);
  const contact_email = text('contact_email', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email)) throw new PeopleError('Enter a valid contact email.');
  if (typeof body.age !== 'number' || !Number.isInteger(body.age) || body.age < 18 || body.age > 100) throw new PeopleError('Enter your age as a whole number between 18 and 100.');
  const specialisation = text('specialisation', 2, 160);
  const experience_band = text('experience_band', 1, 20);
  if (!EXPERIENCE_OPTIONS.some(option => option.value === experience_band)) throw new PeopleError('Choose your years of experience.');
  return { full_name, contact_email, age: body.age, specialisation, experience_band, bio: text('bio', 20, 500) };
}

export function hasCompleteProfile(person: Psychologist): boolean {
  try { validateProfile(person); return Boolean(person.photo_path && person.photo_path.startsWith(`${person.id}/`)); }
  catch { return false; }
}
