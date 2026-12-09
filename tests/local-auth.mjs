// Run explicitly against a fresh local stack with email confirmations disabled.
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const origin = new URL(process.env.SAMAJ_LOCAL_URL ?? 'http://127.0.0.1:54321');
if (origin.hostname !== '127.0.0.1' || origin.protocol !== 'http:') {
  throw new Error('Auth integration tests require a loopback Supabase URL');
}
const key = process.env.SAMAJ_LOCAL_ANON_KEY;
if (!key) throw new Error('Set SAMAJ_LOCAL_ANON_KEY for this local instance');
const client = () => createClient(origin.origin, key, {auth: {persistSession:false, autoRefreshToken:false}});
const anon = client();
assert.equal((await anon.from('news_topics').select('slug')).data?.length, 6);
assert.ok((await anon.from('news_ingest_auth').select('id')).error);
const accounts = [];
for (let i = 0; i < 2; i++) {
  const db = client();
  const email = 'local-' + randomUUID() + '@example.org';
  const password = randomBytes(24).toString('hex');
  const signup = await db.auth.signUp({email, password});
  assert.equal(signup.error, null);
  const login = await db.auth.signInWithPassword({email, password});
  assert.equal(login.error, null);
  const id = login.data.user.id;
  assert.equal((await db.auth.getUser()).data.user?.id, id);
  accounts.push({db, id});
}
const [owner, other] = accounts;
assert.equal((await owner.db.from('news_admin_access_requests').insert({user_id:owner.id})).error, null);
assert.deepEqual((await owner.db.from('news_admin_access_requests').select('user_id,status')).data, [
  {user_id:owner.id, status:'pending'},
]);
assert.deepEqual((await other.db.from('news_admin_access_requests').select('user_id,status')).data, []);
assert.deepEqual((await owner.db.from('news_admin_members').select('user_id')).data, []);
assert.ok((await owner.db.rpc('samaj_claim_articles', {p_target:null})).error);
assert.deepEqual((await owner.db.rpc('news_admin_queue')).data, []);
for (const {db} of accounts) assert.equal((await db.auth.signOut()).error, null);
console.log('PASS local signup, password login, identity, private RPC, editor and cross-user RLS');
