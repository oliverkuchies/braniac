import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'site');
const out = join(site, 'public');

const iconSvg = readFileSync(join(root, 'media/icon.svg'), 'utf8');
const bgRect = '<rect width="256" height="256" rx="56" fill="url(#bg)"/>';

if (!iconSvg.includes(bgRect)) {
  throw new Error('media/icon.svg no longer has the expected background rect');
}

const squareIcon = (scale) =>
  iconSvg
    .replace(
      bgRect,
      `<rect width="256" height="256" fill="url(#bg)"/><g transform="translate(128 128) scale(${scale}) translate(-128 -128)">`,
    )
    .replace('</svg>', '</g></svg>');

const dataUri = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;

const svgPage = (svg, size) => `<!doctype html><html><head><style>
  html, body { margin: 0; background: transparent; }
  svg { display: block; width: ${size}px; height: ${size}px; }
</style></head><body>${svg.replace(/width="256" height="256"/, '')}</body></html>`;

const icons = [
  { file: 'favicon-16x16.png', size: 16, svg: iconSvg },
  { file: 'favicon-32x32.png', size: 32, svg: iconSvg },
  { file: 'favicon-48x48.png', size: 48, svg: iconSvg, keep: false },
  { file: 'apple-touch-icon.png', size: 180, svg: squareIcon(0.92), opaque: true },
  { file: 'icon-192.png', size: 192, svg: iconSvg },
  { file: 'icon-512.png', size: 512, svg: iconSvg },
  { file: 'icon-maskable-512.png', size: 512, svg: squareIcon(0.78), opaque: true },
];

const encodeIco = (pngs) => {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + pngs.length * 16;
  const entries = pngs.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...pngs.map(({ data }) => data)]);
};

const ogHtml = () => {
  const icon = dataUri(join(root, 'site/assets/store/claude/icon-1024.png'), 'image/png');
  const shot = dataUri(join(site, 'src/assets/screenshots/tour-overview.png'), 'image/png');
  return `<!doctype html>
<html><head>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500&family=Space+Grotesk:wght@600;700&display=block" rel="stylesheet" />
<style>
  html, body { margin: 0; }
  body, body *, body ::before, body ::after { box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; overflow: hidden; position: relative;
    background: #060810; color: #e8ecf6; font-family: Inter, system-ui, sans-serif;
  }
  .glow {
    position: absolute; inset: 0;
    background:
      radial-gradient(620px 420px at 88% 18%, rgba(244, 114, 182, 0.20), transparent 70%),
      radial-gradient(520px 380px at 6% 108%, rgba(250, 204, 21, 0.13), transparent 70%),
      radial-gradient(700px 500px at 45% 40%, rgba(99, 102, 241, 0.10), transparent 70%);
  }
  .grid {
    position: absolute; inset: 0; opacity: 0.55;
    background-image:
      linear-gradient(rgba(148, 163, 184, 0.07) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148, 163, 184, 0.07) 1px, transparent 1px);
    background-size: 48px 48px;
    mask-image: radial-gradient(900px 600px at 30% 40%, #000 30%, transparent 80%);
  }
  .copy { position: absolute; left: 64px; top: 64px; width: 570px; }
  .brand { display: flex; align-items: center; gap: 16px; }
  .brand img { width: 60px; height: 60px; border-radius: 14px; }
  .brand span { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 34px; letter-spacing: -0.01em; }
  .pill {
    display: inline-flex; align-items: center; gap: 10px; margin-top: 30px;
    padding: 9px 16px; border-radius: 999px; font-size: 17px; font-weight: 500;
    background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(148, 163, 184, 0.28);
  }
  .pill i { width: 9px; height: 9px; border-radius: 50%; background: #facc15; box-shadow: 0 0 12px #facc15; }
  .pill em { font-style: normal; color: #9aa5bc; }
  h1 {
    margin: 34px 0 0; font-family: 'Space Grotesk', sans-serif; font-weight: 700;
    font-size: 50px; line-height: 1.08; letter-spacing: -0.035em; white-space: nowrap;
  }
  h1 .grad {
    background: linear-gradient(100deg, #f9a8d4 0%, #f472b6 42%, #facc15 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  p { margin: 26px 0 0; font-size: 22px; line-height: 1.45; color: #b4bdd0; }
  .foot {
    position: absolute; left: 64px; bottom: 44px;
    font-family: 'JetBrains Mono', monospace; font-weight: 500; font-size: 15px;
    letter-spacing: 0.14em; text-transform: uppercase; color: #7c879e;
  }
  .frame {
    position: absolute; left: 664px; top: 64px; width: 720px; height: 520px;
    border-radius: 16px; overflow: hidden;
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: #0c1220;
    box-shadow: 0 40px 90px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.03) inset;
  }
  .bar {
    height: 36px; display: flex; align-items: center; gap: 8px; padding: 0 16px;
    background: #111a2c; border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  }
  .bar i { width: 11px; height: 11px; border-radius: 50%; background: #2a3550; }
  .bar span { margin-left: 10px; font-family: 'JetBrains Mono', monospace; font-size: 13px; color: #7c879e; }
  .shot {
    width: 100%; height: calc(100% - 36px);
    background-image: url(${shot});
    background-size: 1340px auto;
    background-position: -10px -28px;
    background-repeat: no-repeat;
  }
</style></head>
<body>
  <div class="glow"></div>
  <div class="grid"></div>
  <div class="copy">
    <div class="brand"><img src="${icon}" alt="" /><span>Braniac</span></div>
    <div class="pill"><i></i>For Claude Code · VS Code or terminal <em>· Free</em></div>
    <h1>Claude writes the code.<br /><span class="grad">You learn to code.</span></h1>
    <p>Every change becomes a short lesson: plain-English steps, diagrams, diffs and a quiz.</p>
  </div>
  <div class="foot">Open source · MIT · getbraniac.com</div>
  <div class="frame">
    <div class="bar"><i></i><i></i><i></i><span>retry.ts — uploads-service</span></div>
    <div class="shot"></div>
  </div>
</body></html>`;
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const rendered = new Map();

  for (const icon of icons) {
    await page.setViewportSize({ width: icon.size, height: icon.size });
    await page.setContent(svgPage(icon.svg, icon.size));
    const data = await page.screenshot({ omitBackground: !icon.opaque, type: 'png' });
    rendered.set(icon.size, data);
    if (icon.keep !== false) writeFileSync(join(out, icon.file), data);
  }

  writeFileSync(
    join(out, 'favicon.ico'),
    encodeIco([16, 32, 48].map((size) => ({ size, data: rendered.get(size) }))),
  );

  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(ogHtml(), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(join(out, 'og.png'), await page.screenshot({ type: 'png' }));
} finally {
  await browser.close();
}

console.log('Wrote og.png, favicon.ico and icons to site/public');
