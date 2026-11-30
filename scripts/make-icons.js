// Render ZipRide launcher icons + splash screens into the Android res folders.
// Usage: node scripts/make-icons.js   (needs Playwright/Chromium)
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const RES = path.join(__dirname, "..", "android", "app", "src", "main", "res");
const YELLOW = "#ffd400", INK = "#111111";

// The mark: a bold "Z" with two speed lines.
const mark = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">
  <path d="M30 26 H74 L44 66 H72 V76 H26 L56 36 H30 Z" fill="${INK}"/>
  <rect x="10" y="40" width="16" height="6" rx="3" fill="${INK}"/>
  <rect x="14" y="52" width="12" height="6" rx="3" fill="${INK}"/>
</svg>`;

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function htmlFor(kind, w, h) {
  const base = `<style>html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}
    .c{width:100%;height:100%;display:grid;place-items:center}</style>`;
  if (kind === "foreground") return base + `<div class="c">${mark(Math.round(w * 0.6))}</div>`;
  if (kind === "round") return base + `<div class="c" style="background:${YELLOW};border-radius:50%">${mark(Math.round(w * 0.78))}</div>`;
  if (kind === "square") return base + `<div class="c" style="background:${YELLOW};border-radius:${Math.round(w * 0.18)}px">${mark(Math.round(w * 0.78))}</div>`;
  // splash
  const s = Math.min(w, h);
  return base + `<div class="c" style="background:${YELLOW}">
    <div style="display:flex;flex-direction:column;align-items:center;gap:${s * 0.02}px;font-family:Roboto,Arial,sans-serif">
      ${mark(Math.round(s * 0.28))}
      <div style="font-size:${s * 0.1}px;font-weight:900;letter-spacing:-2px;color:${INK}">Zip<span style="background:${INK};color:${YELLOW};padding:0 ${s * 0.015}px;border-radius:${s * 0.015}px;margin-left:2px">Ride</span></div>
    </div></div>`;
}

(async () => {
  const browser = await chromium.launch();
  const jobs = [];
  for (const dir of fs.readdirSync(RES)) {
    const full = path.join(RES, dir);
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith(".png")) continue;
      const kind = f === "ic_launcher_foreground.png" ? "foreground"
        : f === "ic_launcher_round.png" ? "round"
        : f === "ic_launcher.png" ? "square"
        : f === "splash.png" ? "splash" : null;
      if (kind) jobs.push({ file: path.join(full, f), kind });
    }
  }
  for (const j of jobs) {
    const { w, h } = pngSize(j.file);
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(htmlFor(j.kind, w, h));
    await page.screenshot({ path: j.file, omitBackground: j.kind !== "splash" });
    await page.close();
  }
  await browser.close();
  console.log(`Rendered ${jobs.length} images`);
})();
