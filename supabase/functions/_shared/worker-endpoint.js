// The endpoint is operator-owned. No production fallback.
export function configuredWorkerEndpoint(raw) {
  if (typeof raw !== 'string' || !raw || raw !== raw.trim() || !raw.startsWith('https://') || raw[8] === '/' || raw.slice(8).split('/')[0].includes('@') || /[\\\s]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash || raw.includes('?') || raw.includes('#')) return null;
    return url.href;
  } catch {
    return null;
  }
}
