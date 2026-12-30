import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { unified } from 'unified';
import parse from 'remark-parse';
import { visit } from 'unist-util-visit';

const read = (archive, path) => execFileSync('unzip', ['-p', 'dist/' + archive, path]);
const vsix = path => read('foglio.vsix', path).toString();
const pkg = JSON.parse(vsix('extension/package.json'));
const xml = vsix('extension.vsixmanifest');
const readme = vsix('extension/readme.md');
const images = [];
const links = [];
const tree = unified().use(parse).parse(readme);
visit(tree, 'image', image => {
  assert(image.alt?.trim(), 'Provide a description for each screenshot');
  images.push(image.url);
});
visit(tree, 'link', link => { links.push(link.url); });
const repo = 'https://github.com/marcocello/foglio-markdown';
assert.equal(pkg.version, JSON.parse(readFileSync('package-lock.json')).packages[''].version);
assert.equal(pkg.displayName, 'Foglio — Visual Markdown Editor');
assert.equal(pkg.publisher + '.' + pkg.name, 'marcocello.foglio-markdown');
assert(xml.includes(pkg.displayName) && xml.includes(pkg.description));
for (const term of ['markdown', 'wysiwyg', 'drawio', 'light theme']) assert(pkg.keywords.includes(term));
for (const term of ['Markdown', 'draw.io', 'light theme']) assert(pkg.description.includes(term));
assert.equal(pkg.repository.url, repo + '.git');
assert.equal(pkg.homepage, repo + '#readme');
assert.equal(pkg.bugs.url, repo + '/issues');
assert(xml.includes(pkg.repository.url));
for (const url of [pkg.homepage, pkg.bugs.url]) assert(xml.includes(url) && links.includes(url));
assert(links.includes(repo + '/blob/main/CHANGELOG.md'));
assert.equal(images.length, 3);
assert(readme.includes('hediet.vscode-drawio'));
for (const name of ['visual-editing', 'drawio-save', 'light-theme']) {
  const path = 'images/marketplace/' + name + '.png';
  const url = 'https://raw.githubusercontent.com/marcocello/foglio-markdown/main/' + path;
  assert(images.includes(url), name);
  const png = readFileSync(path);
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert(png.readUInt32BE(16) >= 900 && png.readUInt32BE(20) >= 300);
  assert.deepEqual(read('foglio-source.zip', path), png);
}
console.log('Verified Marketplace listing, GitHub links and screenshots for Foglio ' + pkg.version);
