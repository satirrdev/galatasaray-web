// Verifies hotlinked AN1 images without downloading them.
// Each unique URL gets one GET range request. A URL passes only on
// status 200 (full response) or 206 (partial content for the range)
// with a content type starting with "image/".

import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const RANGE_HEADER = 'bytes=0-1023';
const LIVE_TIMEOUT_MS = 15000;

function normalizeMods(modsInput) {
  if (Array.isArray(modsInput)) return modsInput;
  if (modsInput && typeof modsInput === 'object' && Array.isArray(modsInput.mods)) {
    return modsInput.mods;
  }
  return [];
}

// Ordered unique targets: icon first, then screenshot full, then thumb.
// First occurrence wins so a shared URL is fetched once and failures
// carry the id of the first entry that referenced it.
function collectTargets(mods) {
  const seen = new Map();
  const add = (id, url) => {
    if (typeof url !== 'string' || url.length === 0) return;
    if (!seen.has(url)) seen.set(url, { id, url });
  };

  for (const entry of mods) {
    if (!entry || typeof entry !== 'object') continue;
    const id = entry.id ?? null;
    add(id, entry.icon);
    const shots = Array.isArray(entry.screenshots) ? entry.screenshots : [];
    for (const shot of shots) {
      if (typeof shot === 'string') {
        add(id, shot);
      } else if (shot && typeof shot === 'object') {
        add(id, shot.full);
        add(id, shot.thumb);
      }
    }
  }
  return [...seen.values()];
}

function contentTypeOf(response) {
  const headers = response?.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get('content-type');
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === 'content-type') return headers[key];
  }
  return null;
}

export async function checkHotlinks(modsInput, { fetchImpl } = {}) {
  const targets = collectTargets(normalizeMods(modsInput));
  const doFetch = fetchImpl ?? globalThis.fetch;
  const failures = [];

  for (const { id, url } of targets) {
    const init = {
      method: 'GET',
      headers: {
        Range: RANGE_HEADER,
        'User-Agent': BROWSER_USER_AGENT,
      },
    };
    if (fetchImpl === undefined && typeof AbortSignal?.timeout === 'function') {
      init.signal = AbortSignal.timeout(LIVE_TIMEOUT_MS);
    }

    let response;
    try {
      response = await doFetch(url, init);
    } catch {
      failures.push({ id, url, status: 0 });
      continue;
    }

    const status = response?.status;
    const contentType = contentTypeOf(response);
    const isImage =
      typeof contentType === 'string' && contentType.trim().toLowerCase().startsWith('image/');
    if ((status !== 200 && status !== 206) || !isImage) {
      failures.push({ id, url, status });
    }
  }

  return { ok: failures.length === 0, failures };
}

const SNAPSHOT_URL = new URL('../src/_data/mods.json', import.meta.url);

async function main() {
  const snapshotPath = fileURLToPath(SNAPSHOT_URL);

  let raw;
  try {
    raw = await readFile(snapshotPath, 'utf8');
  } catch (err) {
    console.error(
      `Hotlink check: cannot read ${snapshotPath} (${err?.code ?? err?.message ?? err}). Run the scrape first.`
    );
    process.exitCode = 2;
    return;
  }

  let snapshot;
  try {
    snapshot = JSON.parse(raw);
  } catch (err) {
    console.error(`Hotlink check: ${snapshotPath} is not valid JSON (${err?.message ?? err}).`);
    process.exitCode = 2;
    return;
  }

  const mods = normalizeMods(snapshot);
  if (mods.length < 1) {
    console.error('Hotlink check: snapshot has fewer than 1 entry. Run the scrape first.');
    process.exitCode = 2;
    return;
  }

  const targets = collectTargets(mods);
  console.log(
    `Hotlink check: ${targets.length} unique image URLs across ${mods.length} entries.`
  );

  const { ok, failures } = await checkHotlinks(snapshot);
  if (!ok) {
    console.error(
      `Hotlink check failed: ${failures.length} of ${targets.length} URLs did not return 200/206 image/*.`
    );
    for (const failure of failures) {
      console.error(`  FAIL id=${failure.id} status=${failure.status} url=${failure.url}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`Hotlink check passed: all ${targets.length} URLs returned 200/206 image/*.`);
}

const entryPoint = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entryPoint !== null && entryPoint === import.meta.url) {
  main().catch((err) => {
    console.error(`Hotlink check: unexpected error (${err?.message ?? err}).`);
    process.exitCode = 2;
  });
}
