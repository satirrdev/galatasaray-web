# Gate 0: VPS wake, persistence, and Range evidence

Gate 0 decides whether the admin panel can live on this VPS. Do not build the panel before this passes.

The harness uses Node builtins only. No npm install, no Docker, no systemd, no cron.

## What the harness proves

- A sleeping VPS wakes on a public HTTPS request and answers.
- Files written to `DATA_DIR` survive sleep and wake.
- HEAD and single-range GET behave correctly for APK downloads.
- A 300MB streaming upload completes without exhausting memory.
- The platform proxy does not silently cap upload size or request time below the panel's needs.

## Files

- `server.mjs`: HTTP server on `PORT` (default 8080). Endpoints: `/health`, `/file`, `/marker`, `/upload`.
- `client.mjs`: external test client. Run it from the owner machine or another network, not from the VPS.

## Setup on the VPS

1. Copy this directory to the VPS, for example `~/gate0/`.
2. Pick a long random token and put it in the environment only:
   - `export GATE0_TOKEN='<32+ random chars>'`
3. Use a persistent path for data:
   - `export DATA_DIR="$HOME/gate0-data"`
4. Start the server with Node 22:
   - `PORT=8080 mise exec node@22 -- node ~/gate0/server.mjs`
5. Expose the port through the platform's public HTTPS domain or proxy. Bind is `0.0.0.0` by default through Node.
6. Confirm the public URL from an external network:
   - `BASE_URL='https://<public-domain>' node client.mjs health 1`

If the platform provides no public HTTPS route to a custom port, stop and report Gate 0 as failed. The panel cannot work without one.

## Test sequence

Run every command from the owner machine or another external network.

Warm baseline:

```bash
export BASE_URL='https://<public-domain>'
export GATE0_TOKEN='<same token>'
node client.mjs health 5
node client.mjs head
node client.mjs range
node client.mjs upload 314572800
node client.mjs marker-write wake-proof-1
```

Expected:

- `/health` returns `200` with a stable `bootId` while warm.
- `head` returns `200`, `contentLength: 67108864`, `acceptRanges: bytes`.
- `range` returns `206`, `contentRange: bytes 0-1023/67108864`, `bytes: 1024`.
- `upload` returns `200` and `match: true` for SHA-256.
- `marker-write` returns `200` with a record and checksum.

Cold wake:

1. Stop sending traffic and wait until the platform reports the service as sleeping. Record the platform evidence (status, log line, or screenshot with timestamp).
2. From the external machine, run the first request immediately:
   - `node client.mjs health 1`
3. Record `ttfbMs`, `bootId`, and `uptimeSec`.
4. Read the marker:
   - `node client.mjs marker-read wake-proof-1`
5. Repeat the sleep and wake cycle once more with `wake-proof-2`.
6. If the platform supports a manual restart or redeploy, do one and read the marker again. State whether it survives that too.

## Pass criteria

- Public HTTPS endpoint works from outside the VPS network.
- Cold wake first response arrives within 60 seconds. Target is 30 seconds or less. A 502 or 503 followed by success is recorded as a retry, not as a single clean wake.
- Two consecutive sleep and wake cycles pass.
- `/file` supports HEAD and returns a correct `206` with `Content-Range` for `bytes=0-1023`.
- A 300MB upload completes with matching SHA-256 and no process restart.
- `/health` RSS after the upload stays below 700MB.
- The marker written before sleep is readable after wake with the same nonce. A changed `bootId` is fine, a lost marker is not.
- At least 10GB disk remains after tests. Delete uploaded test files before reporting.

## Fail criteria

- No public HTTPS route.
- Cold wake takes more than 120 seconds, requires manual restart, or returns errors until a second request.
- Marker lost after sleep or after redeploy.
- Range unsupported, wrong length, or wrong `Content-Range`.
- Upload over 300MB kills the process, returns 413 from the proxy, or the proxy times out. Record the exact limit.
- Memory climbs with upload size instead of staying flat.

## Evidence to return

Fill this in and send it back verbatim:

```text
Gate 0 verdict: PASS / FAIL
Public URL:
Platform and region:
Sleep mechanism observed:
Cold wake 1: first request TTFB ___ ms, bootId ___, uptime ___ s, marker match yes/no
Cold wake 2: first request TTFB ___ ms, bootId ___, uptime ___ s, marker match yes/no
Warm TTFB runs: ___ ms
HEAD: status ___ content-length ___ accept-ranges ___
Range: status ___ content-range ___ bytes ___
Upload 300MB: status ___ seconds ___ MB/s sha match yes/no
RSS after upload: ___ MB
Disk free after cleanup: ___ GB
Redeploy/restart persistence: yes/no/not tested
Proxy upload limit observed:
Notes or failure details:
```

Stop the server and delete the test uploads after collecting evidence. Keep `marker.json` only if the owner asks for it.
