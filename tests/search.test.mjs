import { test } from "node:test";
import assert from "node:assert/strict";
import pkg from "../src/js/search-logic.js";

const { filterMods } = pkg;

const FIXTURE = [
  { id: 7523, slug: "epic-plane-evolution-mod", title: "Epic Plane Evolution", developer: "Voodoo", category: "Action", categorySlug: "action", version: "1.17.1", updatedAt: "2026-12-11" },
  { id: 1628, slug: "sonic-dash-mod", title: "Sonic Dash", developer: "SEGA", category: "Arcade", categorySlug: "arcade", version: "2.4.0", updatedAt: "2026-12-10" },
  { id: 7676, slug: "missile-evolve-evolution-game-mod", title: "Missile Evolve", developer: "Voodoo", category: "Action", categorySlug: "action", version: "3.0.1", updatedAt: "2026-12-09" },
];

test("filterMods finds sonic dash case-insensitively", () => {
  const hits = filterMods(FIXTURE, "SONIC");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].slug, "sonic-dash-mod");
  assert.equal(hits[0].id, 1628);
});

test("filterMods matches developer voodoo for both entries", () => {
  const hits = filterMods(FIXTURE, "voodoo");
  assert.deepEqual(hits.map((m) => m.id).sort((a, b) => a - b), [7523, 7676]);
});

test("filterMods empty query returns all sorted by updatedAt desc", () => {
  const hits = filterMods(FIXTURE, "");
  assert.deepEqual(hits.map((m) => m.id), [7523, 1628, 7676]);
});

test("filterMods unknown query returns empty array", () => {
  assert.deepEqual(filterMods(FIXTURE, "no-such-game-xyz"), []);
});

test("filterMods matches version text", () => {
  const hits = filterMods(FIXTURE, "1.17.1");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 7523);
});
