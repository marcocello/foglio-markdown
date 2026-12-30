import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Only public source files belong here. The working tree may also contain
// previous releases, local evidence and private test runs, even in Git.
const files = [
  '.gitignore', '.vscodeignore', '.vscode/launch.json', '.vscode/tasks.json',
  '.github/workflows/build.yml', '.github/workflows/release.yml',
  '.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/feature_request.md',
  '.github/ISSUE_TEMPLATE/config.yml', '.github/pull_request_template.md',
  'CHANGELOG.md', 'CODE_OF_CONDUCT.md', 'CONTRIBUTING.md', 'LICENSE', 'README.md', 'SECURITY.md',
  'package.json', 'package-lock.json', 'tsconfig.json',
  'docs/manual-test.md', 'docs/serializer-regression.md', 'docs/math-sample.md', 'docs/demo-showcase.md',
  'docs/fixtures/bpmn-2-example.drawio', 'docs/fixtures/plain.svg', 'docs/fixtures/sample.drawio.svg',
  'images/marketplace/visual-editing.png', 'images/marketplace/drawio-save.png', 'images/marketplace/light-theme.png',
  'images/foglio.png', 'images/foglio.svg',
  'licenses/README.md', 'licenses/KaTeX-OFL-1.1.txt', 'licenses/remark-math-6.0.0.txt',
];
for (const dir of ['src', 'src/webview', 'scripts', 'test', 'test/suite']) {
  assert.ok(lstatSync(dir).isDirectory(), dir);
  for (const name of readdirSync(dir)) {
    if (/^[\w-]+(?:\.test)?\.(?:ts|css|mjs|cjs)$/.test(name)) files.push(dir + '/' + name);
  }
}
files.sort();
for (const file of files) {
  assert.ok(lstatSync(file).isFile(), file);
  if (file.endsWith('.png')) continue;
  const text = readFileSync(file, 'utf8');
  assert.ok(!/(?:\/Users\/|\/var\/folders\/|-----BEGIN [\w ]*PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{36})/.test(text),
    'Review possible private data in ' + file);
}
// Write a fresh archive so a file excluded since the last run cannot survive.
const buffer = execFileSync('zip', ['-qX', '-', '-@'], { input: files.join('\n') + '\n', maxBuffer: 8 * 1024 * 1024 });
const output = 'dist/foglio-source.zip';
writeFileSync(output, buffer);
const entries = execFileSync('unzip', ['-Z1', output], { encoding: 'utf8' }).trim().split('\n');
assert.deepEqual(entries.sort(), files);
console.log('Verified public source archive at ' + output);
