import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHotlinks } from '../scripts/check-hotlinks.mjs';

const IMAGE_OK = { status: 200, contentType: 'image/png' };

function makeFetch(responder) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const r = responder(url);
    return {
      status: r.status,
      headers: {
        get(name) {
          return String(name).toLowerCase() === 'content-type' ? (r.contentType ?? null) : null;
        },
      },
    };
  };
  return { fetchImpl, calls };
}

function headerValue(init, name) {
  const headers = init?.headers ?? {};
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name.toLowerCase()) return headers[key];
  }
  return undefined;
}

function mod(id, overrides = {}) {
  return {
    id,
    icon: `https://cdn.example/${id}/icon.png`,
    screenshots: [
      { thumb: `https://cdn.example/${id}/s1-thumb.jpg`, full: `https://cdn.example/${id}/s1-full.jpg` },
      { thumb: `https://cdn.example/${id}/s2-thumb.jpg`, full: `https://cdn.example/${id}/s2-full.jpg` },
    ],
    ...overrides,
  };
}

test('all image URLs pass, range request without referer', async () => {
  const { fetchImpl, calls } = makeFetch(() => IMAGE_OK);
  const result = await checkHotlinks({ mods: [mod(7523), mod(5614)] }, { fetchImpl });

  assert.deepEqual(result, { ok: true, failures: [] });
  assert.equal(calls.length, 10);
  assert.equal(new Set(calls.map((c) => c.url)).size, calls.length);
  for (const call of calls) {
    assert.equal(call.init.method, 'GET');
    assert.equal(headerValue(call.init, 'range'), 'bytes=0-1023');
    assert.match(headerValue(call.init, 'user-agent') ?? '', /Mozilla\/5\.0/);
    assert.equal(headerValue(call.init, 'referer'), undefined);
  }
});

test('one 403 is reported as failure with id, url, status', async () => {
  const badUrl = 'https://cdn.example/5614/icon.png';
  const { fetchImpl } = makeFetch((url) =>
    url === badUrl ? { status: 403, contentType: 'text/html; charset=utf-8' } : IMAGE_OK
  );
  const result = await checkHotlinks([mod(7523), mod(5614)], { fetchImpl });

  assert.equal(result.ok, false);
  assert.deepEqual(result.failures, [{ id: 5614, url: badUrl, status: 403 }]);
});

test('200 with non-image content type fails, image with parameters passes', async () => {
  const badUrl = 'https://cdn.example/7523/s1-full.jpg';
  const { fetchImpl } = makeFetch((url) => {
    if (url === badUrl) return { status: 200, contentType: 'text/html; charset=utf-8' };
    if (url.endsWith('/s1-thumb.jpg')) return { status: 200, contentType: 'image/jpeg; charset=binary' };
    return IMAGE_OK;
  });
  const result = await checkHotlinks([mod(7523)], { fetchImpl });

  assert.equal(result.ok, false);
  assert.deepEqual(result.failures, [{ id: 7523, url: badUrl, status: 200 }]);
});

test('array input and snapshot input normalize to the same result', async () => {
  const badUrl = 'https://cdn.example/2/icon.png';
  const responder = (url) => (url === badUrl ? { status: 403, contentType: 'text/html' } : IMAGE_OK);
  const entries = [mod(1), mod(2)];

  const fromArray = makeFetch(responder);
  const resultArray = await checkHotlinks(entries, { fetchImpl: fromArray.fetchImpl });

  const fromSnapshot = makeFetch(responder);
  const resultSnapshot = await checkHotlinks(
    { generatedAt: '2026-12-11T00:00:00.000Z', source: 'https://an1.com', mods: entries },
    { fetchImpl: fromSnapshot.fetchImpl }
  );

  assert.equal(resultArray.ok, false);
  assert.deepEqual(resultSnapshot, resultArray);
});

test('duplicate urls are fetched once globally, failure keeps first id', async () => {
  const shared = 'https://cdn.example/shared/icon.png';
  const entries = [
    mod(10, { icon: shared, screenshots: [{ thumb: shared, full: shared }] }),
    mod(11, { icon: shared, screenshots: [{ thumb: 'https://cdn.example/b-thumb.jpg', full: shared }] }),
  ];

  const okRun = makeFetch(() => IMAGE_OK);
  const okResult = await checkHotlinks(entries, { fetchImpl: okRun.fetchImpl });
  assert.equal(okResult.ok, true);
  assert.deepEqual(
    okRun.calls.map((c) => c.url),
    [shared, 'https://cdn.example/b-thumb.jpg']
  );

  const badRun = makeFetch((url) => (url === shared ? { status: 403, contentType: 'text/html' } : IMAGE_OK));
  const badResult = await checkHotlinks(entries, { fetchImpl: badRun.fetchImpl });
  assert.deepEqual(badResult.failures, [{ id: 10, url: shared, status: 403 }]);
});

test('missing icon and screenshot fields are skipped without crashing', async () => {
  const { fetchImpl, calls } = makeFetch(() => IMAGE_OK);
  const entries = [
    { id: 99 },
    { id: 100, icon: '', screenshots: [] },
    {
      id: 101,
      icon: 'https://cdn.example/101/icon.png',
      screenshots: [{ full: 'https://cdn.example/101/full.jpg' }],
    },
  ];
  const result = await checkHotlinks(entries, { fetchImpl });

  assert.deepEqual(result, { ok: true, failures: [] });
  assert.equal(calls.length, 2);
});

test('a thrown fetch is recorded as status 0 and checking continues', async () => {
  const badUrl = 'https://cdn.example/7523/s1-full.jpg';
  const { fetchImpl, calls } = makeFetch((url) => {
    if (url === badUrl) throw new Error('socket reset');
    return IMAGE_OK;
  });
  const result = await checkHotlinks([mod(7523)], { fetchImpl });

  assert.equal(result.ok, false);
  assert.deepEqual(result.failures, [{ id: 7523, url: badUrl, status: 0 }]);
  assert.equal(calls.length, 5);
});

test('206 partial content with image type passes, 206 non-image fails', async () => {
  const badUrl = 'https://cdn.example/7523/icon.png';
  const { fetchImpl } = makeFetch((url) => {
    if (url === badUrl) return { status: 206, contentType: 'text/html; charset=utf-8' };
    return { status: 206, contentType: 'image/webp' };
  });
  const result = await checkHotlinks([mod(7523)], { fetchImpl });

  assert.equal(result.ok, false);
  assert.deepEqual(result.failures, [{ id: 7523, url: badUrl, status: 206 }]);
});

test('206 partial content image responses all pass', async () => {
  const { fetchImpl } = makeFetch(() => ({ status: 206, contentType: 'image/png' }));
  const result = await checkHotlinks([mod(7523)], { fetchImpl });

  assert.deepEqual(result, { ok: true, failures: [] });
});
