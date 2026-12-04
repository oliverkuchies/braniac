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

Pushes to `main` that touch `site/**` build and publish the site to GitHub Pages through
`.github/workflows/pages.yml` (or run the workflow manually from the Actions tab). The site is served
as a project page at <https://oliverkuchies.github.io/braniac/>, so `astro.config.mjs` sets `site` and
`base: '/braniac'` and internal links go through `site.base` in `src/site.ts`. To deploy from a custom
domain or a user page, change both values and the absolute links follow.

Pages must be enabled once in the repository settings: **Settings → Pages → Build and deployment →
Source: GitHub Actions**. GitHub does not offer Pages for private repositories on a free plan, so the
repository needs to be public (or on a plan that includes Pages) before the first deployment.

## What to update

- **Links:** `src/site.ts` holds the repo URL, release and issue links, the marketplace URL and the
  install commands.
- **Extension / store:** the VS Code card's primary button links to the Marketplace listing
  (`itemName=oliverkuchies.braniac`), and its secondary button points at the releases page.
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
