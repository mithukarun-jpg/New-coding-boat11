#!/usr/bin/env node
// Render a storyboard to MP4 (or to preview stills) with headless Chromium.
//
//   node render.mjs project/storyboard.json --out project/flyover.mp4
//   node render.mjs project/storyboard.json --stills 0,4.5,12 --outdir project/stills
//   node render.mjs project/storyboard.json --out draft.mp4 --scale 0.5 --fps 15   (fast draft)
//   node render.mjs project/storyboard.json --overlay                              (cards+pins only, alpha .mov)
//
// Frames are stepped deterministically: the page exposes flyover.seek(t), which
// redraws the 3D scene and the HTML cards for time t, then we screenshot.
import { createRequire } from 'node:module';
import { spawn, execFile } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_DIR = path.join(SKILL_DIR, 'engine');

// ---------- args ----------
const argv = process.argv.slice(2);
if (!argv[0] || argv[0].startsWith('--')) {
  console.error('usage: render.mjs <storyboard.json> [--out file.mp4] [--stills t1,t2] [--outdir dir] [--scale 0.5] [--fps n] [--from s] [--to s] [--debug] [--overlay] [--eval js]');
  process.exit(1);
}
const sbPath = path.resolve(argv[0]);
const opt = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true) : dflt;
};
const projectDir = path.dirname(sbPath);
const sb = JSON.parse(fs.readFileSync(sbPath, 'utf8'));
const meta = sb.meta || {};
const scale = parseFloat(opt('scale', '1'));
const W = Math.round((meta.width || 1920) * scale);
const H = Math.round((meta.height || 1080) * scale);
const fps = parseFloat(opt('fps', meta.fps || 30));
const duration = meta.duration || 20;
const tFrom = parseFloat(opt('from', '0'));
const tTo = parseFloat(opt('to', String(duration)));
const debug = !!opt('debug', false);
const overlay = !!opt('overlay', false); // cards + pins only, transparent background -> ProRes 4444 .mov
const stills = opt('stills', null);
const outFile = path.resolve(opt('out', path.join(projectDir, (meta.name || 'flyover') + (overlay ? '-overlay.mov' : '.mp4'))));
const outDir = path.resolve(opt('outdir', path.join(projectDir, 'stills')));

// ---------- static server + tile cache proxy ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const cacheDir = path.join(projectDir, '.tile-cache');

function fetchToCache(url) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex'));
  if (fs.existsSync(file)) return Promise.resolve(file);
  // ${VAR} in a tile URL is filled from the environment, so API keys stay out of the storyboard
  url = url.replace(/\$\{(\w+)\}/g, (_, k) => process.env[k] ?? '');
  // curl honours the environment's proxy and CA settings.
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sSfL', '-m', '30', '--retry', '2', '-A', 'map-flyover-renderer', '-o', file + '.part', url], (err) => {
      if (err) { fs.rmSync(file + '.part', { force: true }); return reject(err); }
      fs.renameSync(file + '.part', file);
      resolve(file);
    });
  });
}

function sendFile(res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/tile') {
      const file = await fetchToCache(u.searchParams.get('url'));
      res.writeHead(200, { 'Content-Type': 'image/png' });
      return fs.createReadStream(file).pipe(res);
    }
    if (u.pathname.startsWith('/project/')) {
      const p = path.join(projectDir, decodeURIComponent(u.pathname.slice('/project/'.length)));
      if (!p.startsWith(projectDir)) { res.writeHead(403); return res.end(); }
      return sendFile(res, p);
    }
    const p = path.join(ENGINE_DIR, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!p.startsWith(ENGINE_DIR)) { res.writeHead(403); return res.end(); }
    return sendFile(res, p);
  } catch (e) {
    res.writeHead(502); res.end(String(e));
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- browser ----------
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || debug) console.log(`[page:${m.type()}]`, m.text()); });
page.on('pageerror', (e) => console.error('[page:exception]', e.message));

const sbRel = path.basename(sbPath);
await page.goto(`${base}/index.html?sb=/project/${encodeURIComponent(sbRel)}&scale=${scale}${debug ? '&debug=1' : ''}${overlay ? '&overlay=1' : ''}`);
console.log('loading map + props…');
await page.waitForFunction(() => window.flyover && (window.flyover.ready || window.flyover.error), null, { timeout: 300_000, polling: 250 });
const err = await page.evaluate(() => window.flyover.error);
if (err) { console.error('engine failed:', err); await browser.close(); server.close(); process.exit(1); }

async function grab(t, type = 'jpeg') {
  await page.evaluate((tt) => window.flyover.seek(tt), t);
  if (overlay) return page.screenshot({ type: 'png', omitBackground: true });
  return page.screenshot({ type, quality: type === 'jpeg' ? 95 : undefined });
}

if (opt('eval', null)) { // debugging hook: run JS in the page before grabbing stills
  console.log(await page.evaluate(String(opt('eval'))));
}

if (stills) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const s of String(stills).split(',').map(Number)) {
    const f = path.join(outDir, `still_${s.toFixed(2).replace('.', '_')}s.png`);
    fs.writeFileSync(f, await grab(s, 'png'));
    console.log('wrote', f);
  }
} else {
  const nFrames = Math.max(1, Math.round((tTo - tFrom) * fps));
  const audio = meta.audio ? path.resolve(projectDir, meta.audio) : null;
  const ffArgs = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', overlay ? 'png' : 'mjpeg', '-i', '-'];
  if (overlay) {
    ffArgs.push('-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', outFile);
  } else {
    if (audio && fs.existsSync(audio)) ffArgs.push('-ss', String(tFrom), '-i', audio, '-c:a', 'aac', '-b:a', '192k', '-shortest');
    ffArgs.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile);
  }
  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  const started = Date.now();
  for (let i = 0; i < nFrames; i++) {
    const buf = await grab(tFrom + i / fps);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % Math.round(fps) === 0) {
      const el = (Date.now() - started) / 1000;
      process.stdout.write(`\rframe ${i + 1}/${nFrames}  ${(el / (i + 1) * (nFrames - i - 1)).toFixed(0)}s left   `);
    }
  }
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  console.log(code === 0 ? `\nwrote ${outFile}` : `\nffmpeg exited with ${code}`);
}

await browser.close();
server.close();
