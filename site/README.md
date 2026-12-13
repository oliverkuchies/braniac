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
serves production; pull requests that touch the site get a preview URL. There is no deploy workflow in
`.github/workflows` — CI only type-checks and builds the site so a broken build fails the PR.

Connect the project once in the Vercel dashboard: import the repository, set the production branch to
`main`, then add `getbraniac.com` under **Project → Settings → Domains**. The build is described in
`vercel.json` at the repository root, which installs and builds `site/` and serves `site/dist`, so the
project's root directory stays at the repository root. Every push to `main` deploys; there is no path
filter, because Vercel's ignored-build step works from a single commit diff and skipped real site
changes when several commits were pushed together.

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
- **Retina icons:** `public/favicon-16x16.png` / `favicon-32x32.png` and
  `public/apple-touch-icon.png` (180) / `apple-touch-icon@2x.png` (360) are PNG variants generated
  from `assets/store/claude/icon-1024.png`; `public/favicon.svg` is the scalable source. The nav and
  footer brand icon renders through Astro's `<Image>` with `densities={[1, 2]}`, so it serves a 2× asset on
  retina displays instead of the full-size 256 px PNG.
- **Social image:** `public/og.png` is 1200×630 and referenced from the layout metadata with its
  dimensions (`og:image:width` / `og:image:height`).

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

The page scripts handle the sticky header, the mobile menu, scroll reveals, the clipboard buttons
and the screenshot carousel, all in vanilla TypeScript guarded for reduced motion.
