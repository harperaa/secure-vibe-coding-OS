#!/usr/bin/env node
/**
 * Post-quantum status tracker.
 *
 * One file per site, docs/security/pq-status.json (gitignored: it lists the
 * site's weak links), is the source of truth for which links are hybrid
 * post-quantum and which are still pending. docs/security/PQ-STATUS.md is a
 * generated summary for humans.
 *
 * Every scan (the pq-migrate skill, scripts/pq-check.mjs) hands its fresh
 * measurements to `mergeStatus`, which updates entries without losing history
 * and returns the delta: regressions first, then upgrades, new components and
 * what is still pending. An entry only changes status through a measurement,
 * so "fixed" always means "re-measured and seen to be hybrid". An `unknown`
 * result (timeout, a client that cannot tell) never overwrites a known status:
 * the entry keeps it, records `last_result`, and is listed as inconclusive.
 *
 * Usage:
 *   node scripts/pq-status.mjs update <measurements.json> [--file <status.json>]
 *   node scripts/pq-status.mjs show [--file <status.json>]
 * A measurements file is a JSON array of
 *   { id, component, host, group, status, controller, action }
 * Tests: node --test scripts/pq-status.test.mjs
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const STATUS_FILE = 'docs/security/pq-status.json';
export const STATUSES = [
  'pq-hybrid',
  'classical-ours',
  'classical-vendor-blocked',
  'not-applicable',
  'unknown',
];
const HISTORY_LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const isClassical = (s) => s === 'classical-ours' || s === 'classical-vendor-blocked';

/** Empty state for a site that has never been scanned. */
export function emptyState() {
  return { version: 1, updated: null, components: [] };
}

function validate(m) {
  if (!m || typeof m.id !== 'string' || !m.id) throw new Error('measurement needs an id');
  if (!STATUSES.includes(m.status)) {
    throw new Error(`measurement ${m.id}: status must be one of ${STATUSES.join(', ')}`);
  }
}

/**
 * Merge fresh measurements into the previous state.
 * Pure: returns { state, delta } and never mutates its inputs.
 * Components not measured this run are kept as they were and listed in
 * delta.notChecked.
 */
export function mergeStatus(prev, measurements, now = new Date()) {
  const at = now.toISOString();
  const byId = new Map((prev?.components ?? []).map((c) => [c.id, structuredClone(c)]));
  const delta = { regressions: [], upgraded: [], newComponents: [], pending: [], inconclusive: [], notChecked: [] };
  const seen = new Set();

  for (const m of measurements) {
    validate(m);
    seen.add(m.id);
    const fields = {
      component: m.component ?? m.id,
      host: m.host ?? null,
      group: m.group ?? null,
      status: m.status,
      controller: m.controller ?? null,
      action: m.action ?? null,
    };
    const old = byId.get(m.id);
    if (!old) {
      const entry = {
        id: m.id,
        ...fields,
        first_seen: at,
        last_checked: at,
        last_changed: at,
        history: [{ at, status: m.status, group: fields.group, host: fields.host }],
      };
      byId.set(m.id, entry);
      delta.newComponents.push(entry);
    } else if (m.status === 'unknown' && old.status !== 'unknown') {
      // Inconclusive: keep the last known status, group and last_changed so a later
      // classical result is still a regression and the pending age keeps counting.
      const entry = { ...old, last_checked: at, last_result: { at, status: 'unknown', action: fields.action } };
      byId.set(m.id, entry);
      delta.inconclusive.push(entry);
    } else {
      const changed = old.status !== m.status || old.group !== fields.group || old.host !== fields.host;
      const entry = { ...old, ...fields, last_checked: at };
      delete entry.last_result;
      if (changed) {
        entry.last_changed = at;
        entry.history = [...(old.history ?? []), { at, status: m.status, group: fields.group, host: fields.host }].slice(
          -HISTORY_LIMIT
        );
        if (old.status === 'pq-hybrid' && isClassical(m.status)) delta.regressions.push({ from: old, to: entry });
        else if (old.status !== 'pq-hybrid' && m.status === 'pq-hybrid') delta.upgraded.push({ from: old, to: entry });
      }
      byId.set(m.id, entry);
    }
    const entry = byId.get(m.id);
    if (isClassical(entry.status)) {
      const ageDays = Math.floor((now - new Date(entry.last_changed)) / DAY_MS);
      delta.pending.push({ ...entry, ageDays });
    }
  }
  for (const [id, c] of byId) if (!seen.has(id)) delta.notChecked.push(c);

  const components = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { state: { version: 1, updated: at, components }, delta };
}

const line = (c) => `${c.component}${c.host ? ` (${c.host})` : ''}: ${c.group ?? 'n/a'}`;

/** Human-readable delta. Regressions always come first. */
export function formatDelta(delta) {
  const out = [];
  if (delta.regressions.length) {
    out.push(`REGRESSIONS (${delta.regressions.length}): was pq-hybrid, now classical`);
    for (const r of delta.regressions) out.push(`  !! ${line(r.to)} [${r.to.status}] ${r.to.action ?? ''}`.trimEnd());
  }
  if (delta.upgraded.length) {
    out.push(`Newly upgraded (${delta.upgraded.length}):`);
    for (const u of delta.upgraded) out.push(`  + ${line(u.to)} (was ${u.from.status})`);
  }
  if (delta.newComponents.length) {
    out.push(`New components (${delta.newComponents.length}):`);
    for (const n of delta.newComponents) out.push(`  * ${line(n)} [${n.status}]`);
  }
  if (delta.pending.length) {
    out.push(`Still pending (${delta.pending.length}):`);
    for (const p of delta.pending) {
      out.push(`  - ${line(p)} [${p.status}, ${p.ageDays} days] ${p.action ?? ''}`.trimEnd());
    }
  }
  if (delta.inconclusive.length) {
    out.push(`Inconclusive this run (${delta.inconclusive.length}), last known status kept:`);
    for (const c of delta.inconclusive) out.push(`  ? ${line(c)} [${c.status}] ${c.last_result.action ?? ''}`.trimEnd());
  }
  if (delta.notChecked.length) out.push(`Not checked this run: ${delta.notChecked.map((c) => c.id).join(', ')}`);
  if (!out.length) out.push('No changes.');
  return out.join('\n');
}

const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The generated PQ-STATUS.md. */
export function renderMarkdown(state) {
  const rows = state.components.map(
    (c) =>
      `| ${cell(c.component)} | ${cell(c.host)} | ${cell(c.group)} | ${cell(c.status)} | ${cell(c.controller)} | ${cell(
        c.action
      )} | ${cell(c.last_checked?.slice(0, 10))} | ${cell(c.last_changed?.slice(0, 10))} |`
  );
  return [
    '# Post-quantum status',
    '',
    `Generated from \`${STATUS_FILE}\` on ${state.updated?.slice(0, 10) ?? 'never'}. Do not edit by hand.`,
    'See docs/security/POST-QUANTUM.md for what each status means.',
    '',
    '| Component | Host | Key exchange | Status | Controlled by | Next action | Last checked | Last changed |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

export function loadState(file = STATUS_FILE) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : emptyState();
}

export function saveState(state, file = STATUS_FILE) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state, null, 2) + '\n');
  writeFileSync(join(dirname(file), 'PQ-STATUS.md'), renderMarkdown(state));
}

/** Load, merge, save, and return the printable delta. */
export function update(measurements, file = STATUS_FILE, now = new Date()) {
  const { state, delta } = mergeStatus(loadState(file), measurements, now);
  saveState(state, file);
  return { state, delta, text: formatDelta(delta) };
}

function main(argv) {
  let file = STATUS_FILE;
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--file') file = argv[++i];
    else args.push(argv[i]);
  }
  const [cmd, input] = args;
  if (cmd === 'update' && input) {
    const { text } = update(JSON.parse(readFileSync(input, 'utf8')), file);
    console.log(text);
    return 0;
  }
  if (cmd === 'show') {
    console.log(renderMarkdown(loadState(file)));
    return 0;
  }
  console.error('usage: node scripts/pq-status.mjs update <measurements.json> [--file <status.json>] | show');
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
