import test from 'node:test';
import assert from 'node:assert/strict';
import {configuredWorkerEndpoint} from '../supabase/functions/_shared/worker-endpoint.js';

test('missing endpoint has no default', () => {
  for (const value of [undefined, null, '', 42]) assert.equal(configuredWorkerEndpoint(value), null);
});
test('operator-owned HTTPS endpoints work', () => {
  assert.equal(configuredWorkerEndpoint('https://worker.example.invalid'), 'https://worker.example.invalid/');
  assert.equal(configuredWorkerEndpoint('https://worker.example.invalid/analyze'), 'https://worker.example.invalid/analyze');
});
test('unsafe endpoint forms fail closed', () => {
  for (const value of ['http://worker.example.invalid', '//worker.example.invalid', 'relative/path', 'https://user:pass@worker.example.invalid', 'https://worker.example.invalid?token=example', 'https://worker.example.invalid#fragment', 'https://worker.example.invalid?', 'https:///worker.example.invalid', 'https://@worker.example.invalid', ' https://worker.example.invalid', 'https://worker.example.invalid\\other', 'https:///']) assert.equal(configuredWorkerEndpoint(value), null, value);
});
