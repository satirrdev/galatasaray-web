import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const SITE = join(ROOT, "_site");

function readSite(rel) {
  return readFileSync(join(SITE, rel), "utf8");
}

function countH1(html) {
  return (html.match(/<h1[\s>]/g) || []).length;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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

// Visible authored text check for the AN1 branding removal. href/src values
// legitimately carry the capture host in URLs, script blocks carry the search
// index icons, meta tags carry a slice of the captured description on detail
// pages, and the captured description paragraph itself can mention the source
// by chance. Those are stripped here; the old authored phrases are checked
// separately on the raw HTML, and the template source scan below catches any
// authored AN1 a meta tag might otherwise hide.
function stripUrlsCapturedTextAndRating(html) {
  let out = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  out = out.replace(/<p class="description"[^>]*>[\s\S]*?<\/p>/g, '<p class="description"></p>');
  out = out.replace(/<p[^>]*>\s*Rating from AN1:[\s\S]*?<\/p>/g, "<p></p>");
  out = out.replace(/<meta\b[^>]*>/gi, "");
  out = out.replace(/\s(?:href|src)="[^"]*"/g, "");
  return out;
}

const AUTHORED_AN1_PHRASES = [
  "AN1.COM",
  "Files are hosted by AN1",
  "File page on AN1",
  "Game page on AN1",
  "Images load directly from AN1",
  "Images from AN1",
  "images loaded from AN1",
  "captured from AN1",
  "sourced from AN1",
  "from AN1.COM data",
  "files hosted by AN1",
  "hosted by AN1",
];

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

test("quiet publish: robots disallows crawlers and every page carries noindex", () => {
  const robots = readSite("robots.txt");
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Disallow: \//);
  assert.equal(/Allow:/.test(robots), false, "robots.txt should not allow crawling");
  const files = allHtmlFiles();
  assert.ok(files.length > 0, "expected built html files");
  for (const file of files) {
    const html = readFileSync(file, "utf8");
    assert.ok(
      html.includes('<meta name="robots" content="noindex, nofollow">'),
      `${relative(SITE, file)} should carry the noindex meta tag`,
    );
  }
});

test("DMCA contact uses the email slot and exposes no repository link", () => {
  const site = JSON.parse(readFileSync(join(ROOT, "src/_data/site.json"), "utf8"));
  assert.equal(typeof site.dmcaEmail, "string");
  assert.equal("githubUrl" in site, false, "site.json should not carry a repository URL");
  const template = readFileSync(join(ROOT, "src/dmca.webc"), "utf8");
  assert.ok(template.includes("dmcaEmail"), "DMCA template should read the dmcaEmail slot");
  assert.equal(/github/i.test(template), false, "DMCA template should not route takedowns through GitHub");
  const html = readSite("dmca/index.html");
  assert.equal(/github\.com/i.test(html), false, "DMCA page should not link a repository");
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
  const apkAnchor = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).find((tag) => tag.includes(`href="${mod.apkUrl}"`) || tag.includes(`href="${escapeAttr(mod.apkUrl)}"`));
  assert.ok(apkAnchor, "primary APK anchor should use the snapshot apkUrl");
  assert.ok(apkAnchor.includes('referrerpolicy="no-referrer"'), "primary APK anchor should carry referrerpolicy no-referrer");
  assert.ok(apkAnchor.includes('rel="noopener noreferrer"'), "primary APK anchor should carry rel noopener noreferrer");
  const fallback = hrefs.find((h) => h.includes(`file_${mod.id}-dw.html`));
  assert.ok(fallback, "detail page should link the file page fallback");
  assert.ok(html.includes("AN1"), "detail page should attribute data to AN1");
});

test("built pages other than DMCA carry AN1 only in the rating line", () => {
  const files = allHtmlFiles();
  assert.ok(files.length > 0, "expected built html files");
  let checked = 0;
  for (const file of files) {
    const rel = relative(SITE, file).split(sep).join("/");
    if (rel === "dmca/index.html") continue;
    const html = readFileSync(file, "utf8");
    for (const phrase of AUTHORED_AN1_PHRASES) {
      assert.equal(html.includes(phrase), false, `${rel} still carries authored AN1 phrase: ${phrase}`);
    }
    const stripped = stripUrlsCapturedTextAndRating(html);
    assert.equal(stripped.includes("AN1"), false, `${rel} carries AN1 outside the rating line`);
    checked += 1;
  }
  assert.ok(checked > 0, "expected at least one built page other than DMCA");
});

test("authored src templates keep AN1 only in DMCA and the detail rating line", () => {
  const srcRoot = join(ROOT, "src");
  const authored = [];
  (function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "_data") walk(full);
      } else if (/\.(webc|js|css)$/.test(entry.name)) {
        authored.push(full);
      }
    }
  })(srcRoot);
  assert.ok(authored.length > 0, "expected authored src files");
  for (const file of authored) {
    const rel = relative(ROOT, file).split(sep).join("/");
    if (rel === "src/dmca.webc") continue;
    let text = readFileSync(file, "utf8");
    text = text.replace(/Rating from AN1[\s\S]*?<\/p>/g, "</p>");
    assert.equal(text.includes("AN1"), false, `${rel} should not mention AN1 outside DMCA and the rating line`);
  }
});

test("DMCA page retains the explicit AN1.COM source statement", () => {
  const html = readSite("dmca/index.html");
  assert.ok(html.includes("AN1.COM"), "DMCA page should state data and download links come from AN1.COM");
});

test("detail 7523 keeps icon, screenshots, and description when present", (t) => {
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
  if (mod.icon) {
    assert.ok(html.includes(`src="${mod.icon}"`), "detail page should render the snapshot icon by hotlink");
    assert.match(html, /class="detail-icon"[^>]*width="96"[^>]*height="96"|width="96"[^>]*height="96"[^>]*class="detail-icon"/);
  }
  const shots = mod.screenshots || [];
  if (shots.length) {
    assert.ok(html.includes(`src="${shots[0].full}"`), "detail page should render at least one screenshot");
    assert.ok(html.includes('width="640"'), "screenshot should keep width 640");
    assert.ok(html.includes('height="360"'), "screenshot should keep height 360");
    assert.ok(html.includes('class="screenshot"'), "screenshot grid markup should be present");
  }
  if (mod.description) {
    assert.ok(html.includes('class="description"'), "description section should be present");
    const snippet = String(mod.description).slice(0, 50);
    assert.ok(html.includes(snippet), "description text from the snapshot should be rendered");
  }
  const home = readSite("index.html");
  assert.ok(home.includes('class="game-card__icon"'), "homepage cards should render icons");
  assert.match(home, /<img[^>]*class="game-card__icon"/);
});

test("homepage template declares empty states for latest games and categories", () => {
  // Source inspection only: a non-empty snapshot renders neither string in
  // _site, and changing the snapshot to force the branch is out of scope.
  const src = readFileSync(join(ROOT, "src/index.webc"), "utf8");
  assert.ok(src.includes("No games are present in the current snapshot yet."), "index template should declare the latest games empty state");
  assert.ok(src.includes("No categories are present in the current snapshot yet."), "index template should declare the categories empty state");
});

test("every built detail page primary APK anchor carries referrerpolicy no-referrer", (t) => {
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
      .find((tag) => tag.includes("download-btn--primary") && (tag.includes(`href="${mod.apkUrl}"`) || tag.includes(`href="${escapeAttr(mod.apkUrl)}"`)));
    assert.ok(apkAnchor, `${file} should have a primary APK anchor with the snapshot apkUrl`);
    assert.ok(apkAnchor.includes('referrerpolicy="no-referrer"'), `${file} primary APK anchor should carry referrerpolicy no-referrer`);
    assert.ok(apkAnchor.includes('rel="noopener noreferrer"'), `${file} primary APK anchor should carry rel noopener noreferrer`);
  }
  t.diagnostic(`checked ${detailFiles.length} built detail pages for referrerpolicy`);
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
  assert.equal(headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.match(headers.get("permissions-policy") || "", /camera=\(\)/);
});
