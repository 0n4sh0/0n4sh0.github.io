// Packs index.html, real.js, lib, fonts and tex into one file, hill-weather.html.
// Run: node build.mjs
import { readFileSync as read, writeFileSync as write } from 'node:fs';

const text = f => read(f, 'utf8').replaceAll('\r\n', '\n');
const data = (type, f) => `data:${type};base64,${read(f).toString('base64')}`;
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw Error('Expected once in index.html: ' + a); return s.replace(a, () => b); };

const lib = ['core', 'module'].map(n => `<script type="text/plain" id="three-${n}">${text(`lib/three.${n}.min.js`)}</script>\n`).join('');
let page = swap(text('index.html'), '<script src="real.js"></script>', `${lib}<script>\n${text('real.js')}</script>`);
page = page.replace(/'tex\/(\w+)\.webp'/g, (_, n) => `'${data('image/webp', `tex/${n}.webp`)}'`);
page = page.replace(/url\(fonts\/([\w-]+\.woff2)\)/g, (_, n) => `url(${data('font/woff2', `fonts/${n}`)})`);
write('hill-weather.html', page);
console.log(`hill-weather.html written, ${(page.length / 1048576).toFixed(1)} MB`);
