import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';
import {
  assessDiscovery,
  assessSystemicFailure,
  classifyFailure,
  isQuarantined,
  readCaptureState,
  recordCaptureOutcome,
  writeCaptureStateAtomic,
} from './capture-state.mjs';

export const USER_AGENT = 'GALATASA/1.0 (+https://an1.com)';
const SOURCE = 'https://an1.com';
const REQUEST_DELAY_MS = 500;
const TIMEOUT_MS = 15000;
const BACKOFF_MS = [1000, 2000];

export class CaptureError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CaptureError';
  }
}

export function buildDetailUrl({ id, slug }) {
  return `https://an1.com/${id}-${slug}.html`;
}

export function buildFilePageUrl(id) {
  return `https://an1.com/file_${id}-dw.html`;
}

const ALLOWED_APK_HOSTS = new Set(['files.an1.net', 'files.an1.co', 'file.an1.co']);

export function isAllowlistedApkUrl(url) {
  try {
    const u = url instanceof URL ? url : new URL(String(url));
    return (
      u.protocol === 'https:' &&
      ALLOWED_APK_HOSTS.has(u.host.toLowerCase()) &&
      u.pathname.toLowerCase().endsWith('.apk')
    );
  } catch {
    return false;
  }
}

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function collectText(node, parts) {
  if (!node) return;
  if (node.nodeType === 3) {
    parts.push(node.text ?? node.rawText ?? '');
    return;
  }
  if (node.childNodes && node.childNodes.length > 0) {
    for (const child of node.childNodes) collectText(child, parts);
  }
}

function textOf(el) {
  if (!el) return '';
  const parts = [];
  collectText(el, parts);
  return normalizeText(parts.join(' '));
}

function attrOrText(el) {
  if (!el) return '';
  const tag = String(el.rawTagName ?? '').toLowerCase();
  if (tag === 'meta') return normalizeText(el.getAttribute('content') ?? '');
  return textOf(el);
}

function attrOf(el, name) {
  if (!el) return '';
  return normalizeText(el.getAttribute?.(name) ?? '');
}

function absoluteUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  try {
    return new URL(value, `${SOURCE}/`).href;
  } catch {
    return value;
  }
}

function slugify(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function cleanTitle(raw) {
  let title = normalizeText(raw)
    .replace(/^Download\s+/i, '')
    .replace(/\s+free on android\.?$/i, '')
    .replace(/\s+APK for android\.?$/i, '')
    .replace(/\s+\d+\.\d+(?:\.\d+)*$/i, '')
    .trim();
  return title;
}

function parseDateText(raw) {
  const text = normalizeText(raw);
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const months = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };
  const m = text.match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const month = months[m[1].toLowerCase()];
    if (month) {
      return `${m[3]}-${String(month).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
    }
  }
  return '';
}

function labelValue(root, label) {
  const labels = root.querySelectorAll('b');
  for (const b of labels) {
    if (normalizeText(textOf(b)).toLowerCase() === label) {
      const li = typeof b.closest === 'function' ? b.closest('li') : null;
      return li ?? b.parentNode ?? null;
    }
  }
  return null;
}

function categoryFromHtml(html) {
  const source = String(html ?? '');
  const h1Match = source.match(/<h1[\s>]/i);
  const fragment = h1Match ? source.slice(0, h1Match.index) : source;
  let root;
  try {
    root = parse(fragment);
  } catch {
    return { category: '', categorySlug: '' };
  }
  const anchors = root.querySelectorAll('a');
  let last = null;
  let lastSlug = '';
  for (const a of anchors) {
    const href = a.getAttribute?.('href') ?? '';
    const m = href.match(/\/games\/([a-z0-9-]+)\/?(?:$|[?#])/i);
    if (m) {
      last = a;
      lastSlug = m[1].toLowerCase();
    }
  }
  if (last) {
    const category = normalizeText(textOf(last)).replace(/\s*\(\d[\d,]*\)\s*$/, '').trim();
    return { category, categorySlug: lastSlug };
  }
  return { category: '', categorySlug: '' };
}

export function parseDetail(html, { id, slug, detailUrl } = {}) {
  const root = parse(String(html ?? ''));
  const resolvedDetailUrl = detailUrl ?? buildDetailUrl({ id, slug });

  let title = cleanTitle(textOf(root.querySelector('h1')));
  if (!title) {
    const ogTitle = root.querySelector('meta[property="og:title"]');
    title = cleanTitle(attrOf(ogTitle, 'content'));
  }
  if (!title) {
    const nameMeta = root.querySelector('meta[itemprop="name"]');
    title = cleanTitle(attrOf(nameMeta, 'content'));
  }

  let { category, categorySlug } = categoryFromHtml(html);
  if (!categorySlug) {
    const sub = attrOf(root.querySelector('meta[itemprop="applicationSubCategory"]'), 'content');
    if (sub) {
      category = sub;
      categorySlug = slugify(sub);
    }
  }

  const developerEl =
    root.querySelector('.developer [itemprop="name"]') ??
    root.querySelector('[itemprop="publisher"] [itemprop="name"]') ??
    root.querySelector('.developer');
  const developer = normalizeText(attrOrText(developerEl));

  let version = normalizeText(attrOrText(root.querySelector('[itemprop="softwareVersion"]')));
  if (!version) {
    const li = labelValue(root, 'version:') ?? root.querySelectorAll('li').find((el) => /Version:/i.test(textOf(el)));
    const m = textOf(li).match(/Version:\s*(\S+)/i);
    if (m) version = m[1];
  }

  const size = normalizeText(attrOrText(root.querySelector('[itemprop="fileSize"]')));

  let androidReq = '';
  const osEl = root.querySelector('[itemprop="operatingSystem"]');
  if (osEl) {
    const li = typeof osEl.closest === 'function' ? osEl.closest('li') : null;
    androidReq = normalizeText(textOf(li ?? osEl)) || normalizeText(attrOrText(osEl));
  }
  if (!androidReq) {
    const m = String(html ?? '').match(/Android\s*[\d.]+(?:\s*\+)?/i);
    if (m) androidReq = normalizeText(m[0]);
  }

  let rating = null;
  const ratingRaw = attrOrText(root.querySelector('[itemprop="ratingValue"]'));
  const ratingNum = Number.parseFloat(String(ratingRaw).replace(',', '.'));
  if (Number.isFinite(ratingNum)) rating = ratingNum;

  let votes = null;
  const votesRaw = String(attrOrText(root.querySelector('[itemprop="ratingCount"]')) ?? '').replace(/[^\d]/g, '');
  if (votesRaw) votes = Number.parseInt(votesRaw, 10);

  if (rating === null || votes === null) {
    const rateText = textOf(root.querySelector('.rate_num'));
    const m = rateText.match(/([\d]+(?:[.,][\d]+)?)\s*\(([\d\s,]+)\)/);
    if (m) {
      if (rating === null) {
        const n = Number.parseFloat(m[1].replace(',', '.'));
        if (Number.isFinite(n)) rating = n;
      }
      if (votes === null) {
        const digits = m[2].replace(/[^\d]/g, '');
        if (digits) votes = Number.parseInt(digits, 10);
      }
    }
  }

  let updatedAt = '';
  const updatedLi = labelValue(root, 'updated');
  if (updatedLi) {
    const timeEl = updatedLi.querySelector?.('time') ?? null;
    updatedAt = parseDateText(attrOf(timeEl, 'datetime') || textOf(timeEl) || textOf(updatedLi));
  }
  if (!updatedAt) {
    const timeEl = root.querySelector('time[itemprop="datePublished"]');
    updatedAt = parseDateText(attrOf(timeEl, 'datetime') || textOf(timeEl));
  }

  let installs = '';
  const installsLi = labelValue(root, 'installs');
  if (installsLi) {
    installs = normalizeText(textOf(installsLi)).replace(/^Installs\s*/i, '').trim();
  }

  let icon = '';
  const iconImg = root.querySelector('img[itemprop="image"]');
  if (iconImg) icon = absoluteUrl(iconImg.getAttribute?.('src') ?? '');
  if (!icon) {
    const ogImage = root.querySelector('meta[property="og:image"]');
    icon = absoluteUrl(attrOf(ogImage, 'content'));
  }

  const screensContainer =
    root.querySelector('.app_screens_list') ?? root.querySelector('.app_screens') ?? root;
  const screenshots = [];
  const seenFull = new Set();
  for (const a of screensContainer.querySelectorAll('a')) {
    const href = a.getAttribute?.('href') ?? '';
    if (!href.includes('/uploads/screenshots/')) continue;
    const full = absoluteUrl(href);
    if (!full || seenFull.has(full)) continue;
    seenFull.add(full);
    const img = a.querySelector('img');
    const thumb = img ? absoluteUrl(img.getAttribute?.('src') ?? '') : '';
    screenshots.push({ thumb: thumb || full, full });
  }

  let description = '';
  const descCandidates = root.querySelectorAll('[itemprop="description"]');
  for (const candidate of descCandidates) {
    const text = textOf(candidate);
    if (text.length > description.length) description = text;
  }
  if (!description) description = textOf(root.querySelector('#spoiler'));
  if (!description) description = textOf(root.querySelector('.description'));
  description = description.slice(0, 20000);

  return {
    id: Number(id),
    slug: String(slug ?? ''),
    title,
    developer,
    category,
    categorySlug,
    version,
    size,
    androidReq,
    updatedAt,
    rating,
    votes,
    installs,
    icon,
    screenshots,
    description,
    detailUrl: resolvedDetailUrl,
  };
}

export function parseFilePage(html) {
  const root = parse(String(html ?? ''));
  const pre = root.querySelector('#pre_download');
  if (pre) {
    const href = String(pre.getAttribute?.('href') ?? '').trim();
    if (href && isAllowlistedApkUrl(href)) return href;
  }
  for (const a of root.querySelectorAll('a')) {
    const href = String(a.getAttribute?.('href') ?? '').trim();
    if (!href || !isAllowlistedApkUrl(href)) continue;
    let pathname = '';
    try {
      pathname = new URL(href).pathname.toLowerCase();
    } catch {
      continue;
    }
    if (pathname.endsWith('/an1store.apk')) continue;
    return href;
  }
  throw new CaptureError('No allowlisted APK link found on file page');
}

export const GAME_CATEGORIES = [
  'action', 'cards', 'arcade', 'rpg', 'shooter', 'casual', 'strategy', 'sport',
  'simulations', 'race', 'desktop', 'logical', 'quests', 'adventure', 'music',
  'role-playing', 'puzzle',
];

export function listingPageUrl(categorySlug, page) {
  const n = Number(page);
  if (!Number.isFinite(n) || n <= 1) return `https://an1.com/games/${categorySlug}/`;
  return `https://an1.com/games/${categorySlug}/page/${n}/`;
}

export function parseListing(html) {
  const root = parse(String(html ?? ''));
  const byId = new Map();
  for (const a of root.querySelectorAll('a')) {
    const href = String(a.getAttribute?.('href') ?? '').trim();
    if (!href) continue;
    let u;
    try {
      u = new URL(href, `${SOURCE}/`);
    } catch {
      continue;
    }
    if (u.hostname.toLowerCase() !== 'an1.com') continue;
    const m = u.pathname.match(/^\/(\d+)-([a-z0-9-]+)\.html$/i);
    if (!m) continue;
    const id = Number(m[1]);
    if (!Number.isFinite(id) || byId.has(id)) continue;
    const slug = m[2].toLowerCase();
    byId.set(id, { id, slug, detailUrl: buildDetailUrl({ id, slug }) });
  }
  return [...byId.values()];
}

export function validateSnapshot(snapshot, whitelist) {
  const errors = [];
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, errors: ['snapshot missing'] };
  }
  const mods = snapshot.mods;
  if (!Array.isArray(mods)) {
    return { ok: false, errors: ['snapshot.mods must be an array'] };
  }
  const wl = Array.isArray(whitelist) ? whitelist : [];
  const wlById = new Map();
  for (const entry of wl) wlById.set(entry.id, entry);

  const seenIds = new Map();
  const seenSlugs = new Map();
  const categorySlugs = new Set();
  for (const mod of mods) {
    if (mod && mod.categorySlug) categorySlugs.add(String(mod.categorySlug));
  }

  mods.forEach((mod, index) => {
    const label = `id ${mod?.id ?? '?'} slug ${mod?.slug ?? '?'}`;
    if (seenIds.has(mod.id)) errors.push(`duplicate id ${mod.id} (${label})`);
    else seenIds.set(mod.id, index);
    if (seenSlugs.has(mod.slug)) errors.push(`duplicate slug ${mod.slug} (${label})`);
    else seenSlugs.set(mod.slug, index);

    const wlEntry = wlById.get(mod.id);
    if (!wlEntry || wlEntry.slug !== mod.slug) {
      errors.push(`entry not in whitelist: ${label}`);
    }
    if (!isAllowlistedApkUrl(mod.apkUrl)) {
      errors.push(`${label}: apkUrl not allowlisted: ${mod.apkUrl ?? ''}`);
    }
    if (!String(mod.version ?? '').trim()) {
      errors.push(`${label}: version empty`);
    }
    if (!String(mod.categorySlug ?? '').trim()) {
      errors.push(`${label}: categorySlug empty`);
    }
  });

  for (const entry of wl) {
    const found = mods.some((mod) => mod.id === entry.id && mod.slug === entry.slug);
    if (!found) errors.push(`missing whitelist entry: id ${entry.id} slug ${entry.slug}`);
  }

  for (const mod of mods) {
    if (mod.slug && categorySlugs.has(String(mod.slug))) {
      errors.push(`slug ${mod.slug} equals categorySlug ${mod.slug} (id ${mod.id})`);
    }
  }

  return { ok: errors.length === 0, errors };
}

const REQUIRED_ENTRY_FIELDS = [
  'slug', 'title', 'developer', 'category', 'categorySlug', 'version', 'size',
  'androidReq', 'updatedAt', 'installs', 'icon', 'description', 'detailUrl',
  'filePageUrl', 'apkUrl', 'capturedAt',
];

function missingRequiredFields(mod) {
  const missing = [];
  if (!mod || mod.id === null || mod.id === undefined || !Number.isFinite(Number(mod.id))) {
    missing.push('id');
  }
  for (const field of REQUIRED_ENTRY_FIELDS) {
    if (!String(mod?.[field] ?? '').trim()) missing.push(field);
  }
  if (!Array.isArray(mod?.screenshots)) missing.push('screenshots');
  return missing;
}

export function validateEntries(snapshot) {
  const errors = [];
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, errors: ['snapshot missing'] };
  }
  const mods = snapshot.mods;
  if (!Array.isArray(mods)) {
    return { ok: false, errors: ['snapshot.mods must be an array'] };
  }
  const seenIds = new Map();
  const seenSlugs = new Map();
  mods.forEach((mod, index) => {
    const label = `id ${mod?.id ?? '?'} slug ${mod?.slug ?? '?'}`;
    if (seenIds.has(mod.id)) errors.push(`duplicate id ${mod.id} (${label})`);
    else seenIds.set(mod.id, index);
    if (seenSlugs.has(mod.slug)) errors.push(`duplicate slug ${mod.slug} (${label})`);
    else seenSlugs.set(mod.slug, index);
    for (const field of missingRequiredFields(mod)) {
      errors.push(`${label}: ${field} empty`);
    }
    if (!isAllowlistedApkUrl(mod.apkUrl)) {
      errors.push(`${label}: apkUrl not allowlisted: ${mod.apkUrl ?? ''}`);
    }
  });
  return { ok: errors.length === 0, errors };
}

function resolveNowISO(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'function') return resolveNowISO(value());
  if (value && typeof value === 'object' && 'now' in value) return resolveNowISO(value.now);
  if (typeof value === 'string' && value.length > 0) return value;
  return new Date().toISOString();
}

function sortMods(mods) {
  return [...mods].sort((a, b) => {
    const aDate = String(a.updatedAt ?? '');
    const bDate = String(b.updatedAt ?? '');
    if (aDate !== bDate) return bDate < aDate ? -1 : 1;
    const aTitle = String(a.title ?? '');
    const bTitle = String(b.title ?? '');
    if (aTitle < bTitle) return -1;
    if (aTitle > bTitle) return 1;
    return 0;
  });
}

export function mergeSnapshot(previous, freshEntries, whitelist, now) {
  const generatedAt = resolveNowISO(now);
  const wl = Array.isArray(whitelist) ? whitelist : [];
  const restrict = wl.length > 0;
  const wlById = new Map(wl.map((entry) => [entry.id, entry]));

  const prevMods = Array.isArray(previous) ? previous : Array.isArray(previous?.mods) ? previous.mods : [];
  const prevById = new Map();
  for (const mod of prevMods) {
    if (mod && mod.id !== undefined && !prevById.has(mod.id)) prevById.set(mod.id, mod);
  }

  const freshById = new Map();
  for (const mod of Array.isArray(freshEntries) ? freshEntries : []) {
    if (!mod || mod.id === undefined) continue;
    if (restrict) {
      const wlEntry = wlById.get(mod.id);
      if (!wlEntry || wlEntry.slug !== mod.slug) continue;
    }
    if (!freshById.has(mod.id)) freshById.set(mod.id, mod);
  }

  const mods = [];
  if (restrict) {
    for (const entry of wl) {
      if (freshById.has(entry.id)) {
        mods.push(freshById.get(entry.id));
      } else if (prevById.has(entry.id) && prevById.get(entry.id).slug === entry.slug) {
        mods.push(prevById.get(entry.id));
      }
    }
  } else {
    for (const [id, mod] of freshById) mods.push(mod);
    for (const [id, mod] of prevById) {
      if (!freshById.has(id)) mods.push(mod);
    }
  }

  return { generatedAt, source: SOURCE, mods: sortMods(mods) };
}

function createFetchPage({ fetchImpl, sleepImpl, paceMs }) {
  let isFirstRequest = true;
  return async function fetchPage(url) {
    if (paceMs > 0 && !isFirstRequest) await sleepImpl(paceMs);
    isFirstRequest = false;
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await sleepImpl(BACKOFF_MS[attempt - 1]);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetchImpl(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        const status = res?.status ?? (res?.ok ? 200 : 500);
        if (status >= 200 && status < 300) {
          if (typeof res.text === 'function') return String(await res.text());
          return String(res.body ?? res.text ?? '');
        }
        const httpError = new CaptureError(`HTTP ${status} for ${url}`);
        httpError.status = status;
        if (status === 429 || (status >= 500 && status < 600)) {
          lastError = httpError;
          continue;
        }
        throw httpError;
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof CaptureError && typeof err.status === 'number' && err.status !== 429 && !(err.status >= 500 && err.status < 600)) {
          throw err;
        }
        lastError = err instanceof Error ? err : new Error(String(err));
        continue;
      }
    }
    throw lastError ?? new CaptureError(`Request failed for ${url}`);
  };
}

export async function scrapeWhitelist(whitelist, options = {}) {
  const fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  const sleepImpl = options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const previousSnapshot = options.previousSnapshot ?? null;
  const nowISO = resolveNowISO(options.now);
  const wl = Array.isArray(whitelist) ? whitelist : [];

  const failures = [];
  const fresh = [];
  const fetchPage = createFetchPage({ fetchImpl, sleepImpl, paceMs: REQUEST_DELAY_MS });

  for (const entry of wl) {
    try {
      const detailUrl = buildDetailUrl(entry);
      const filePageUrl = buildFilePageUrl(entry.id);
      const detailHtml = await fetchPage(detailUrl);
      const parsedEntry = parseDetail(detailHtml, { id: entry.id, slug: entry.slug, detailUrl });
      const entryErrors = [];
      if (!String(parsedEntry.version ?? '').trim()) entryErrors.push(`version empty for id ${entry.id}`);
      if (!String(parsedEntry.categorySlug ?? '').trim()) entryErrors.push(`categorySlug empty for id ${entry.id}`);
      if (parsedEntry.categorySlug && parsedEntry.slug === parsedEntry.categorySlug) {
        entryErrors.push(`slug equals categorySlug ${parsedEntry.slug} for id ${entry.id}`);
      }
      if (entryErrors.length > 0) throw new CaptureError(entryErrors.join('; '));
      const fileHtml = await fetchPage(filePageUrl);
      const apkUrl = parseFilePage(fileHtml);
      if (!isAllowlistedApkUrl(apkUrl)) throw new CaptureError(`apkUrl not allowlisted for id ${entry.id}: ${apkUrl}`);
      fresh.push({ ...parsedEntry, filePageUrl, apkUrl, capturedAt: nowISO });
    } catch (err) {
      const message = err?.message ?? String(err);
      failures.push({ id: entry.id, slug: entry.slug, error: message, message });
    }
  }

  const snapshot = mergeSnapshot(previousSnapshot, fresh, wl, nowISO);
  return { snapshot, failures };
}

export async function discoverCatalog({ fetchImpl, sleepImpl, delayMs = 500 } = {}) {
  const doFetch = fetchImpl ?? ((...args) => fetch(...args));
  const doSleep = sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const pace = Number.isFinite(Number(delayMs)) ? Number(delayMs) : 500;
  const fetchPage = createFetchPage({ fetchImpl: doFetch, sleepImpl: doSleep, paceMs: pace });
  const discoveredById = new Map();
  const byCategory = {};
  const failures = [];
  for (const category of GAME_CATEGORIES) {
    const seenInCategory = new Set();
    let page = 1;
    while (true) {
      const url = listingPageUrl(category, page);
      let html;
      try {
        html = await fetchPage(url);
      } catch (err) {
        const status = err?.status ?? null;
        const message = err?.message ?? String(err);
        if (status !== 404 || page === 1) {
          failures.push({ category, page, url, error: message, message, status });
        }
        break;
      }
      const entries = parseListing(html);
      const freshEntries = entries.filter((entry) => !seenInCategory.has(entry.id));
      if (freshEntries.length === 0) break;
      for (const entry of freshEntries) {
        seenInCategory.add(entry.id);
        if (!discoveredById.has(entry.id)) discoveredById.set(entry.id, entry);
      }
      page += 1;
    }
    byCategory[category] = seenInCategory.size;
  }
  return { discovered: [...discoveredById.values()], failures, byCategory };
}

export async function scrapeAll({
  discovered,
  previousSnapshot,
  fetchImpl,
  sleepImpl,
  now,
  refreshLimit = 1000,
  concurrency = 4,
  delayMs = 150,
  maxNew = Infinity,
  onCheckpoint,
  captureState = null,
} = {}) {
  const doFetch = fetchImpl ?? ((...args) => fetch(...args));
  const doSleep = sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const nowISO = resolveNowISO(now);
  const limit = refreshLimit === Infinity ? Infinity : Math.max(0, Number(refreshLimit) || 0);
  const maxNewLimit = maxNew === Infinity ? Infinity : Math.max(0, Number(maxNew) || 0);
  const conc = Math.max(1, Math.floor(Number(concurrency)) || 1);
  const delay = Math.max(0, Number(delayMs) || 0);

  const prevMods = Array.isArray(previousSnapshot) ? previousSnapshot : Array.isArray(previousSnapshot?.mods) ? previousSnapshot.mods : [];
  const prevById = new Map();
  for (const mod of prevMods) {
    if (mod && mod.id !== undefined && !prevById.has(mod.id)) prevById.set(mod.id, mod);
  }
  const quarantined = captureState
    ? (id) => isQuarantined(captureState, id, nowISO)
    : () => false;

  const discoveredAllById = new Map();
  let discoveredCount = 0;
  for (const entry of Array.isArray(discovered) ? discovered : []) {
    const id = Number(entry?.id);
    if (!Number.isFinite(id) || discoveredAllById.has(id)) continue;
    discoveredCount += 1;
    const slug = String(entry.slug ?? '');
    discoveredAllById.set(id, {
      id,
      slug,
      detailUrl: entry.detailUrl ?? buildDetailUrl({ id, slug }),
    });
  }
  const groupsBySlug = new Map();
  for (const entry of discoveredAllById.values()) {
    const key = entry.slug ? `slug:${entry.slug}` : `id:${entry.id}`;
    if (!groupsBySlug.has(key)) groupsBySlug.set(key, []);
    groupsBySlug.get(key).push(entry);
  }
  const groups = [...groupsBySlug.values()];

  const prevReps = [];
  for (const group of groups) {
    const rep = group.find((entry) => prevById.has(entry.id));
    if (rep) prevReps.push(rep);
  }
  const existingSorted = prevReps
    .filter((entry) => !quarantined(entry.id))
    .sort((a, b) => {
      const aAt = String(prevById.get(a.id)?.capturedAt ?? '');
      const bAt = String(prevById.get(b.id)?.capturedAt ?? '');
      if (aAt < bAt) return -1;
      if (aAt > bAt) return 1;
      return a.id - b.id;
    });

  const queue = [];
  let newBudget = maxNewLimit;
  for (const group of groups) {
    if (group.some((entry) => prevById.has(entry.id))) continue;
    if (newBudget <= 0) break;
    const available = group.filter((entry) => !quarantined(entry.id));
    if (available.length === 0) continue;
    const members = available.slice(0, newBudget).map((entry) => ({ ...entry, isNew: true }));
    newBudget -= members.length;
    if (members.length > 0) queue.push({ members });
  }
  for (const rep of existingSorted.slice(0, limit)) {
    queue.push({ members: [{ ...rep, isNew: false }] });
  }

  const fetchPage = createFetchPage({ fetchImpl: doFetch, sleepImpl: doSleep, paceMs: 0 });

  async function captureOne(item) {
    const detailUrl = item.detailUrl || buildDetailUrl(item);
    const filePageUrl = buildFilePageUrl(item.id);
    const detailHtml = await fetchPage(detailUrl);
    const parsedEntry = parseDetail(detailHtml, { id: item.id, slug: item.slug, detailUrl });
    const fileHtml = await fetchPage(filePageUrl);
    let apkUrl;
    try {
      apkUrl = parseFilePage(fileHtml);
    } catch (err) {
      let host = '';
      try {
        const pre = parse(String(fileHtml ?? '')).querySelector('#pre_download');
        const href = String(pre?.getAttribute?.('href') ?? '').trim();
        if (href) host = new URL(href, `${SOURCE}/`).host;
      } catch {
        host = '';
      }
      if (host) throw new CaptureError(`${err.message} (pre_download host: ${host})`);
      throw err;
    }
    const entry = { ...parsedEntry, filePageUrl, apkUrl, capturedAt: nowISO };
    const missing = missingRequiredFields(entry);
    if (missing.length > 0) {
      throw new CaptureError(`missing required fields for id ${item.id}: ${missing.join(', ')}`);
    }
    if (!isAllowlistedApkUrl(apkUrl)) {
      throw new CaptureError(`apkUrl not allowlisted for id ${item.id}: ${apkUrl}`);
    }
    return entry;
  }

  const successById = new Map();
  const failures = [];
  let newCaptured = 0;
  let refreshed = 0;
  let completed = 0;

  function buildSnapshot() {
    const modsById = new Map();
    const slugsPresent = new Set();
    for (const entry of discoveredAllById.values()) {
      const prev = prevById.get(entry.id);
      if (prev && !slugsPresent.has(prev.slug)) {
        slugsPresent.add(prev.slug);
        modsById.set(entry.id, prev);
      }
    }
    for (const [id, entry] of successById) {
      if (modsById.has(id)) {
        modsById.set(id, entry);
      } else if (!slugsPresent.has(entry.slug)) {
        slugsPresent.add(entry.slug);
        modsById.set(id, entry);
      }
    }
    return { generatedAt: nowISO, source: SOURCE, mods: sortMods([...modsById.values()]) };
  }

  let nextIndex = 0;
  async function worker() {
    let firstCapture = true;
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= queue.length) break;
      const group = queue[idx];
      for (const item of group.members) {
        if (!firstCapture && delay > 0) await doSleep(delay);
        firstCapture = false;
        let captured = false;
        try {
          const entry = await captureOne(item);
          successById.set(item.id, entry);
          if (item.isNew) newCaptured += 1;
          else refreshed += 1;
          captured = true;
        } catch (err) {
          const message = err?.message ?? String(err);
          failures.push({
            id: item.id,
            slug: item.slug,
            error: message,
            message,
            kind: classifyFailure(err),
            status: Number.isFinite(Number(err?.status)) ? Number(err.status) : null,
          });
        }
        completed += 1;
        if (onCheckpoint && completed % 100 === 0) {
          await onCheckpoint(buildSnapshot());
        }
        if (captured) break;
      }
    }
  }

  const workerCount = Math.min(conc, queue.length);
  if (workerCount > 0) {
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  }

  const snapshot = buildSnapshot();
  failures.sort((a, b) => a.id - b.id);
  const carried = snapshot.mods.length - newCaptured - refreshed;
  return {
    snapshot,
    failures,
    capturedIds: [...successById.keys()],
    stats: { discovered: discoveredCount, newCaptured, refreshed, carried, attempted: completed },
  };
}

function readJsonFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function parseCliArgs(argv) {
  const opts = { all: false, check: false, refreshLimit: 1000, concurrency: 4, delayMs: null, maxNew: Infinity };
  const numericKeys = {
    '--refresh-limit': 'refreshLimit',
    '--concurrency': 'concurrency',
    '--delay-ms': 'delayMs',
    '--max-new': 'maxNew',
  };
  for (const arg of argv) {
    if (arg === '--all') {
      opts.all = true;
      continue;
    }
    if (arg === '--check') {
      opts.check = true;
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq > 0) {
      const key = arg.slice(0, eq);
      const field = numericKeys[key];
      if (field) {
        const num = Number(arg.slice(eq + 1));
        if (!Number.isFinite(num) || num < 0) {
          throw new CaptureError(`invalid value for ${key}: ${arg.slice(eq + 1)}`);
        }
        opts[field] = Math.floor(num);
      }
    }
  }
  return opts;
}

function readPreviousSnapshot(snapshotPath) {
  let previousSnapshot = null;
  const previousIds = new Set();
  if (fs.existsSync(snapshotPath)) {
    try {
      previousSnapshot = readJsonFile(snapshotPath);
      const prevMods = Array.isArray(previousSnapshot?.mods) ? previousSnapshot.mods : [];
      for (const mod of prevMods) previousIds.add(mod.id);
    } catch (err) {
      console.error(`previous snapshot unreadable, ignoring: ${err?.message ?? String(err)}`);
      previousSnapshot = null;
    }
  }
  return { previousSnapshot, previousIds };
}

function writeSnapshotAtomic(snapshotPath, snapshot) {
  fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
  const tmpPath = `${snapshotPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, snapshotPath);
}

export async function main(argv = process.argv.slice(2)) {
  const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const snapshotPath = path.join(rootDir, 'src', '_data', 'mods.json');

  let opts;
  try {
    opts = parseCliArgs(argv);
  } catch (err) {
    console.error(err?.message ?? String(err));
    process.exitCode = 1;
    return;
  }

  if (opts.check) {
    try {
      const snapshot = readJsonFile(snapshotPath);
      const result = validateEntries(snapshot);
      if (!result.ok) {
        for (const error of result.errors) console.error(`INVALID ${error}`);
        process.exitCode = 1;
        return;
      }
      console.log(`OK ${snapshot.mods.length} entries`);
    } catch (err) {
      console.error(`check failed: ${err?.message ?? String(err)}`);
      process.exitCode = 1;
    }
    return;
  }

  if (opts.all) {
    const statePath = path.join(rootDir, 'config', 'capture-state.json');
    let state;
    try {
      state = readCaptureState(statePath);
    } catch (err) {
      console.error(`capture state unreadable: ${err?.message ?? String(err)}`);
      process.exitCode = 1;
      return;
    }

    const snapshotExists = fs.existsSync(snapshotPath);
    const { previousSnapshot } = readPreviousSnapshot(snapshotPath);
    if (snapshotExists && !previousSnapshot) {
      console.error('previous snapshot unreadable; aborting without writing');
      process.exitCode = 1;
      return;
    }

    const discoveryDelayMs = opts.delayMs ?? 500;
    const captureDelayMs = opts.delayMs ?? 150;
    const discovery = await discoverCatalog({ delayMs: discoveryDelayMs });
    for (const [category, count] of Object.entries(discovery.byCategory)) {
      console.log(`discovery ${category}=${count}`);
    }
    const discoveryCheck = assessDiscovery(discovery, state);
    if (!discoveryCheck.ok) {
      for (const error of discoveryCheck.errors) console.error(`DISCOVERY ABORT ${error}`);
      process.exitCode = 1;
      console.log('discovery aborted; snapshot unchanged');
      return;
    }

    const onCheckpoint = (partial) => {
      console.log(`progress ${partial.mods.length} entries`);
    };
    const result = await scrapeAll({
      discovered: discovery.discovered,
      previousSnapshot,
      now: new Date(),
      refreshLimit: opts.refreshLimit,
      concurrency: opts.concurrency,
      delayMs: captureDelayMs,
      maxNew: opts.maxNew,
      onCheckpoint,
      captureState: state,
    });
    for (const failure of result.failures) {
      console.error(`FAIL ${failure.kind} ${failure.id} ${failure.slug}: ${failure.error}`);
    }

    const validation = validateEntries(result.snapshot);
    if (!validation.ok) {
      for (const error of validation.errors) console.error(`INVALID ${error}`);
      process.exitCode = 1;
      console.log('snapshot not written: validation failed');
      return;
    }

    const systemic = assessSystemicFailure({
      failures: result.failures,
      attempted: result.stats.attempted,
      discoveryFailures: discovery.failures.length,
    });
    if (systemic.systemic) {
      console.error(`SYSTEMIC ABORT ${systemic.reason}`);
      process.exitCode = 1;
      console.log('snapshot and capture state unchanged');
      return;
    }

    writeSnapshotAtomic(snapshotPath, result.snapshot);

    const now = new Date();
    const nextState = recordCaptureOutcome(state, {
      successes: result.capturedIds,
      failures: result.failures,
      now,
    });
    nextState.discovery = {
      count: discovery.discovered.length,
      byCategory: discovery.byCategory,
      capturedAt: now.toISOString(),
    };
    nextState.updatedAt = now.toISOString();
    writeCaptureStateAtomic(statePath, nextState);

    const s = result.stats;
    console.log(
      `all: discovered=${s.discovered} new=${s.newCaptured} refreshed=${s.refreshed} carried=${s.carried} failures=${result.failures.length} quarantined=${Object.keys(nextState.failures).length}`,
    );
    return;
  }


  console.error('whitelist-only capture mode is retired; run with --all');
  process.exitCode = 1;
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(path.resolve(entryPoint)).href) {
  main().catch((err) => {
    console.error(err?.message ?? String(err));
    process.exitCode = 1;
  });
}
