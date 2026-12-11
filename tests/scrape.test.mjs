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
  parseListing,
  listingPageUrl,
  discoverCatalog,
  scrapeAll,
  validateEntries,
} from '../scripts/scrape.mjs';

const detailHtml = fs.readFileSync(new URL('./fixtures/detail-7523.html', import.meta.url), 'utf8');
const fileHtml = fs.readFileSync(new URL('./fixtures/filepage-7523.html', import.meta.url), 'utf8');
const listingHtml = fs.readFileSync(new URL('./fixtures/listing-action.html', import.meta.url), 'utf8');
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

test('parseListing extracts unique detail links and ignores category and news links', () => {
  const entries = parseListing(listingHtml);
  assert.deepEqual(entries, [
    { id: 7523, slug: 'epic-plane-evolution-mod', detailUrl: 'https://an1.com/7523-epic-plane-evolution-mod.html' },
    { id: 5614, slug: 'zombie-gunship-survival-mod', detailUrl: 'https://an1.com/5614-zombie-gunship-survival-mod.html' },
  ]);
});

test('listingPageUrl uses live DLE pagination pattern', () => {
  assert.equal(listingPageUrl('action', 1), 'https://an1.com/games/action/');
  assert.equal(listingPageUrl('action', 2), 'https://an1.com/games/action/page/2/');
  assert.equal(listingPageUrl('role-playing', 3), 'https://an1.com/games/role-playing/page/3/');
});

test('discoverCatalog follows pagination until empty page for all categories', async () => {
  const CATS = ['action', 'cards', 'arcade', 'rpg', 'shooter', 'casual', 'strategy', 'sport', 'simulations', 'race', 'desktop', 'logical', 'quests', 'adventure', 'music', 'role-playing', 'puzzle'];
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const m = url.match(/\/games\/([a-z-]+)\/(?:page\/(\d+)\/)?$/);
    const cat = m[1];
    const page = m[2] ? Number(m[2]) : 1;
    const idx = CATS.indexOf(cat);
    const link = (id, slug) => `<a href="https://an1.com/${id}-${slug}.html">x</a>`;
    if (page === 1) return response(200, `<html><body>${link(1000 + idx, `game-${cat}-one`)}</body></html>`);
    if (page === 2) return response(200, `<html><body>${link(1000 + idx, `game-${cat}-one`)}${link(2000 + idx, `game-${cat}-two`)}</body></html>`);
    return response(200, '<html><body>empty</body></html>');
  };
  const result = await discoverCatalog({ fetchImpl, sleepImpl: async () => {}, delayMs: 0 });
  assert.equal(result.discovered.length, 34);
  assert.deepEqual(result.failures, []);
  assert.equal(Object.keys(result.byCategory).length, 17);
  assert.equal(result.byCategory.action, 2);
  assert.equal(result.byCategory.puzzle, 2);
  assert.equal(calls.length, 51);
  assert.equal(calls[0], 'https://an1.com/games/action/');
  assert.ok(calls.includes('https://an1.com/games/action/page/2/'));
  assert.ok(calls.includes('https://an1.com/games/puzzle/page/2/'));
  assert.ok(!calls.some((u) => u.includes('/page/4/')));
  assert.ok(result.discovered.some((e) => e.id === 1000 && e.slug === 'game-action-one'));
  assert.ok(result.discovered.some((e) => e.id === 2016 && e.slug === 'game-puzzle-two'));
});

test('scrapeAll captures new, refreshes oldest, carries rest, drops undiscovered and records failures', async () => {
  function toyPrev(id, slug, title, capturedAt) {
    return finalEntry({
      id,
      slug,
      title,
      detailUrl: `https://an1.com/${id}-${slug}.html`,
      filePageUrl: buildFilePageUrl(id),
      apkUrl: `https://files.an1.net/${slug}_1.0-an1.com.apk`,
      capturedAt,
    });
  }
  const prevMods = [
    toyPrev(201, 'old-refresh-mod', 'Oldest Title', '2026-01-01T00:00:00.000Z'),
    toyPrev(202, 'old-carried-mod', 'Carried Title', '2026-06-01T00:00:00.000Z'),
    toyPrev(299, 'gone-mod', 'Gone Title', '2026-02-01T00:00:00.000Z'),
  ];
  const prev = { generatedAt: NOW.toISOString(), source: 'https://an1.com', mods: prevMods };
  const discovered = [
    { id: 201, slug: 'old-refresh-mod', detailUrl: 'https://an1.com/201-old-refresh-mod.html' },
    { id: 202, slug: 'old-carried-mod', detailUrl: 'https://an1.com/202-old-carried-mod.html' },
    { id: 101, slug: 'new-ok-mod', detailUrl: 'https://an1.com/101-new-ok-mod.html' },
    { id: 102, slug: 'new-bad-mod', detailUrl: 'https://an1.com/102-new-bad-mod.html' },
  ];
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url === buildFilePageUrl(102)) {
      return response(200, '<html><body><a id="pre_download" href="https://drive.google.com/uc?export=download&id=ABC123">Download</a></body></html>');
    }
    if (url.endsWith('.html') && !url.includes('file_')) return response(200, detailHtml);
    if (url.includes('file_')) return response(200, fileHtml);
    return response(404, 'not found');
  };
  const result = await scrapeAll({
    discovered,
    previousSnapshot: prev,
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 1,
    concurrency: 1,
    delayMs: 0,
  });
  const byId = new Map(result.snapshot.mods.map((m) => [m.id, m]));
  assert.equal(byId.get(101).capturedAt, NOW.toISOString());
  assert.equal(byId.has(102), false);
  assert.equal(byId.get(201).capturedAt, NOW.toISOString());
  assert.equal(byId.get(202).title, 'Carried Title');
  assert.equal(byId.get(202).capturedAt, '2026-06-01T00:00:00.000Z');
  assert.equal(byId.has(299), false);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].id, 102);
  assert.equal(result.failures[0].kind, 'deterministic');
  assert.deepEqual(result.stats, { discovered: 4, newCaptured: 1, refreshed: 1, carried: 1, attempted: 3 });
  assert.ok(!calls.includes(buildDetailUrl({ id: 202, slug: 'old-carried-mod' })));
  assert.ok(!calls.some((u) => u.includes('299-')));
});

test('scrapeAll keeps first discovered id per slug', async () => {
  const discovered = [
    { id: 301, slug: 'dup-slug-mod', detailUrl: 'https://an1.com/301-dup-slug-mod.html' },
    { id: 302, slug: 'dup-slug-mod', detailUrl: 'https://an1.com/302-dup-slug-mod.html' },
  ];
  const fetchImpl = async (url) => {
    if (url.includes('file_')) return response(200, fileHtml);
    return response(200, detailHtml);
  };
  const result = await scrapeAll({
    discovered,
    previousSnapshot: null,
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 0,
    concurrency: 1,
    delayMs: 0,
  });
  assert.equal(result.snapshot.mods.length, 1);
  assert.equal(result.snapshot.mods[0].id, 301);
  assert.equal(result.stats.discovered, 2);
  assert.equal(result.stats.newCaptured, 1);
  assert.equal(validateEntries(result.snapshot).ok, true);
});

test('scrapeAll prefers previous entry when discovered ids share a slug', async () => {
  const prevEntry = finalEntry({
    id: 302,
    slug: 'dup-slug-mod',
    title: 'Prev Dup Title',
    detailUrl: 'https://an1.com/302-dup-slug-mod.html',
    filePageUrl: buildFilePageUrl(302),
    apkUrl: 'https://files.an1.net/dup-slug-mod_9.9-an1.com.apk',
    capturedAt: '2026-01-01T00:00:00.000Z',
  });
  const discovered = [
    { id: 301, slug: 'dup-slug-mod', detailUrl: 'https://an1.com/301-dup-slug-mod.html' },
    { id: 302, slug: 'dup-slug-mod', detailUrl: 'https://an1.com/302-dup-slug-mod.html' },
  ];
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('file_')) return response(200, fileHtml);
    return response(200, detailHtml);
  };
  const result = await scrapeAll({
    discovered,
    previousSnapshot: { generatedAt: NOW.toISOString(), source: 'https://an1.com', mods: [prevEntry] },
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 0,
    concurrency: 1,
    delayMs: 0,
  });
  assert.equal(result.snapshot.mods.length, 1);
  assert.equal(result.snapshot.mods[0].id, 302);
  assert.equal(result.snapshot.mods[0].title, 'Prev Dup Title');
  assert.equal(result.stats.discovered, 2);
  assert.equal(result.stats.newCaptured, 0);
  assert.equal(result.stats.carried, 1);
  assert.ok(!calls.includes(buildDetailUrl({ id: 301, slug: 'dup-slug-mod' })));
});

test('scrapeAll tries next id when first id per slug fails capture', async () => {
  const discovered = [
    { id: 401, slug: 'dup-next-mod', detailUrl: 'https://an1.com/401-dup-next-mod.html' },
    { id: 402, slug: 'dup-next-mod', detailUrl: 'https://an1.com/402-dup-next-mod.html' },
  ];
  const fetchImpl = async (url) => {
    if (url === buildFilePageUrl(401)) {
      return response(200, '<html><body><a id="pre_download" href="https://drive.google.com/uc?export=download&id=ABC123">Download</a></body></html>');
    }
    if (url.includes('file_')) return response(200, fileHtml);
    return response(200, detailHtml);
  };
  const result = await scrapeAll({
    discovered,
    previousSnapshot: null,
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 0,
    concurrency: 1,
    delayMs: 0,
  });
  assert.equal(result.snapshot.mods.length, 1);
  assert.equal(result.snapshot.mods[0].id, 402);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].id, 401);
  assert.equal(result.stats.discovered, 2);
  assert.equal(result.stats.newCaptured, 1);
});

test('scrapeAll skips entries under active quarantine and refreshes the next oldest', async () => {
  const quarantined = finalEntry({
    id: 601,
    slug: 'quarantined-mod',
    title: 'Quarantined Title',
    detailUrl: 'https://an1.com/601-quarantined-mod.html',
    filePageUrl: buildFilePageUrl(601),
    apkUrl: 'https://files.an1.net/quarantined-mod_1.0-an1.com.apk',
    capturedAt: '2026-01-01T00:00:00.000Z',
  });
  const next = finalEntry({
    id: 602,
    slug: 'next-mod',
    title: 'Next Title',
    detailUrl: 'https://an1.com/602-next-mod.html',
    filePageUrl: buildFilePageUrl(602),
    apkUrl: 'https://files.an1.net/next-mod_1.0-an1.com.apk',
    capturedAt: '2026-02-01T00:00:00.000Z',
  });
  const captureState = {
    version: 1,
    updatedAt: NOW.toISOString(),
    discovery: null,
    failures: {
      601: {
        slug: 'quarantined-mod',
        kind: 'deterministic',
        attempts: 1,
        firstFailedAt: '2026-12-01T00:00:00.000Z',
        lastFailedAt: '2026-12-01T00:00:00.000Z',
        quarantinedUntil: '2027-01-10T00:00:00.000Z',
        error: 'apkUrl not allowlisted',
      },
    },
  };
  const discovered = [601, 602].map((id) => ({
    id,
    slug: id === 601 ? 'quarantined-mod' : 'next-mod',
    detailUrl: `https://an1.com/${id}-${id === 601 ? 'quarantined-mod' : 'next-mod'}.html`,
  }));
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.includes('file_')) return response(200, fileHtml);
    return response(200, detailHtml);
  };
  const result = await scrapeAll({
    discovered,
    previousSnapshot: { generatedAt: NOW.toISOString(), source: 'https://an1.com', mods: [quarantined, next] },
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 1,
    concurrency: 1,
    delayMs: 0,
    captureState,
  });
  const byId = new Map(result.snapshot.mods.map((m) => [m.id, m]));
  assert.equal(result.stats.refreshed, 1);
  assert.equal(byId.get(602).capturedAt, NOW.toISOString());
  assert.equal(byId.get(601).capturedAt, '2026-01-01T00:00:00.000Z');
  assert.ok(!calls.some((u) => u.includes('601-')));
  assert.equal(result.capturedIds.includes(601), false);
  assert.equal(result.capturedIds.includes(602), true);
});

test('scrapeAll refreshes an entry once its quarantine window has passed', async () => {
  const stale = finalEntry({
    id: 701,
    slug: 'stale-mod',
    detailUrl: 'https://an1.com/701-stale-mod.html',
    filePageUrl: buildFilePageUrl(701),
    apkUrl: 'https://files.an1.net/stale-mod_1.0-an1.com.apk',
    capturedAt: '2026-01-01T00:00:00.000Z',
  });
  const captureState = {
    version: 1,
    updatedAt: NOW.toISOString(),
    discovery: null,
    failures: {
      701: {
        slug: 'stale-mod',
        kind: 'deterministic',
        attempts: 1,
        firstFailedAt: '2026-11-01T00:00:00.000Z',
        lastFailedAt: '2026-11-01T00:00:00.000Z',
        quarantinedUntil: '2026-12-01T00:00:00.000Z',
        error: 'apkUrl not allowlisted',
      },
    },
  };
  const fetchImpl = async (url) => {
    if (url.includes('file_')) return response(200, fileHtml);
    return response(200, detailHtml);
  };
  const result = await scrapeAll({
    discovered: [{ id: 701, slug: 'stale-mod', detailUrl: 'https://an1.com/701-stale-mod.html' }],
    previousSnapshot: { generatedAt: NOW.toISOString(), source: 'https://an1.com', mods: [stale] },
    fetchImpl,
    sleepImpl: async () => {},
    now: NOW,
    refreshLimit: 1,
    concurrency: 1,
    delayMs: 0,
    captureState,
  });
  assert.equal(result.stats.refreshed, 1);
  assert.equal(result.snapshot.mods[0].capturedAt, NOW.toISOString());
});

test('validateEntries accepts valid snapshot entries without whitelist', () => {
  const r = validateEntries(validSnapshot());
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
});

test('validateEntries rejects drive.google.com apkUrl', () => {
  const mods = [finalEntry({ apkUrl: 'https://drive.google.com/uc?export=download&id=ABC123' }), secondEntry()];
  const r = validateEntries(validSnapshot(mods));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /apkUrl/.test(e) && /7523/.test(e)));
});
