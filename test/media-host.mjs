import path from 'node:path';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const { outputFiles } = await build({
  entryPoints: ['src/image-insertion.ts'], bundle: true, write: false,
  platform: 'node', external: ['vscode'], format: 'cjs',
});
let selected;
const opened = [];
const vscode = {
  Uri: { joinPath: () => ({ path: '/notes' }) },
  window: { showOpenDialog(options) {
    assert.equal(options.openLabel,'Insert');
    assert.deepEqual(Object.keys(options.filters),['Images, diagrams and PDFs']);
    const types = Object.values(options.filters).flat();
    for (const ext of ['png','drawio','svg','pdf']) assert(types.includes(ext));
    return selected && [selected];
  } },
  env: { openExternal(uri) { opened.push(['external', uri]); return true; } },
  commands: { executeCommand(command, uri) { opened.push([command, uri]); } },
};
const module = { exports: {} };
Function('module','require',outputFiles[0].text)(module, name => {
  if (name === 'vscode') return vscode;
  if (name === 'node:path') return path; throw Error(name);
});
const { promptForImageInsertion, openOriginal } = module.exports;
const insert = () => promptForImageInsertion({ path: '/notes/index.md' });
assert.equal((await insert()).cancelled, true);
const pdf = { scheme:'file', path:'/notes/piano 1.PDF' };
const png = { scheme:'file', path:'/notes/images/foto.png' };
selected = { path: '/notes/studio #1.pdf' };
assert.equal((await insert()).markdown, '[studio #1](<studio %231.pdf>)');
selected = pdf;
assert.equal((await insert()).markdown, '[piano 1](<piano 1.PDF>)');
await openOriginal(selected);
selected = png;
assert.equal((await insert()).markdown, '![foto](images/foto.png)');
await openOriginal(selected);
assert.deepEqual(opened, [['external',pdf], ['vscode.open',png]]);
console.log('Native API substitutes OK: insertion, cancel and original file target');
