import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const SITE = join(ROOT, "_site");

function readSite(rel) {
  return readFileSync(join(SITE, rel), "utf8");
}

function countH1(html) {
  return (html.match(/<h1[\s>]/g) || []).length;
}

function internalHrefs(html) {
  const out = [];
  for (const m of html.matchAll(/href="([^"]*)"/g)) {
    const href = m[1];
    if (href.startsWith("/") && !href.startsWith("//")) out.push(href);
  }
  return out;
}

function hrefToFile(href) {
  const clean = href.split("#")[0].split("?")[0];
  if (!clean || clean === "/") return join(SITE, "index.html");
  const rel = clean.replace(/^\//, "");
  if (clean.endsWith("/")) return join(SITE, rel, "index.html");
  if (/\.[a-z0-9]+$/i.test(rel)) return join(SITE, rel);
  return join(SITE, rel, "index.html");
}

function allHtmlFiles(dir = SITE, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) allHtmlFiles(full, acc);
    else if (entry.name.endsWith(".html")) acc.push(full);
  }
  return acc;
}

test("homepage has one h1, lang en, and a link to games catalog", () => {
  const html = readSite("index.html");
  assert.equal(countH1(html), 1);
  assert.match(html, /lang="en"/);
  assert.ok(internalHrefs(html).includes("/games/"));
});

test("published pages exist", () => {
  for (const rel of ["privacy/index.html", "dmca/index.html", "search/index.html", "404.html", "robots.txt"]) {
    assert.ok(existsSync(join(SITE, rel)), `${rel} should exist in _site`);
  }
});

test("detail page for mod 7523 when present in snapshot", (t) => {
  const modsPath = join(ROOT, "src/_data/mods.json");
  if (!existsSync(modsPath)) {
    t.skip("snapshot mods.json not present yet");
    return;
  }
  const snapshot = JSON.parse(readFileSync(modsPath, "utf8"));
  const list = Array.isArray(snapshot) ? snapshot : snapshot.mods;
  const mod = (list || []).find((m) => m.id === 7523);
  if (!mod) {
    t.skip("mod 7523 not in current snapshot");
    return;
  }
  const html = readSite(`games/${mod.slug}/index.html`);
  assert.equal(countH1(html), 1);
  assert.match(html, /lang="en"/);
  assert.ok(html.includes("Rating from AN1"));
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  const apk = hrefs.find((h) => h.startsWith("https://files.an1.net/") && h.includes(".apk"));
  assert.ok(apk, "detail page should link an allowlisted APK on files.an1.net");
  assert.ok(apk.includes(mod.version), `apk href should contain version ${mod.version}`);
  const apkAnchor = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`href="${mod.apkUrl}"`));
  assert.ok(apkAnchor, "primary APK anchor should use the snapshot apkUrl");
  assert.ok(apkAnchor.includes('referrerpolicy="no-referrer"'), "primary APK anchor should carry referrerpolicy no-referrer");
  assert.ok(apkAnchor.includes('rel="noopener noreferrer"'), "primary APK anchor should carry rel noopener noreferrer");
  const fallback = hrefs.find((h) => h.includes(`file_${mod.id}-dw.html`));
  assert.ok(fallback, "detail page should link the file page fallback");
  assert.ok(html.includes("AN1"), "detail page should attribute data to AN1");
});

test("every built detail page primary APK anchor carries referrerpolicy no-referrer", () => {
  const modsPath = join(ROOT, "src/_data/mods.json");
  const snapshot = JSON.parse(readFileSync(modsPath, "utf8"));
  const list = Array.isArray(snapshot) ? snapshot : snapshot.mods;
  const entries = (list || []).filter((m) => m.slug && m.apkUrl);
  const detailFiles = entries
    .map((m) => ({ mod: m, file: join(SITE, "games", m.slug, "index.html") }))
    .filter((x) => existsSync(x.file));
  assert.ok(detailFiles.length > 0, "expected at least one built detail page");
  for (const { mod, file } of detailFiles) {
    const html = readFileSync(file, "utf8");
    const apkAnchor = [...html.matchAll(/<a\b[^>]*>/g)]
      .map((m) => m[0])
      .find((tag) => tag.includes("download-btn--primary") && tag.includes(`href="${mod.apkUrl}"`));
    assert.ok(apkAnchor, `${file} should have a primary APK anchor with the snapshot apkUrl`);
    assert.ok(apkAnchor.includes('referrerpolicy="no-referrer"'), `${file} primary APK anchor should carry referrerpolicy no-referrer`);
    assert.ok(apkAnchor.includes('rel="noopener noreferrer"'), `${file} primary APK anchor should carry rel noopener noreferrer`);
  }
});

test("every internal href points to a file built in _site", () => {
  const files = allHtmlFiles();
  assert.ok(files.length > 0, "expected built html files");
  const broken = [];
  for (const file of files) {
    const html = readFileSync(file, "utf8");
    for (const href of internalHrefs(html)) {
      if (!existsSync(hrefToFile(href))) broken.push(`${file} -> ${href}`);
    }
  }
  assert.deepEqual(broken, []);
});

test("vercel.json declares required security headers", () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));
  assert.equal(cfg.buildCommand, "npm run build");
  assert.equal(cfg.outputDirectory, "_site");
  const headers = new Map();
  for (const block of cfg.headers || []) {
    for (const h of block.headers || []) headers.set(h.key.toLowerCase(), h.value);
  }
  assert.equal(headers.get("referrer-policy"), "no-referrer");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.match(headers.get("permissions-policy") || "", /camera=\(\)/);
});
