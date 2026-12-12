import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBrowserEnv, validatePagesBranch, validateReleaseTarget } from '../scripts/browser-env.mjs';

const url = 'https://staging.example.invalid';
const publishable = 'sb_publishable_local_fixture';
const jwt = role => [Buffer.from(JSON.stringify({alg:'HS256'})).toString('base64url'),
  Buffer.from(JSON.stringify({role})).toString('base64url'), 'fixture_signature'].join('.');
const env = (key = publishable, origin = url) => ({
  VITE_SUPABASE_URL: origin, VITE_SUPABASE_PUBLISHABLE_KEY: key
});

test('credential-free CI and public browser keys work', () => {
  assert.doesNotThrow(() => validateBrowserEnv({}));
  assert.doesNotThrow(() => validateBrowserEnv(env()));
  assert.doesNotThrow(() => validateBrowserEnv(env(jwt('anon'))));
  assert.doesNotThrow(() => validateBrowserEnv(env(jwt('anon'), 'http://127.0.0.1:54321')));
});

test('rejects server credentials and unknown public variables without echoing values', () => {
  for (const key of ['sb_secret_' + 'fixture'.repeat(4), jwt('service_role'), jwt('authenticated'), 'bad.key.format', 'not-a-key']) {
    assert.throws(() => validateBrowserEnv(env(key)), e => /Frontend Supabase key/.test(e.message) && !e.message.includes(key));
  }
  assert.throws(() => validateBrowserEnv({...env(), VITE_WORKER_TOKEN:'fixture'}), /Unreviewed/);
  assert.throws(() => validateBrowserEnv({VITE_SUPABASE_URL:url}), /Both public/);
});

test('rejects insecure or non-origin URLs', () => {
  for (const origin of ['http://supabase.example.invalid', 'https://user:pass@example.invalid', 'https://example.invalid/rest/v1', 'https://example.invalid/?x=1', 'https://example.invalid/#x', 'not-a-url']) {
    assert.throws(() => validateBrowserEnv(env(publishable, origin)));
  }
});

test('only main can build on Pages until preview isolation is established', () => {
  assert.doesNotThrow(() => validatePagesBranch({}));
  assert.doesNotThrow(() => validatePagesBranch({CF_PAGES:'1',CF_PAGES_BRANCH:'main'}));
  for (const branch of [undefined, 'feature/story', 'security/foundation', 'oss/preparation']) {
    assert.throws(() => validatePagesBranch({CF_PAGES:'1',CF_PAGES_BRANCH:branch}), /Non-main/);
  }
});

test('configured archives cannot skip the target checks', () => {
  assert.doesNotThrow(() => validateReleaseTarget({SAMAJ_RELEASE_BUILD:'1'},{}));
  assert.doesNotThrow(() => validateReleaseTarget({},env()));
  assert.throws(() => validateReleaseTarget({SAMAJ_RELEASE_BUILD:'1'},env()), /explicit backend target/);
});

test('targeted release packaging requires explicitly separate staging and production origins', () => {
  const prod = 'https://production.example.invalid';
  const staging = {SAMAJ_RELEASE_TARGET:'staging',SAMAJ_RELEASE_BUILD:'1',SAMAJ_EXPECTED_SUPABASE_ORIGIN:url,SAMAJ_PRODUCTION_SUPABASE_ORIGIN:prod};
  assert.doesNotThrow(() => validateReleaseTarget({},{}));
  assert.doesNotThrow(() => validateReleaseTarget({...staging,SAMAJ_STAGING_PROFILE:'staging/profile.example.json'},env()));
  assert.throws(() => validateReleaseTarget(staging,env()),/staging profile/);
  assert.doesNotThrow(() => validateReleaseTarget({...staging,SAMAJ_RELEASE_TARGET:'production',SAMAJ_EXPECTED_SUPABASE_ORIGIN:prod},env(publishable,prod)));
  for (const bad of [{...staging,SAMAJ_RELEASE_BUILD:'0'},{...staging,CF_PAGES:'1'},
    {...staging,SAMAJ_RELEASE_TARGET:'unknown'},{...staging,SAMAJ_PRODUCTION_SUPABASE_ORIGIN:url},
    {...staging,SAMAJ_EXPECTED_SUPABASE_ORIGIN:prod},{...staging,SAMAJ_PRODUCTION_SUPABASE_ORIGIN:undefined}]) {
    assert.throws(() => validateReleaseTarget({...bad,SAMAJ_STAGING_PROFILE:'staging/profile.example.json'},env()));
  }
  assert.throws(() => validateReleaseTarget(staging,env(publishable,prod)));
  assert.throws(() => validateReleaseTarget(staging,{VITE_SUPABASE_URL:url}));
});
