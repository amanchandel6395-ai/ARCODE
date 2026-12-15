export function resolveRequestOrigin(reqHeaders: { get(name: string): string | null }): string {
  const host = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host');
  if (host) {
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto = reqHeaders.get('x-forwarded-proto') || (isLocal ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'https://ar-code-platform.vercel.app')
  );
}
