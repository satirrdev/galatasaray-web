# GALATASA

Static catalog of Android MOD games, in English, built with Eleventy and WebC. Game data is captured from AN1.COM into a committed JSON snapshot, and download buttons link directly to the APK files hosted by AN1. The site hosts no APK files and stores no user accounts.

## Commands

- `npm run scrape` refreshes `src/_data/mods.json` from AN1 in rotation batches of the oldest titles, with discovery and validation before anything is written.
- `npm run scrape -- --check` validates the existing snapshot without network access.
- `npm test` runs the parser, scrape, search, and render tests with the built-in Node test runner.
- `npm run build` writes the static site to `_site/`.
- `npm run check:hotlinks` verifies that hotlinked icons and screenshots still load.

## How updates reach production

A GitHub Actions workflow runs the scrape every 6 hours, validates the snapshot, runs tests and a build, deploys to Vercel with the Vercel CLI, and then commits the snapshot only when it changed. Deploy happens before the snapshot commit; the push is the result of a run, not a deploy trigger, because the repo is not connected to Vercel Git integration. Details for the owner, including the one-time manual Vercel setup, are in `CONTEXT.md`.

## Notes

- Design direction and decisions: `DESIGN.md`.
- Implementation plan: `docs/superpowers/plans/2026-12-11-galatasa.md`.
- All dependencies are installed locally in this folder. On the owner machine, the npm cache is directed to `E:/.installed/npm-cache` via `.npmrc`.
