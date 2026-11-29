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

## What to update

- **Links and versions:** `src/site.ts` holds the repo URL, release and issue links, extension,
  plugin and IntelliJ plugin versions, marketplace URLs, download paths and install commands.
- **Extension download:** `public/downloads/braniac-0.17.15.vsix` is a copy of the packaged build.
  When a new `.vsix` is built at the repo root, copy it here, update `vscodeVersion` in
  `src/site.ts`, and update `install.vscode`. `vscodeMarketplace` is the marketplace link shown
  beside the download.
- **IntelliJ plugin:** the `install-card--intellij` card in `src/pages/index.astro` shows
  `intellijVersion` and links to `intellijMarketplace` from `src/site.ts`. Its secondary action
  points at `intellijSource`; the plugin source lives in `intellij/` at the repo root and builds
  with Gradle.
- **CLI sidebar:** the `install-card--cli` panel in `src/pages/index.astro` shows
  `install.cli` from `src/site.ts` and links to `cliSource`. It is the third option in the
  Platform switch and runs from a checkout (`npm run cli -- <project>`); there is no marketplace
  listing yet.
- **Screenshots:** `src/assets/screenshots/` holds copies from `store/` at the repo root. Astro
  resizes and converts them to WebP at build time. The tall `guide-questions.png` is cropped to the
  Q&A block.
- **Social image:** `public/og.png` is 1200×630 and referenced from the layout metadata.

## Structure

```
site/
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
and the screenshot tabs, all in vanilla TypeScript guarded for reduced motion.
