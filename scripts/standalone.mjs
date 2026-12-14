import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const out = resolve('dist');
const entry = await readFile(resolve(out, 'index.html'), 'utf8');
const scriptTag = /<script\s+type="module"[^>]*\ssrc="([^"]+)"[^>]*><\/script>/;
const styleTag = /<link\s+rel="stylesheet"[^>]*\shref="([^"]+)"[^>]*>/;
const script = entry.match(scriptTag);
const style = entry.match(styleTag);

if (!script || !style) {
  throw new Error('Could not find the game bundle and stylesheet.');
}

const [js, css] = await Promise.all(
  [script[1], style[1]].map((path) => readFile(resolve(out, path.replace(/^\//, '')), 'utf8')),
);
const notices = await Promise.all([
  readFile('node_modules/three/LICENSE', 'utf8'),
  readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
  readFile('node_modules/@fontsource/ibm-plex-mono/LICENSE', 'utf8'),
  readFile('src/world-assets.md', 'utf8'),
]);
const credits = notices.map(text => text.trim()).join('\n\n');
const standalone = entry
  .replace('<head>', '<head><meta name="standalone" content="yes">')
  .replace(scriptTag, () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(styleTag, () => `<style>${css}</style>`)
  .replace('</head>', () => `<!--\n${credits.replaceAll('-->', '--&gt;')}\n-->\n</head>`);

await Promise.all([
  writeFile(resolve(out, 'Periapsis.html'), standalone),
  writeFile(resolve(out, 'THIRD-PARTY.txt'), credits + '\n'),
]);
console.log('Standalone game: dist/Periapsis.html');
if (process.argv.includes('--pages')) {
  await mkdir('docs', { recursive: true });
  await writeFile('docs/index.html', standalone);
  console.log('GitHub Pages game: docs/index.html');
}
