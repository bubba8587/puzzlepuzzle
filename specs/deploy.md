<!-- dte:A6 ownersFactory, dte:B7 browserOnly -->
<!-- covers: vercel.json, package.json, package-lock.json, tsconfig.json, playbook/areas.json -->
# Build and deploy

The game is a static site built by Vite into `dist/`. There is no server code.

## Vercel

`vercel.json` pins the Vite preset, `npm ci`, `npm run build` and `dist`, so the dashboard needs no settings. Files under `/assets/` have a hash in their name and are cached for a year.

Setting it up, once:

1. Go to [vercel.com/new](https://vercel.com/new) and import `bubba8587/puzzlepuzzle`.
2. Press Deploy. The first deployment is always a production one, whichever branch it comes from.

After that every push deploys by itself. Vercel treats `main` as production if it exists, then `master`, then the repository's default branch. Until `main` exists, pushes to `develop` are the live site. Once `main` exists, `develop` gets preview links, which need a Vercel login to open by default. The production branch can be changed under Settings, Environments, Production.

`engines.node` in `package.json` asks for Node 22 or newer, which Vercel maps to its newest supported version.

## CI

`.github/workflows/check.yml` runs `npm run check` on every push: the audit, the tests and the build.

## One-file build

`npm run build:single` packs the game into a single HTML file in `dist-single/`, for places that only take one file. Fonts and the puzzle worker are inlined.
