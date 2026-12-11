import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CaptureError,
  buildDetailUrl,
  buildFilePageUrl,
  isAllowlistedApkUrl,
  parseDetail,
  parseFilePage,
  validateSnapshot,
  mergeSnapshot,
  scrapeWhitelist,
} from '../scripts/scrape.mjs';

const detailHtml = fs.readFileSync(new URL('./fixtures/detail-7523.html', import.meta.url), 'utf8');
const fileHtml = fs.readFileSync(new URL('./fixtures/filepage-7523.html', import.meta.url), 'utf8');
const ENTRY = { id: 7523, slug: 'epic-plane-evolution-mod' };
const DETAIL_URL = 'https://an1.com/7523-epic-plane-evolution-mod.html';
const APK_URL = 'https://files.an1.net/epic-plane-evolution-mod_1.17.1-an1.com.apk';
const NOW = new Date('2026-12-11T12:00:00.000Z');

function parsed() {
  return parseDetail(detailHtml, { id: ENTRY.id, slug: ENTRY.slug, detailUrl: DETAIL_URL });
}

function finalEntry(overrides = {}) {
  return {
    ...parsed(),
    filePageUrl: buildFilePageUrl(ENTRY.id),
    apkUrl: APK_URL,
    capturedAt: NOW.toISOString(),
    ...overrides,
  };
}

function secondEntry(overrides = {}) {
  return finalEntry({
    id: 5614,
    slug: 'zombie-gunship-survival-mod',
    title: 'Zombie Gunship Survival (MOD)',
    detailUrl: 'https://an1.com/5614-zombie-gunship-survival-mod.html',
    filePageUrl: buildFilePageUrl(5614),
    apkUrl: 'https://files.an1.net/zombie-gunship-survival-mod_1.0-an1.com.apk',
    updatedAt: '2026-12-01',
    ...overrides,
  });
}

const WL2 = [
  { id: 7523, slug: 'epic-plane-evolution-mod' },
  { id: 5614, slug: 'zombie-gunship-survival-mod' },
];

function validSnapshot(mods = [finalEntry(), secondEntry()]) {
  return { generatedAt: NOW.toISOString(), source: 'https://an1.com', mods };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, text: async () => body };
}

test('buildDetailUrl and buildFilePageUrl', () => {
  assert.equal(buildDetailUrl(ENTRY), DETAIL_URL);
  assert.equal(buildFilePageUrl(7523), 'https://an1.com/file_7523-dw.html');
});

test('isAllowlistedApkUrl only https three AN1 file hosts .apk', () => {
  assert.equal(isAllowlistedApkUrl(APK_URL), true);
  assert.equal(isAllowlistedApkUrl('https://files.an1.net/epic-plane-evolution-mod_1.17.1-an1.com.apk'), true);
  assert.equal(isAllowlistedApkUrl('https://files.an1.co/melon-sandbox-mod_40.3-an1.com.apk'), true);
  assert.equal(isAllowlistedApkUrl('https://file.an1.co/dubai-drift-2-mod_2.6.0-an1.com.apk'), true);
  assert.equal(isAllowlistedApkUrl('http://files.an1.net/epic-plane-evolution-mod_1.17.1-an1.com.apk'), false);
  assert.equal(isAllowlistedApkUrl('http://files.an1.co/melon-sandbox-mod_40.3-an1.com.apk'), false);
  assert.equal(isAllowlistedApkUrl('http://file.an1.co/dubai-drift-2-mod_2.6.0-an1.com.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://example.com/epic-plane-evolution-mod_1.17.1-an1.com.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://files.an1.net.evil.com/x.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://files.an1.net.evil.example/x.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://files.an1.co.evil.example/x.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://drive.google.com/uc?export=download&id=0B_rZVMELYs12VUVScVFiNklmckE'), false);
  assert.equal(isAllowlistedApkUrl('https://drive.google.com/x.apk'), false);
  assert.equal(isAllowlistedApkUrl('https://files.an1.net/x.zip'), false);
  assert.equal(isAllowlistedApkUrl('https://files.an1.co/x.zip'), false);
  assert.equal(isAllowlistedApkUrl('https://file.an1.co/x.zip'), false);
  assert.equal(isAllowlistedApkUrl('not a url'), false);
  assert.equal(isAllowlistedApkUrl(''), false);
  assert.equal(isAllowlistedApkUrl(undefined), false);
});

test('parseDetail fixture 7523 exact verified values', () => {
  const m = parsed();
  assert.equal(m.id, 7523);
  assert.equal(typeof m.id, 'number');
  assert.equal(m.slug, 'epic-plane-evolution-mod');
  assert.equal(m.title, 'Epic Plane Evolution (MOD, Unlimited Coins)');
  assert.ok(m.title.includes('Epic Plane Evolution (MOD, Unlimited Coins)'));
  assert.equal(m.developer, 'VOODOO');
  assert.equal(m.category, 'Action');
  assert.equal(m.categorySlug, 'action');
  assert.equal(m.version, '1.17.1');
  assert.equal(m.size, '164.7Mb');
  assert.ok(m.androidReq.includes('Android 8.0'));
  assert.equal(m.rating, 3.7);
  assert.equal(m.votes, 568);
  assert.equal(m.updatedAt, '2026-12-11');
  assert.equal(m.installs, '10 000 000+');
  assert.equal(m.icon, 'https://an1.com/uploads/posts/2026-07/1784216467_epic-plane-evolution.png');
  assert.equal(m.detailUrl, DETAIL_URL);
  assert.equal(m.screenshots.length, 2);
  assert.equal(m.screenshots[0].full, 'https://an1.com/uploads/screenshots/7523/epic-plane-evolution-219131.webp');
  assert.equal(m.screenshots[0].thumb, 'https://an1.com/uploads/screenshots/7523/thumbs/epic-plane-evolution-219131.webp');
  assert.ok(m.description.includes('Epic Plane Evolution'));
  assert.ok(m.description.length <= 20000);
  assert.ok(!/\n/.test(m.description));
  assert.ok(!/ {2,}/.test(m.description));
});

test('parseFilePage returns allowlisted apkUrl and ignores an1store decoy', () => {
  const url = parseFilePage(fileHtml);
  assert.equal(url, APK_URL);
  assert.ok(url.includes('1.17.1'));
  assert.equal(isAllowlistedApkUrl(url), true);
});

test('parseDetail decodes HTML entities in title', () => {
  const html = detailHtml.replace(
    'itemprop="headline">Download Epic Plane Evolution (MOD, Unlimited Coins) 1.17.1 free on android<',
    'itemprop="headline">Download Shoot &amp; Hide (MOD, Unlimited Money) 1.13.2 free on android<',
  );
  const m = parseDetail(html, { id: ENTRY.id, slug: ENTRY.slug, detailUrl: DETAIL_URL });
  assert.equal(m.title, 'Shoot & Hide (MOD, Unlimited Money)');
});

test('parseFilePage with only an1store decoy and non-allowlisted host throws CaptureError', () => {
  const html = '<html><body><a href="https://files.an1.net/an1store.apk">AN1 Store</a><a id="pre_download" href="https://drive.google.com/uc?export=download&id=ABC123">Download</a></body></html>';
  assert.throws(() => parseFilePage(html), CaptureError);
});

test('parseFilePage selects pre_download on files.an1.co', () => {
  const html = '<html><body><a href="https://files.an1.net/an1store.apk">AN1 Store</a><a id="pre_download" href="https://files.an1.co/melon-sandbox-mod_40.3-an1.com.apk">Download</a></body></html>';
  assert.equal(parseFilePage(html), 'https://files.an1.co/melon-sandbox-mod_40.3-an1.com.apk');
});

test('parseFilePage without allowlist link throws CaptureError', () => {
  const html = '<html><body><a href="https://example.com/x_1.0.apk">Download</a><a href="http://files.an1.net/x_1.0.apk">Mirror</a></body></html>';
  assert.throws(() => parseFilePage(html), CaptureError);
  assert.throws(() => parseFilePage('<html><body>No links</body></html>'), CaptureError);
});

test('validateSnapshot accepts a valid snapshot', () => {
  const r = validateSnapshot(validSnapshot(), WL2);
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
});

test('validateSnapshot rejects missing whitelist entry', () => {
  const r = validateSnapshot(validSnapshot([finalEntry()]), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /5614/.test(e)));
});

test('validateSnapshot rejects non-allowlisted apkUrl', () => {
  const mods = [finalEntry({ apkUrl: 'https://example.com/x.apk' }), secondEntry()];
  const r = validateSnapshot(validSnapshot(mods), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /apkUrl/.test(e)));
});

test('validateSnapshot rejects empty version', () => {
  const mods = [finalEntry({ version: '' }), secondEntry()];
  const r = validateSnapshot(validSnapshot(mods), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /version/.test(e)));
});

test('validateSnapshot rejects empty categorySlug', () => {
  const mods = [finalEntry({ categorySlug: '' }), secondEntry()];
  const r = validateSnapshot(validSnapshot(mods), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /categorySlug/.test(e)));
});

test('validateSnapshot rejects game slug equal to a categorySlug', () => {
  const wl = [
    { id: 7523, slug: 'epic-plane-evolution-mod' },
    { id: 9999, slug: 'action' },
  ];
  const collision = secondEntry({ id: 9999, slug: 'action' });
  const r = validateSnapshot(validSnapshot([finalEntry(), collision]), wl);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /categorySlug/.test(e) && /action/.test(e)));
});

test('validateSnapshot rejects duplicate id and slug', () => {
  const mods = [finalEntry(), finalEntry(), secondEntry()];
  const r = validateSnapshot(validSnapshot(mods), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /duplicate id/i.test(e)));
  assert.ok(r.errors.some((e) => /duplicate slug/i.test(e)));
});

test('validateSnapshot rejects entry outside whitelist', () => {
  const extra = secondEntry({ id: 1111, slug: 'unknown-mod' });
  const r = validateSnapshot(validSnapshot([finalEntry(), secondEntry(), extra]), WL2);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /1111/.test(e) || /unknown-mod/.test(e)));
});

test('mergeSnapshot preserves previous entry for id missing from fresh', () => {
  const prev = validSnapshot([finalEntry({ title: 'Old Epic' }), secondEntry({ title: 'Old Zombie' })]);
  const fresh = [finalEntry({ title: 'New Epic' })];
  const merged = mergeSnapshot(prev, fresh, WL2);
  assert.equal(merged.source, 'https://an1.com');
  assert.ok(typeof merged.generatedAt === 'string' && merged.generatedAt.length > 0);
  assert.equal(merged.mods.length, 2);
  assert.equal(merged.mods.find((m) => m.id === 7523).title, 'New Epic');
  assert.equal(merged.mods.find((m) => m.id === 5614).title, 'Old Zombie');
});

test('mergeSnapshot with null previous returns fresh sorted updatedAt desc then title asc', () => {
  const a = finalEntry({ updatedAt: '2026-12-11', title: 'Beta' });
  const b = secondEntry({ updatedAt: '2026-12-11', title: 'Alpha' });
  const c = secondEntry({ id: 9998, slug: 'third-mod', updatedAt: '2026-01-01', title: 'AAA', detailUrl: 'https://an1.com/9998-third-mod.html', filePageUrl: buildFilePageUrl(9998) });
  // third entry is outside WL2, so extend whitelist for this call
  const wl = [...WL2, { id: 9998, slug: 'third-mod' }];
  const merged = mergeSnapshot(null, [a, b, c], wl);
  assert.deepEqual(merged.mods.map((m) => m.title), ['Alpha', 'Beta', 'AAA']);
});

test('scrapeWhitelist retries 429 then succeeds', async () => {
  const calls = [];
  const sleeps = [];
  let detailCalls = 0;
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url === DETAIL_URL) {
      detailCalls += 1;
      if (detailCalls === 1) return response(429, 'rate limited');
      return response(200, detailHtml);
    }
    if (url === buildFilePageUrl(7523)) return response(200, fileHtml);
    return response(404, 'not found');
  };
  const sleepImpl = async (ms) => { sleeps.push(ms); };
  const result = await scrapeWhitelist([ENTRY], { fetchImpl, sleepImpl, previousSnapshot: null, now: NOW });
  assert.deepEqual(result.failures, []);
  assert.equal(result.snapshot.mods.length, 1);
  assert.equal(result.snapshot.mods[0].apkUrl, APK_URL);
  assert.equal(result.snapshot.mods[0].capturedAt, NOW.toISOString());
  assert.equal(result.snapshot.mods[0].filePageUrl, buildFilePageUrl(7523));
  assert.equal(detailCalls, 2);
  assert.equal(calls.length, 3);
  assert.ok(sleeps.includes(1000));
});

test('scrapeWhitelist does not retry 404 and preserves previous entry', async () => {
  const prevEntry = finalEntry({ title: 'Previous Epic' });
  const prev = validSnapshot([prevEntry]);
  let detailCalls = 0;
  const fetchImpl = async (url) => {
    if (url === DETAIL_URL) detailCalls += 1;
    return response(404, 'not found');
  };
  const result = await scrapeWhitelist([ENTRY], { fetchImpl, sleepImpl: async () => {}, previousSnapshot: prev, now: NOW });
  assert.equal(detailCalls, 1);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].id, 7523);
  assert.equal(result.snapshot.mods.length, 1);
  assert.equal(result.snapshot.mods[0].title, 'Previous Epic');
});

test('scrapeWhitelist drops fresh entry with empty version and preserves previous', async () => {
  const badDetail = detailHtml.replace('<span itemprop="softwareVersion">1.17.1</span>', '<span itemprop="softwareVersion"></span>');
  const prev = validSnapshot([finalEntry({ title: 'Previous Epic' })]);
  const fetchImpl = async (url) => {
    if (url === DETAIL_URL) return response(200, badDetail);
    return response(200, fileHtml);
  };
  const result = await scrapeWhitelist([ENTRY], { fetchImpl, sleepImpl: async () => {}, previousSnapshot: prev, now: NOW });
  assert.equal(result.failures.length, 1);
  assert.equal(result.snapshot.mods[0].title, 'Previous Epic');
});
