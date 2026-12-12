// Build-time safety checks, not authentication or cryptographic JWT verification.
import {checkStagingFile} from './staging.mjs';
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

// Explicit release packaging only. These operator-supplied origins are a
// configuration guard, not proof of provider/account isolation.
export function validateReleaseTarget(env, browserEnv) {
  const target = env.SAMAJ_RELEASE_TARGET;
  if ((env.SAMAJ_ENVIRONMENT === 'staging' && target !== 'staging') ||
      (target && env.SAMAJ_ENVIRONMENT && env.SAMAJ_ENVIRONMENT !== target)) {
    throw new Error('Environment and release target disagree');
  }
  if(env.SAMAJ_STAGING_PROFILE!==undefined&&target!=='staging')throw new Error('Staging profile requires a staging target');
  if (target === undefined) {
    if (env.SAMAJ_RELEASE_BUILD === '1' && (browserEnv.VITE_SUPABASE_URL || browserEnv.VITE_SUPABASE_PUBLISHABLE_KEY)) {
      throw new Error('Configured release packaging requires an explicit backend target');
    }
    return; // Credential-free CI and ordinary local development.
  }
  if (!['staging','production'].includes(target) || env.SAMAJ_RELEASE_BUILD !== '1') {
    throw new Error('Release target requires the corresponding-source release build');
  }
  if (env.CF_PAGES === '1') throw new Error('Targeted releases must be packaged outside automatic Pages builds');
  const origin = value => {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash && u.pathname === '/' && value === value.trim()) return u.origin;
    } catch { /* Reject without printing configuration. */ }
    throw new Error('Release requires a valid expected HTTPS backend origin');
  };
  const actual = origin(browserEnv.VITE_SUPABASE_URL);
  const expected = origin(env.SAMAJ_EXPECTED_SUPABASE_ORIGIN);
  const production = origin(env.SAMAJ_PRODUCTION_SUPABASE_ORIGIN);
  if (target === 'staging') checkStagingFile(env.SAMAJ_STAGING_PROFILE,browserEnv,production);
  if (!browserEnv.VITE_SUPABASE_PUBLISHABLE_KEY || actual !== expected ||
      (target === 'staging' ? expected === production : expected !== production)) {
    throw new Error('Release backend does not match the approved target');
  }
}
