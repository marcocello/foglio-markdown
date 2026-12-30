import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = file => execFileSync('unzip',['-p','dist/foglio.vsix',file]);
const manifest = JSON.parse(read('extension/package.json'));
assert.equal(manifest.displayName,'Foglio — Visual Markdown Editor');
assert.equal(manifest.contributes.customEditors[0].displayName,'Foglio');
assert.equal(manifest.icon,'images/foglio.png');
assert.equal(manifest.contributes.commands.find(c=>c.command==='foglio.openEditor').icon,'images/foglio.svg');
for(const file of ['images/foglio.png','images/foglio.svg']) {
  assert.deepEqual(read('extension/'+file),readFileSync(file));
}
assert.match(read('extension.vsixmanifest').toString(),/<Icon>extension\/images\/foglio.png<\/Icon>/);
console.log('Foglio '+manifest.version+' · packaged extension and command icons verified');

const details = read('extension/readme.md').toString();
assert.match(manifest.description, /PDF.*HTML/i);
assert(read('extension.vsixmanifest').toString().includes(manifest.description));
assert.match(details, /^## Get started$/m);
assert.match(details, /^## Export to PDF or HTML$/m);
assert.equal(details.trim(),readFileSync('dist/marketplace.md','utf8').trim());
console.log('Packaged English summary and Details page verified');
