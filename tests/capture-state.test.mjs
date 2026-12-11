import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DETERMINISTIC_QUARANTINE_MS,
  TRANSIENT_QUARANTINE_MS,
  assessDiscovery,
  assessSystemicFailure,
  classifyFailure,
  emptyCaptureState,
  isQuarantined,
  readCaptureState,
  recordCaptureOutcome,
  writeCaptureStateAtomic,
} from '../scripts/capture-state.mjs';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function at(ms) {
  return new Date(ms).toISOString();
}

test('classifyFailure separates transient transport faults from deterministic rejections', () => {
  assert.equal(classifyFailure({ status: 500 }), 'transient');
  assert.equal(classifyFailure({ status: 503 }), 'transient');
  assert.equal(classifyFailure({ status: 429 }), 'transient');
  assert.equal(classifyFailure({ name: 'AbortError' }), 'transient');
  assert.equal(classifyFailure({ name: 'TypeError', message: 'fetch failed' }), 'transient');
  assert.equal(classifyFailure({ transient: true }), 'transient');
  assert.equal(classifyFailure({ status: 404 }), 'deterministic');
  assert.equal(classifyFailure({ status: 403 }), 'deterministic');
  assert.equal(classifyFailure(new Error('apkUrl not allowlisted')), 'deterministic');
});

test('deterministic failure quarantines 30 days and success clears the record', () => {
  let state = emptyCaptureState();
  state = recordCaptureOutcome(state, {
    failures: [{ id: 101, slug: 'bad-mod', kind: 'deterministic', error: 'not allowlisted' }],
    now: NOW,
  });
  const record = state.failures['101'];
  assert.equal(record.kind, 'deterministic');
  assert.equal(record.attempts, 1);
  assert.equal(record.quarantinedUntil, at(NOW.getTime() + DETERMINISTIC_QUARANTINE_MS));
  assert.equal(record.firstFailedAt, NOW.toISOString());
  assert.equal(isQuarantined(state, 101, NOW), true);
  assert.equal(isQuarantined(state, 101, new Date(NOW.getTime() + DETERMINISTIC_QUARANTINE_MS + 1000)), false);

  state = recordCaptureOutcome(state, { successes: [101], now: NOW });
  assert.equal(state.failures['101'], undefined);
});

test('transient failure parks for 7 days only after 3 consecutive attempts', () => {
  let state = emptyCaptureState();
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    state = recordCaptureOutcome(state, {
      failures: [{ id: 202, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
      now: new Date(NOW.getTime() + (attempt - 1) * 60_000),
    });
  }
  const record = state.failures['202'];
  assert.equal(record.kind, 'transient');
  assert.equal(record.attempts, 0);
  assert.equal(record.quarantinedUntil, at(NOW.getTime() + 2 * 60_000 + TRANSIENT_QUARANTINE_MS));
  assert.equal(isQuarantined(state, 202, new Date(NOW.getTime() + DAY)), true);
});

test('transient failure below the limit does not quarantine', () => {
  let state = emptyCaptureState();
  state = recordCaptureOutcome(state, {
    failures: [{ id: 303, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
    now: NOW,
  });
  assert.equal(state.failures['303'].attempts, 1);
  assert.equal(state.failures['303'].quarantinedUntil, '');
  assert.equal(isQuarantined(state, 303, NOW), false);
});

test('expired quarantine starts a fresh attempt cycle', () => {
  let state = recordCaptureOutcome(emptyCaptureState(), {
    failures: [{ id: 404, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
    now: NOW,
  });
  state = recordCaptureOutcome(state, {
    failures: [{ id: 404, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
    now: new Date(NOW.getTime() + 60_000),
  });
  state = recordCaptureOutcome(state, {
    failures: [{ id: 404, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
    now: new Date(NOW.getTime() + 120_000),
  });
  assert.equal(isQuarantined(state, 404, new Date(NOW.getTime() + DAY)), true);

  const afterPark = new Date(NOW.getTime() + 2 * 60_000 + TRANSIENT_QUARANTINE_MS + 1000);
  state = recordCaptureOutcome(state, {
    failures: [{ id: 404, slug: 'flaky-mod', kind: 'transient', error: 'HTTP 503' }],
    now: afterPark,
  });
  assert.equal(state.failures['404'].attempts, 1);
  assert.equal(state.failures['404'].quarantinedUntil, '');
  assert.equal(state.failures['404'].firstFailedAt, NOW.toISOString());
});

test('assessDiscovery passes a stable discovery and rejects listing failures', () => {
  const discovery = {
    discovered: [{ id: 1 }, { id: 2 }],
    byCategory: { action: 1, puzzle: 1 },
    failures: [],
  };
  assert.equal(assessDiscovery(discovery, { discovery: { count: 2 } }).ok, true);
  assert.equal(assessDiscovery(discovery, emptyCaptureState()).ok, true);

  const failed = { ...discovery, failures: [{ category: 'action', page: 2, error: 'HTTP 500' }] };
  const result = assessDiscovery(failed, emptyCaptureState());
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /listing failure action page 2/.test(e)));
});

test('assessDiscovery fail-closes on more than 2% drop and empty categories', () => {
  const atFloor = {
    discovered: Array.from({ length: 980 }, (_, i) => ({ id: i })),
    byCategory: { action: 980 },
    failures: [],
  };
  assert.equal(assessDiscovery(atFloor, { discovery: { count: 1000 } }).ok, true);

  const belowFloor = { ...atFloor, discovered: atFloor.discovered.slice(0, 979) };
  const dropped = assessDiscovery(belowFloor, { discovery: { count: 1000 } });
  assert.equal(dropped.ok, false);
  assert.ok(dropped.errors.some((e) => /more than 2% below previous count 1000/.test(e)));

  const emptyCategory = {
    discovered: [{ id: 1 }],
    byCategory: { action: 1, puzzle: 0 },
    failures: [],
  };
  const empty = assessDiscovery(emptyCategory, emptyCaptureState());
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.some((e) => /category puzzle returned no titles/.test(e)));

  const zero = assessDiscovery({ discovered: [], byCategory: {}, failures: [] }, emptyCaptureState());
  assert.equal(zero.ok, false);
  assert.ok(zero.errors.some((e) => /zero titles/.test(e)));
});

test('assessSystemicFailure needs both more than 25 transient failures and more than 20% of attempts', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ id: i, kind: 'transient' }));
  assert.equal(assessSystemicFailure({ failures: many(26), attempted: 100 }).systemic, true);
  assert.equal(assessSystemicFailure({ failures: many(26), attempted: 200 }).systemic, false);
  assert.equal(assessSystemicFailure({ failures: many(20), attempted: 50 }).systemic, false);
  assert.equal(assessSystemicFailure({ failures: many(0), attempted: 0 }).systemic, false);
  assert.equal(assessSystemicFailure({ failures: [], attempted: 100, discoveryFailures: 1 }).systemic, true);
});

test('capture state persists and normalizes to disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'galatasa-state-'));
  const file = path.join(dir, 'capture-state.json');
  try {
    assert.deepEqual(readCaptureState(file), emptyCaptureState());
    const state = recordCaptureOutcome(emptyCaptureState(), {
      failures: [{ id: 505, slug: 'bad-mod', kind: 'deterministic', error: 'no apk' }],
      now: NOW,
    });
    state.discovery = { count: 3955, byCategory: { action: 1 }, capturedAt: NOW.toISOString() };
    writeCaptureStateAtomic(file, state);
    const loaded = readCaptureState(file);
    assert.equal(loaded.discovery.count, 3955);
    assert.equal(loaded.failures['505'].kind, 'deterministic');
    assert.equal(isQuarantined(loaded, 505, NOW), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
