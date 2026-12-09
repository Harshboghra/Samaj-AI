// Build-time safety checks, not authentication or cryptographic JWT verification.
const allowed = new Set(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']);

export function validateBrowserEnv(env) {
  for (const name of Object.keys(env)) {
    if (name.startsWith('VITE_') && !allowed.has(name)) {
      throw new Error('Unreviewed frontend environment variable; VITE_* values are public');
    }
  }
  const url = env.VITE_SUPABASE_URL || '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
  if (!url && !key) return; // Credential-free build and CI remain supported.
  if (!url || !key) throw new Error('Both public Supabase settings must be configured');
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('Invalid public Supabase URL'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if ((parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) ||
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      parsed.pathname !== '/' || url !== url.trim()) {
    throw new Error('Use an HTTPS Supabase origin (HTTP only for loopback development)');
  }
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return;
  // A legacy anon JWT is supported; never accept service_role or other roles.
  const parts = key.split('.');
  if (parts.length === 3 && parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload?.role === 'anon') return;
    } catch { /* Reject malformed keys without printing their contents. */ }
  }
  throw new Error('Frontend Supabase key must be a publishable key or legacy anon JWT');
}

export function validatePagesBranch(env) {
  if (env.CF_PAGES === '1' && env.CF_PAGES_BRANCH !== 'main') {
    throw new Error('Non-main Pages builds are disabled until an isolated preview is configured');
  }
}
