// Regenerates the PWA / touch icons from the custody-seal geometry.
// Uses the preinstalled Playwright Chromium (no extra dependency):
//   node scripts/brand/generate-icons.cjs
const path = require("node:path");
const { chromium } = require("playwright");

const OUT = path.join(__dirname, "../../artifacts/ohda/public");
const LENS = "M280 187.8 A110 110 0 0 1 280 372.2 A110 110 0 0 1 280 187.8 Z";

// seal drawn in a 560 box; `scale` = fraction of the icon the 560 box occupies.
function iconSvg({ size, scale, ticks }) {
  const k = size < 256 ? 2.2 : 1.4; // thicken hairlines for small rasters
  const s = (size * scale) / 560;
  const off = (size - 560 * s) / 2;
  const tickRing = ticks
    ? `<circle cx="280" cy="280" r="246" fill="none" stroke="#C9A15A" stroke-width="12" stroke-dasharray="2 13.45" opacity=".7"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="#0C1714"/>
  <g transform="translate(${off} ${off}) scale(${s})">
    <circle cx="280" cy="280" r="270" fill="none" stroke="#C9A15A" stroke-width="${(ticks ? 3 : 8) * k}"/>
    ${tickRing}
    <path d="${LENS}" fill="#C9A15A"/>
    <circle cx="220" cy="280" r="110" fill="none" stroke="#F2ECDF" stroke-width="${6 * k}"/>
    <circle cx="340" cy="280" r="110" fill="none" stroke="#F2ECDF" stroke-width="${6 * k}"/>
  </g>
</svg>`;
}

const targets = [
  { file: "icon-192.png", size: 192, scale: 0.86, ticks: false },
  { file: "icon-512.png", size: 512, scale: 0.86, ticks: true },
  // Maskable: keep the whole seal inside the 80% safe-zone circle (r = 0.4 * size).
  { file: "icon-maskable-512.png", size: 512, scale: 0.74, ticks: true },
  { file: "apple-touch-icon.png", size: 180, scale: 0.82, ticks: false },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const t of targets) {
    await page.setViewportSize({ width: t.size, height: t.size });
    await page.setContent(`<html><body style="margin:0;background:#0C1714">${iconSvg(t)}</body></html>`);
    await page.locator("svg").screenshot({ path: path.join(OUT, t.file), omitBackground: false });
    console.log("wrote", t.file);
  }
  await browser.close();
})();
