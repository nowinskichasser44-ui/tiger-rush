// Build a deploy folder in the same shape as earlier releases (one index.html + source/):
//
//   deploy/tiger-rush/
//     index.html            ← the whole game: JS, CSS, fonts and map data inlined
//     manifest.webmanifest  ← "Add to Home Screen" (fullscreen, landscape)
//     brand/                ← icons + slot for the official logo (mizzou-logo.png)
//     audio/                ← slots for licensed music (menu-theme.mp3, race-theme.mp3)
//     source/               ← project source (no node_modules) to rebuild from
//
// index.html works on its own (even opened from disk); the files next to it are optional.
// Usage: npm run build:deploy
import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(root, 'dist-single');
const out = path.join(root, 'deploy', 'tiger-rush');

await build({
  root,
  configFile: path.join(root, 'vite.config.js'),
  logLevel: 'warn',
  build: {
    outDir: tmp,
    emptyOutDir: true,
    copyPublicDir: false,
    assetsInlineLimit: 100 * 1024 * 1024, // fonts become data: URLs inside the CSS
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 4096
  }
});

let html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
const read = (rel) => fs.readFileSync(path.join(tmp, rel.replace(/^\.\//, '')), 'utf8');
const safe = (s) => s.replace(/<\/(script|style)/gi, '<\\/$1');

// CSS → <style>
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g, (_, href) => `<style>${safe(read(href))}</style>`);

// Map + track data → window.__TR_DATA__ (fetchJson() in main.js reads it before trying the network)
const data = {};
for (const f of ['tracks.json', 'buildings.geojson', 'landuse.geojson', 'roads_and_paths.geojson']) {
  data[`data/${f}`] = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', f), 'utf8'));
}
const dataTag = `<script>window.__TR_DATA__=${safe(JSON.stringify(data))};</script>`;

// JS → inline module (placed after the data so it is defined first)
let jsFiles = 0;
html = html.replace(/<script type="module"[^>]*src="([^"]+\.js)"[^>]*><\/script>/g, (_, src) => {
  jsFiles++;
  return `${dataTag}\n<script type="module">${safe(read(src))}</script>`;
});
if (jsFiles !== 1) throw new Error(`expected exactly one entry script, found ${jsFiles}`);
if (/\.\/assets\//.test(html)) throw new Error('an ./assets/ reference survived inlining');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);

// Optional companions: icons, manifest, licensed-asset slots
const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
copy('public/brand', 'brand');
copy('public/audio', 'audio');
copy('public/manifest.webmanifest', 'manifest.webmanifest');

// Source snapshot (same idea as the earlier deploy package)
const src = path.join(out, 'source');
for (const f of ['index.html', 'package.json', 'package-lock.json', 'vite.config.js', 'README.md', 'src', 'public', 'tools']) {
  if (fs.existsSync(path.join(root, f))) fs.cpSync(path.join(root, f), path.join(src, f), { recursive: true });
}
fs.rmSync(tmp, { recursive: true, force: true });

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`deploy/tiger-rush/index.html  ${kb(Buffer.byteLength(html))}`);
