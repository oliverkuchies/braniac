# Braniac promo site

A static Astro landing page for Braniac, the tool that teaches you to code while Claude Code does the writing.

## Run

```sh
cd site
npm install
npm run dev
```

Build and preview the production output:

```sh
npm run build
npm run preview
```

The site has no integrations, no client framework and no runtime services. `dist/` is a static
folder you can deploy anywhere.

## Deploy

The site is deployed to Vercel at <https://getbraniac.com>. Vercel's Git integration builds `main` and
serves production; every pull request gets a preview URL. `main` is a stable mirror of the latest release, so production updates after a release is promoted from `dev`. There is no deploy workflow in
`.github/workflows` — CI only type-checks and builds the site so a broken build fails the PR.

Connect the project once in the Vercel dashboard: import the repository, set the production branch to
`main`, set **Root Directory** to `site`, then add `getbraniac.com` under **Project → Settings →
Domains**. `site/vercel.json` pins the Astro framework, `npm ci`, `npm run build` and the `dist` output,
all relative to that root. Every push to `main` deploys; there is no path filter, because Vercel's
ignored-build step works from a single commit diff and skipped real site changes when several commits
were pushed together.

`astro.config.mjs` sets `site: 'https://getbraniac.com'` without a `base`; internal links go through
`site.base` in `src/site.ts`, which resolves to `/`. To serve the site from another domain, change
`site` and the domain in Vercel, and the absolute links follow.

## What to update

- **Links:** `src/site.ts` holds the repo URL, release and issue links, the marketplace URL and the
  install commands.
- **Extension / store:** the VS Code card's primary button links to the Marketplace listing
  (`itemName=OliverKucharzewski.braniac`), and its secondary button points at the releases page.
  Publish the `braniac.vsix` asset on the extension release.
- **Screenshots:** `src/assets/screenshots/` holds copies from `assets/store/`, one pair per
  shot: the plain name is the dark capture and the `-light` name is the same shot from the light
  theme (`assets/store/vscode/`, `assets/store/stories/`). The root `README.md` uses the dark copies
  in `media/screenshots/` so the Marketplace package can show them; refresh those too when a shot
  changes. The page renders both and shows the one
  that matches the selected theme, including in the zoom preview. Astro serves them as WebP with a responsive `srcset`
  at several widths (including ≥2× each slot's display size, so they stay crisp on retina screens)
  plus `sizes` for each slot. The tall `guide-questions.png` is cropped to the Q&A block.
- **Theme:** light and dark both ship. An inline script in the layout applies the saved choice (or the
  system preference) before the first paint, and the sun/moon button in the nav stores the choice in
  `localStorage['braniac-theme']` and updates `meta[name="theme-color"]`.
- **Icons:** `npm run site:assets` (from the repo root) renders every icon from `media/icon.svg`
  (the same file as `public/favicon.svg`): `favicon.ico` (16/32/48), `favicon-16x16.png`,
  `favicon-32x32.png`, a full-bleed `apple-touch-icon.png` (180, iOS rounds the corners itself), and
  `icon-192.png`, `icon-512.png` and `icon-maskable-512.png` for `public/site.webmanifest`. The nav and
  footer brand icon renders through Astro's `<Image>` with `densities={[1, 2]}`, so it serves a 2× asset on
  retina displays instead of the full-size 256 px PNG.
- **Social image:** the same command renders `public/og.png` (1200×630) from the hero copy and
  `src/assets/screenshots/tour-overview.png`; the template lives in `scripts/site-assets.mjs`, so change
  the headline there when the hero changes. The layout sets Open Graph and Twitter tags with the
  image's size, type and alt text (`site.ogImageAlt`), plus SoftwareApplication JSON-LD.
  `src/pages/robots.txt.ts` and `src/pages/sitemap.xml.ts` build from `site` in `astro.config.mjs`.
  Social networks cache previews: after changing `og.png`, re-scrape the URL in LinkedIn's Post
  Inspector and Facebook's Sharing Debugger.

## Structure

```
site/
├── assets/store/           raw captures for the site, Marketplace and README
├── public/                 favicon, social image, .vsix download
├── src/
│   ├── assets/             icon and screenshots
│   ├── components/         nav, footer and the inline SVG icon set
│   ├── layouts/            document head, page scripts, global shell
│   ├── pages/index.astro   the landing page
│   ├── styles/             design tokens, components and responsive rules
│   └── site.ts             links, versions and install commands
└── astro.config.mjs
```

The page scripts handle the sticky header, the mobile menu, scroll reveals, the clipboard buttons,
the screenshot carousel and the interactive quiz demo, all in vanilla TypeScript guarded for
reduced motion.
