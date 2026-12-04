/** Compare the browser Origin with the public request host, not Next's internal hostname. */
export function isSameOrigin(request: Pick<Request, 'headers' | 'url'>): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get('host') || new URL(request.url).host;
    const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || new URL(request.url).protocol.slice(0, -1);
    return ['http', 'https'].includes(protocol) && parsed.protocol === `${protocol}:` && parsed.origin === origin && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}
