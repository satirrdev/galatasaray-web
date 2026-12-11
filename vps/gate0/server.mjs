import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || path.join(os.homedir(), 'gate0-data');
const TOKEN = process.env.GATE0_TOKEN || '';
const MAX_UPLOAD = 300 * 1024 * 1024;
const TEST_SIZE = 64 * 1024 * 1024;
const bootId = crypto.randomBytes(8).toString('hex');
const startedAt = Date.now();

fs.mkdirSync(DATA_DIR, { recursive: true });

function testFilePath() {
  return path.join(DATA_DIR, 'test.bin');
}

function ensureTestFile() {
  const file = testFilePath();
  if (fs.existsSync(file) && fs.statSync(file).size === TEST_SIZE) return;
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  const chunk = Buffer.alloc(1024 * 1024);
  for (let i = 0; i < chunk.length; i += 1) chunk[i] = i & 0xff;
  try {
    for (let written = 0; written < TEST_SIZE; written += chunk.length) {
      fs.writeSync(fd, chunk);
    }
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

ensureTestFile();

function testFileHash() {
  return crypto.createHash('sha256').update(fs.readFileSync(testFilePath())).digest('hex');
}

const TEST_HASH = testFileHash();

function sendJson(res, status, value) {
  const body = Buffer.from(`${JSON.stringify(value)}\n`, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function authorized(req) {
  if (!TOKEN) return false;
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  let start;
  let end;
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : size - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start > end || start >= size) return null;
  return { start, end: Math.min(end, size - 1) };
}

function serveFile(req, res) {
  const size = TEST_SIZE;
  const range = req.headers.range ? parseRange(req.headers.range, size) : null;
  if (req.headers.range && !range) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  const length = end - start + 1;
  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Length': length,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Test-Sha256': TEST_HASH,
  };
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(testFilePath(), { start, end });
  stream.pipe(res);
  stream.on('error', () => res.destroy());
}

function handleMarker(req, res) {
  const markerPath = path.join(DATA_DIR, 'marker.json');
  if (req.method === 'GET') {
    if (!fs.existsSync(markerPath)) {
      sendJson(res, 404, { ok: false, error: 'no marker' });
      return;
    }
    sendJson(res, 200, { ok: true, marker: JSON.parse(fs.readFileSync(markerPath, 'utf8')) });
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method not allowed' });
    return;
  }
  if (!authorized(req)) {
    sendJson(res, 401, { ok: false, error: 'unauthorized' });
    return;
  }
  readBody(req, 64 * 1024)
    .then((body) => {
      const marker = JSON.parse(body.toString('utf8'));
      if (!marker || typeof marker !== 'object' || typeof marker.nonce !== 'string' || !marker.nonce) {
        sendJson(res, 400, { ok: false, error: 'nonce required' });
        return;
      }
      const record = { ...marker, bootId, writtenAt: new Date().toISOString() };
      const tmp = `${markerPath}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, markerPath);
      sendJson(res, 200, { ok: true, record, sha256: crypto.createHash('sha256').update(fs.readFileSync(markerPath)).digest('hex') });
    })
    .catch((err) => sendJson(res, err.status || 400, { ok: false, error: err.message }));
}

function handleUpload(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'method not allowed' });
    return;
  }
  if (!authorized(req)) {
    sendJson(res, 401, { ok: false, error: 'unauthorized' });
    return;
  }
  const target = path.join(DATA_DIR, `upload-${Date.now()}.bin`);
  const hash = crypto.createHash('sha256');
  let received = 0;
  let aborted = false;
  const out = fs.createWriteStream(target);
  req.on('data', (chunk) => {
    received += chunk.length;
    if (received > MAX_UPLOAD && !aborted) {
      aborted = true;
      out.destroy();
      fs.rm(target, { force: true }, () => {});
      sendJson(res, 413, { ok: false, error: `upload exceeds ${MAX_UPLOAD} bytes` });
      req.destroy();
      return;
    }
    if (!aborted) hash.update(chunk);
  });
  req.pipe(out);
  out.on('finish', () => {
    if (aborted) return;
    const digest = hash.digest('hex');
    sendJson(res, 200, { ok: true, bytes: received, sha256: digest, path: target });
  });
  out.on('error', (err) => {
    if (!aborted) sendJson(res, 500, { ok: false, error: err.message });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      bootId,
      startedAt: new Date(startedAt).toISOString(),
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      pid: process.pid,
      node: process.version,
      rssBytes: process.memoryUsage().rss,
      diskFreeBytes: (() => {
        try {
          const stat = fs.statfsSync(DATA_DIR);
          return stat.bsize * stat.bavail;
        } catch {
          return null;
        }
      })(),
    });
    return;
  }
  if (url.pathname === '/marker') {
    handleMarker(req, res);
    return;
  }
  if (url.pathname === '/file') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'method not allowed' });
      return;
    }
    serveFile(req, res);
    return;
  }
  if (url.pathname === '/upload') {
    handleUpload(req, res);
    return;
  }
  sendJson(res, 404, { ok: false, error: 'not found' });
});

server.listen(PORT, () => {
  console.log(`gate0 listening on ${PORT} data=${DATA_DIR} boot=${bootId} fileSha256=${TEST_HASH}`);
});
