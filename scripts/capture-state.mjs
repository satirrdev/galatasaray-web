import fs from 'node:fs';
import path from 'node:path';

export const STATE_VERSION = 1;
export const DETERMINISTIC_QUARANTINE_MS = 30 * 24 * 60 * 60 * 1000;
export const TRANSIENT_QUARANTINE_MS = 7 * 24 * 60 * 60 * 1000;
export const TRANSIENT_ATTEMPT_LIMIT = 3;
export const DISCOVERY_DROP_RATIO = 0.02;
export const SYSTEMIC_TRANSIENT_FLOOR = 25;
export const SYSTEMIC_TRANSIENT_RATIO = 0.2;

export function emptyCaptureState() {
  return { version: STATE_VERSION, updatedAt: '', discovery: null, failures: {} };
}

export function normalizeCaptureState(raw) {
  const state = emptyCaptureState();
  if (!raw || typeof raw !== 'object') return state;
  state.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : '';
  if (raw.discovery && typeof raw.discovery === 'object') {
    state.discovery = {
      count: Number.isFinite(Number(raw.discovery.count)) ? Number(raw.discovery.count) : 0,
      byCategory: raw.discovery.byCategory && typeof raw.discovery.byCategory === 'object' ? raw.discovery.byCategory : {},
      capturedAt: typeof raw.discovery.capturedAt === 'string' ? raw.discovery.capturedAt : '',
    };
  }
  const failures = raw.failures && typeof raw.failures === 'object' ? raw.failures : {};
  for (const [key, value] of Object.entries(failures)) {
    if (!value || typeof value !== 'object') continue;
    const id = Number(key);
    if (!Number.isFinite(id)) continue;
    state.failures[String(id)] = {
      slug: String(value.slug ?? ''),
      kind: value.kind === 'transient' ? 'transient' : 'deterministic',
      attempts: Number.isFinite(Number(value.attempts)) ? Math.max(0, Math.floor(Number(value.attempts))) : 0,
      firstFailedAt: typeof value.firstFailedAt === 'string' ? value.firstFailedAt : '',
      lastFailedAt: typeof value.lastFailedAt === 'string' ? value.lastFailedAt : '',
      quarantinedUntil: typeof value.quarantinedUntil === 'string' ? value.quarantinedUntil : '',
      error: String(value.error ?? ''),
    };
  }
  return state;
}

export function readCaptureState(filePath) {
  if (!fs.existsSync(filePath)) return emptyCaptureState();
  return normalizeCaptureState(JSON.parse(fs.readFileSync(filePath, 'utf8')));
}

export function writeCaptureStateAtomic(filePath, state) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function toMillis(value) {
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? ms : Date.now();
}

export function isQuarantined(state, id, now) {
  const record = state?.failures?.[String(id)];
  if (!record || !record.quarantinedUntil) return false;
  return toMillis(record.quarantinedUntil) > toMillis(now);
}

export function classifyFailure(err) {
  const status = Number(err?.status);
  if (Number.isFinite(status)) {
    if (status === 429 || status >= 500) return 'transient';
    if (status >= 400) return 'deterministic';
  }
  const name = String(err?.name ?? '');
  if (name === 'AbortError' || name === 'TimeoutError' || name === 'TypeError') return 'transient';
  if (err?.transient === true) return 'transient';
  return 'deterministic';
}

export function recordCaptureOutcome(state, { successes = [], failures = [], now } = {}) {
  const next = normalizeCaptureState(state);
  const nowMs = toMillis(now);
  const nowISO = new Date(nowMs).toISOString();
  const failureEntries = Array.isArray(failures) ? failures : [];
  const successIds = new Set((Array.isArray(successes) ? successes : []).map((id) => String(id)));

  for (const id of successIds) delete next.failures[id];

  for (const failure of failureEntries) {
    const key = String(failure?.id ?? '');
    if (!key) continue;
    if (successIds.has(key)) continue;
    const kind = failure.kind === 'transient' || failure.kind === 'deterministic'
      ? failure.kind
      : classifyFailure(failure.error);
    const prev = next.failures[key];
    let attempts = Number(prev?.attempts) || 0;
    attempts += 1;

    let quarantinedUntil = '';
    if (kind === 'deterministic') {
      quarantinedUntil = new Date(nowMs + DETERMINISTIC_QUARANTINE_MS).toISOString();
      attempts = 1;
    } else if (attempts >= TRANSIENT_ATTEMPT_LIMIT) {
      quarantinedUntil = new Date(nowMs + TRANSIENT_QUARANTINE_MS).toISOString();
      attempts = 0;
    }

    next.failures[key] = {
      slug: String(failure.slug ?? prev?.slug ?? ''),
      kind,
      attempts,
      firstFailedAt: prev?.firstFailedAt || nowISO,
      lastFailedAt: nowISO,
      quarantinedUntil,
      error: String(failure.error ?? failure.message ?? ''),
    };
  }

  next.updatedAt = nowISO;
  return next;
}

export function assessDiscovery(discovery, previousState) {
  const errors = [];
  if (!discovery || !Array.isArray(discovery.discovered)) {
    return { ok: false, errors: ['discovery result missing'] };
  }
  for (const failure of Array.isArray(discovery.failures) ? discovery.failures : []) {
    errors.push(`listing failure ${failure.category} page ${failure.page}: ${failure.error}`);
  }
  const total = discovery.discovered.length;
  if (total === 0) errors.push('discovery returned zero titles');
  const previousCount = Number(previousState?.discovery?.count);
  if (Number.isFinite(previousCount) && previousCount > 0) {
    const floor = previousCount * (1 - DISCOVERY_DROP_RATIO);
    if (total < floor) {
      errors.push(`discovery count ${total} is more than 2% below previous count ${previousCount}`);
    }
  }
  for (const [category, count] of Object.entries(discovery.byCategory ?? {})) {
    if (!Number.isFinite(Number(count)) || Number(count) <= 0) {
      errors.push(`category ${category} returned no titles`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function assessSystemicFailure({ failures = [], attempted = 0, discoveryFailures = 0 } = {}) {
  if (discoveryFailures > 0) {
    return { systemic: true, reason: 'discovery failed' };
  }
  const transient = failures.filter((failure) => failure.kind === 'transient').length;
  const total = Math.max(0, Number(attempted) || 0);
  if (transient > SYSTEMIC_TRANSIENT_FLOOR && transient > total * SYSTEMIC_TRANSIENT_RATIO) {
    return {
      systemic: true,
      reason: `${transient} transient failures of ${total} attempts exceeds systemic threshold`,
    };
  }
  return { systemic: false, reason: '' };
}
