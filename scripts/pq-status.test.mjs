import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyState, mergeStatus, formatDelta, renderMarkdown, update } from './pq-status.mjs';

const T0 = new Date('2026-12-01T00:00:00Z');
const T1 = new Date('2026-12-15T00:00:00Z');

const site = { id: 'browser-site', component: 'browser -> site TLS', host: 'example.vercel.app', group: 'X25519MLKEM768', status: 'pq-hybrid', controller: 'Vercel' };
const stripe = { id: 'browser-stripe-api', component: 'browser -> Stripe API', host: 'api.stripe.com', group: 'X25519', status: 'classical-vendor-blocked', controller: 'Stripe', action: 'https://stripe.com/blog/pqc' };
const ssh = { id: 'dev-ssh-github', component: 'dev SSH -> GitHub', host: 'github.com', group: 'ecdh-sha2-nistp256', status: 'classical-ours', controller: 'developer', action: 'add KexAlgorithms ^mlkem768x25519-sha256 to ~/.ssh/config' };

test('first scan: every component is new, history starts', () => {
  const { state, delta } = mergeStatus(emptyState(), [site, stripe], T0);
  assert.equal(delta.newComponents.length, 2);
  assert.equal(delta.regressions.length, 0);
  assert.deepEqual(delta.pending.map((p) => p.id), ['browser-stripe-api']);
  const s = state.components.find((c) => c.id === 'browser-site');
  assert.equal(s.first_seen, T0.toISOString());
  assert.deepEqual(s.history, [{ at: T0.toISOString(), status: 'pq-hybrid', group: 'X25519MLKEM768', host: 'example.vercel.app' }]);
});

test('unchanged measurement updates last_checked only', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const { state, delta } = mergeStatus(s0, [site], T1);
  const s = state.components[0];
  assert.equal(s.last_checked, T1.toISOString());
  assert.equal(s.last_changed, T0.toISOString());
  assert.equal(s.history.length, 1);
  assert.equal(formatDelta(delta), 'No changes.');
});

test('vendor upgrade is reported as newly upgraded and keeps history', () => {
  const { state: s0 } = mergeStatus(emptyState(), [stripe], T0);
  const { state, delta } = mergeStatus(s0, [{ ...stripe, group: 'X25519MLKEM768', status: 'pq-hybrid' }], T1);
  assert.equal(delta.upgraded.length, 1);
  assert.equal(delta.pending.length, 0);
  assert.deepEqual(state.components[0].history.map((h) => h.status), ['classical-vendor-blocked', 'pq-hybrid']);
  assert.equal(state.components[0].first_seen, T0.toISOString());
});

test('regression (was pq-hybrid, now classical) is listed first', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site, ssh], T0);
  const { delta } = mergeStatus(s0, [{ ...site, group: 'X25519', status: 'classical-ours' }, ssh], T1);
  assert.equal(delta.regressions.length, 1);
  assert.match(formatDelta(delta).split('\n')[0], /^REGRESSIONS \(1\)/);
});

test('pending age counts days since the status last changed', () => {
  const { state: s0 } = mergeStatus(emptyState(), [ssh], T0);
  const { delta } = mergeStatus(s0, [ssh], T1);
  assert.equal(delta.pending[0].ageDays, 14);
});

test('components not measured this run are kept and listed', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site, stripe], T0);
  const { state, delta } = mergeStatus(s0, [site], T1);
  assert.equal(state.components.length, 2);
  assert.deepEqual(delta.notChecked.map((c) => c.id), ['browser-stripe-api']);
});

test('merge does not mutate the previous state', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const before = JSON.stringify(s0);
  mergeStatus(s0, [{ ...site, status: 'classical-ours', group: 'X25519' }], T1);
  assert.equal(JSON.stringify(s0), before);
});

test('invalid status is rejected', () => {
  assert.throws(() => mergeStatus(emptyState(), [{ id: 'x', status: 'secure' }], T0), /status must be one of/);
});

test('markdown escapes table pipes', () => {
  const { state } = mergeStatus(emptyState(), [{ ...ssh, action: 'a | b' }], T0);
  assert.match(renderMarkdown(state), /a \\\| b/);
});

test('update writes the json and the generated markdown side by side', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pq-status-'));
  const file = join(dir, 'pq-status.json');
  update([site], file, T0);
  const { delta } = update([{ ...site, status: 'classical-ours', group: 'X25519' }], file, T1);
  assert.equal(delta.regressions.length, 1);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).components[0].history.length, 2);
  assert.ok(existsSync(join(dir, 'PQ-STATUS.md')));
});

const T2 = new Date('2026-12-20T00:00:00Z');
const unknownSite = { ...site, group: null, status: 'unknown', action: 'handshake failed (timeout); re-run' };

test('an unknown result keeps the last known status and is listed as inconclusive', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const { state, delta } = mergeStatus(s0, [unknownSite], T1);
  const s = state.components[0];
  assert.equal(s.status, 'pq-hybrid');
  assert.equal(s.group, 'X25519MLKEM768');
  assert.equal(s.last_changed, T0.toISOString());
  assert.equal(s.last_checked, T1.toISOString());
  assert.equal(s.last_result.status, 'unknown');
  assert.deepEqual(delta.inconclusive.map((c) => c.id), ['browser-site']);
  assert.match(formatDelta(delta), /Inconclusive this run \(1\)/);
});

test('hybrid, unknown, then classical is still a regression', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const { state: s1 } = mergeStatus(s0, [unknownSite], T1);
  const { state, delta } = mergeStatus(s1, [{ ...site, group: 'X25519', status: 'classical-ours' }], T2);
  assert.equal(delta.regressions.length, 1);
  assert.equal(state.components[0].last_result, undefined);
});

test('hybrid, timeout, hybrid again is not reported as an upgrade', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const { state: s1 } = mergeStatus(s0, [unknownSite], T1);
  const { delta } = mergeStatus(s1, [site], T2);
  assert.equal(delta.upgraded.length, 0);
  assert.equal(formatDelta(delta), 'No changes.');
});

test('pending age keeps counting through an inconclusive run', () => {
  const { state: s0 } = mergeStatus(emptyState(), [stripe], T0);
  const { delta } = mergeStatus(s0, [{ ...stripe, group: null, status: 'unknown' }], T1);
  assert.equal(delta.pending[0].ageDays, 14);
});

test('a host change on the same id is a recorded change', () => {
  const { state: s0 } = mergeStatus(emptyState(), [site], T0);
  const { state } = mergeStatus(s0, [{ ...site, host: 'other.vercel.app' }], T1);
  assert.deepEqual(state.components[0].history.map((h) => h.host), ['example.vercel.app', 'other.vercel.app']);
});

test('update with a custom file name writes PQ-STATUS.md beside it, not over it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pq-status-'));
  const file = join(dir, 'status.json');
  update([site], file, T0);
  update([site], file, T1);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).components.length, 1);
  assert.match(readFileSync(join(dir, 'PQ-STATUS.md'), 'utf8'), /^# Post-quantum status/);
});
