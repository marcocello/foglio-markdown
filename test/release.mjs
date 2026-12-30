import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

const vsix = process.argv[2] ?? 'dist/foglio.vsix';
const read = file => execFileSync('unzip', ['-p', vsix, 'extension/' + file], { maxBuffer: 16 * 1024 * 1024 });
const files = execFileSync('unzip', ['-Z1', vsix], { encoding: 'utf8' }).trim().split('\n');
const notices = read('dist/THIRD_PARTY_NOTICES.txt').toString();
const bundle = read('dist/webview.js').toString();
assert(!bundle.includes('data:font/woff2;base64,'));
assert(!notices.includes('@fontsource-variable/'));
// Count the whole static import graph, then verify every lazy import in the VSIX.
const scripts = new Map([['dist/webview.js',bundle]]);
const lazy = new Set();
function visit(file) {
  const source = scripts.get(file) ?? read(file).toString();
  scripts.set(file,source);
  for (const [,kind,path] of source.matchAll(/\b(import\(|import|from)\s*["'](\.\/(?:chunks\/)?[\w-]+\.js)["']/g)) {
    const target = posix.join(posix.dirname(file),path);
    if (kind==='import(') lazy.add(target);
    else if (!scripts.has(target)) visit(target);
  }
}
visit('dist/webview.js');
const startupBytes = [...scripts.values()].reduce((sum,js)=>sum+Buffer.byteLength(js),0);
console.log('Startup JavaScript',startupBytes,'bytes');
assert(startupBytes<2_000_000,'Keep language modules out of the initial editor load');
assert(lazy.size>0,'Expected on-demand language imports');
for (const file of lazy) if (!scripts.has(file)) visit(file);
assert(!/TargetPlatform="/.test(execFileSync('unzip',['-p',vsix,'extension.vsixmanifest'],{encoding:'utf8'})));
const remark = readFileSync('licenses/remark-math-6.0.0.txt', 'utf8').trim();
assert.match(remark, /Copyright \(c\) 2017 Junyoung Choi <fluke8259@gmail.com>/);
assert.ok(notices.includes('remark-math@6.0.0\n' + remark));
assert.ok(notices.includes('Copyright (c) 2016 Wilson Page'));
assert.ok(notices.includes(readFileSync('licenses/KaTeX-OFL-1.1.txt', 'utf8').trim()));
assert.match(notices, /SIL OPEN FONT LICENSE/);
assert.match(notices, /26 February 2007/);
assert.match(notices, /Apache License\s+Version 2\.0/);
const fonts = files.filter(path => path.endsWith('.woff2'));
assert.ok(fonts.length > 0);
for (const path of fonts) {
  const family = path.split('/').pop().split('-')[0];
  assert.ok(notices.includes('Reserved Font Name ' + family + '.'), family);
}
assert.match(read('dist/pdf.js').toString().slice(0, 1300), /Copyright 2024 Mozilla Foundation/);
assert.deepEqual(read('dist/pdf.worker.js'), readFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'));
const guide = read('readme.md').toString();
assert.equal(guide.replaceAll('https://raw.githubusercontent.com/marcocello/foglio-markdown/main/images/marketplace/', 'images/marketplace/'), readFileSync('README.md', 'utf8'));
for (const label of ['Image or attachment', 'System', 'Monospace', 'Caption', 'Apply', 'Export']) {
  assert(guide.includes(label),label);
}
for (const text of [guide, read('changelog.md').toString(),
  ...['manual-test','serializer-regression','math-sample','demo-showcase'].map(name=>readFileSync('docs/'+name+'.md','utf8'))]) {
  assert.doesNotMatch(text,/Immagine o allegato|Aggiungi sotto|[ぁ-ヿ一-龯]/u);
}
const manifest = JSON.parse(read('package.json'));
assert.equal(manifest.publisher, 'marcocello');
assert.equal(manifest.name, 'foglio-markdown');
assert.equal(manifest.license, 'MIT');
assert.equal(manifest.contributes.configuration.properties['foglio.pageWidth'].default, 'standard');
assert.equal(manifest.version, JSON.parse(readFileSync('package.json')).version);
const license = read('LICENSE.txt').toString();
assert.equal(license, readFileSync('LICENSE', 'utf8'));
assert.ok(license.includes('Copyright (c) 2026 MarkCanvas contributors'));
assert.ok(license.includes('Copyright (c) 2026 Marco Cello'));
assert.ok(license.includes('Permission is hereby granted'));
assert.ok(license.includes('THE SOFTWARE IS PROVIDED'));
const expected = [
  'extension.vsixmanifest', '[Content_Types].xml',
  'extension/package.json', 'extension/readme.md', 'extension/changelog.md', 'extension/LICENSE.txt',
  'extension/images/foglio.png', 'extension/images/foglio.svg',
  'extension/dist/extension.js', 'extension/dist/renderer.js', 'extension/dist/mermaid.js',
  ...[...scripts.keys()].map(file=>'extension/'+file),
  'extension/dist/pdf.js', 'extension/dist/pdf.worker.js', 'extension/dist/webview.css',
  'extension/dist/THIRD_PARTY_NOTICES.txt',
];
const css = read('dist/webview.css').toString();
assert.doesNotMatch(css,/\.(?:woff|ttf)\b/);
const assets = new Set([...css.matchAll(/KaTeX_[\w-]+\.woff2/g)].map(m => m[0]));
assert.ok(assets.size > 0);
for (const font of assets) expected.push('extension/dist/' + font);
assert.deepEqual(files.sort(), expected.sort(), 'Check unexpected or missing VSIX files');
console.log('Verified VSIX identity, file list, MIT and third-party notices.');
