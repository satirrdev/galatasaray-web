import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';

const BASE_URL = process.env.BASE_URL || '';
const TOKEN = process.env.GATE0_TOKEN || '';
const TIMEOUT_MS = 120000;

if (!BASE_URL) {
  console.error('BASE_URL is required, for example https://gate0.example.com');
  process.exit(1);
}

function request(method, pathName, { headers = {}, body = null, stream = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathName, BASE_URL);
    const lib = url.protocol === 'https:' ? https : http;
    const started = process.hrtime.bigint();
    const req = lib.request(url, { method, headers, timeout: TIMEOUT_MS }, (res) => {
      const ttfbMs = Number(process.hrtime.bigint() - started) / 1e6;
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
          ttfbMs,
          totalMs: Number(process.hrtime.bigint() - started) / 1e6,
        });
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timeout after ${TIMEOUT_MS}ms`)));
    req.on('error', reject);
    if (stream) stream(req);
    else {
      if (body) req.write(body);
      req.end();
    }
  });
}

function print(value) {
  console.log(JSON.stringify(value, null, 2));
}

async function health(count) {
  const runs = [];
  for (let i = 0; i < count; i += 1) {
    const res = await request('GET', '/health');
    const data = res.status === 200 ? JSON.parse(res.body.toString('utf8')) : null;
    runs.push({ status: res.status, ttfbMs: Math.round(res.ttfbMs), bootId: data?.bootId, uptimeSec: data?.uptimeSec });
  }
  print({ runs });
}

async function head() {
  const res = await request('HEAD', '/file');
  print({
    status: res.status,
    contentLength: res.headers['content-length'],
    acceptRanges: res.headers['accept-ranges'],
    ttfbMs: Math.round(res.ttfbMs),
  });
}

async function range() {
  const res = await request('GET', '/file', { headers: { Range: 'bytes=0-1023' } });
  print({
    status: res.status,
    contentRange: res.headers['content-range'],
    bytes: res.body.length,
    ttfbMs: Math.round(res.ttfbMs),
    totalMs: Math.round(res.totalMs),
  });
}

async function upload(sizeBytes) {
  const chunk = Buffer.alloc(1024 * 1024);
  for (let i = 0; i < chunk.length; i += 1) chunk[i] = i & 0xff;
  const sha = crypto.createHash('sha256');
  let sent = 0;
  const res = await request('POST', '/upload', {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': sizeBytes,
      'Authorization': `Bearer ${TOKEN}`,
    },
    stream: (req) => {
      function writeMore() {
        while (sent < sizeBytes) {
          const take = Math.min(chunk.length, sizeBytes - sent);
          sha.update(chunk.subarray(0, take));
          sent += take;
          if (!req.write(chunk.subarray(0, take))) {
            req.once('drain', writeMore);
            return;
          }
        }
        req.end();
      }
      writeMore();
    },
  });
  const server = res.status === 200 ? JSON.parse(res.body.toString('utf8')) : null;
  const clientSha256 = sha.digest('hex');
  print({
    status: res.status,
    bytes: server?.bytes,
    clientSha256,
    serverSha256: server?.sha256,
    match: server?.sha256 === clientSha256,
    seconds: Number((res.totalMs / 1000).toFixed(2)),
    mbPerSec: Number(((sizeBytes / 1024 / 1024) / (res.totalMs / 1000)).toFixed(2)),
  });
}

async function markerWrite(nonce) {
  const payload = Buffer.from(JSON.stringify({ nonce, note: 'gate0 persistence marker' }));
  const res = await request('POST', '/marker', {
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': payload.length,
      'Authorization': `Bearer ${TOKEN}`,
    },
    body: payload,
  });
  print({ status: res.status, response: res.status === 200 ? JSON.parse(res.body.toString('utf8')) : res.body.toString('utf8') });
}

async function markerRead(expectedNonce) {
  const res = await request('GET', '/marker');
  const data = res.status === 200 ? JSON.parse(res.body.toString('utf8')) : null;
  print({
    status: res.status,
    marker: data?.marker,
    matches: data?.marker?.nonce === expectedNonce,
  });
}

const [command, arg] = process.argv.slice(2);

try {
  if (command === 'health') await health(Number(arg) || 5);
  else if (command === 'head') await head();
  else if (command === 'range') await range();
  else if (command === 'upload') await upload(Number(arg) || 100 * 1024 * 1024);
  else if (command === 'marker-write') await markerWrite(arg || crypto.randomBytes(8).toString('hex'));
  else if (command === 'marker-read') await markerRead(arg || '');
  else {
    console.error('usage: node client.mjs health [count] | head | range | upload [bytes] | marker-write [nonce] | marker-read [nonce]');
    process.exit(1);
  }
} catch (err) {
  console.error(`FAILED ${err.message}`);
  process.exit(1);
}
