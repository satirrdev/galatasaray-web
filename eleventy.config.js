const fs = require("fs");
const path = require("path");
const pluginWebc = require("@11ty/eleventy-plugin-webc");

function readSnapshotMods() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, "src/_data/mods.json"), "utf8");
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed.mods;
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function compareMods(a, b) {
  const ua = String(a.updatedAt || "");
  const ub = String(b.updatedAt || "");
  if (ua !== ub) return ub.localeCompare(ua);
  return String(a.title || "").localeCompare(String(b.title || ""));
}

function computeCategories(mods) {
  const map = new Map();
  for (const mod of mods) {
    const slug = mod.categorySlug || "";
    if (!slug) continue;
    const entry = map.get(slug) || {
      categorySlug: slug,
      category: mod.category || slug,
      count: 0,
      latestUpdatedAt: "",
    };
    entry.count += 1;
    if (String(mod.updatedAt || "") > entry.latestUpdatedAt) {
      entry.latestUpdatedAt = String(mod.updatedAt || "");
    }
    map.set(slug, entry);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

function latestValue(mods, key) {
  let latest = "";
  for (const mod of mods) {
    const value = String(mod[key] || "");
    if (value > latest) latest = value;
  }
  return latest;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "";
  return `${Number(match[3])} ${month} ${match[1]}`;
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("en-US") : "";
}

module.exports = function (eleventyConfig) {
  eleventyConfig.addPlugin(pluginWebc, {
    components: "src/_components/**/*.webc",
  });

  eleventyConfig.addPassthroughCopy("src/css");
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/robots.txt");

  const mods = readSnapshotMods().slice().sort(compareMods);
  const categories = computeCategories(mods);
  const catalogStats = {
    count: mods.length,
    categoryCount: categories.length,
    latestUpdatedAt: latestValue(mods, "updatedAt"),
    latestCapturedAt: latestValue(mods, "capturedAt"),
  };
  const searchIndex = mods.map((m) => ({
    id: m.id,
    slug: m.slug,
    title: m.title,
    developer: m.developer,
    category: m.category,
    categorySlug: m.categorySlug,
    version: m.version,
    updatedAt: m.updatedAt,
    icon: m.icon,
  }));

  eleventyConfig.addGlobalData("modList", mods);
  eleventyConfig.addGlobalData("latestMods", mods.slice(0, 8));
  eleventyConfig.addGlobalData("categoryList", categories);
  eleventyConfig.addGlobalData("catalogStats", catalogStats);
  eleventyConfig.addGlobalData("searchIndex", searchIndex);

  eleventyConfig.addCollection("categories", () => categories);

  eleventyConfig.addFilter("toJson", (value) =>
    JSON.stringify(value === undefined ? null : value)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
  );
  eleventyConfig.addFilter("formatDate", formatDate);
  eleventyConfig.addFilter("formatNumber", formatNumber);

  return {
    dir: {
      input: "src",
      output: "_site",
    },
  };
};
