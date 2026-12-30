import { copyFileSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import esbuild from 'esbuild';

const watch = process.argv.includes('--watch');

const read = file => readFileSync(file, 'utf8');
// VS Code's webview uses WOFF2. Keep the original font files and their notices.
const katexFonts = {
  name: 'katex-woff2',
  setup(build) {
    build.onLoad({filter: /[\\/]katex\.min\.css$/}, ({path}) => ({
      loader: 'css',
      contents: read(path).replace(/,url\([^)]+\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g, ''),
    }));
  },
};
const pdfHeader = read('node_modules/pdfjs-dist/build/pdf.mjs').match(/^\/\*\*[\s\S]*?@licend[\s\S]*?\*\//)?.[0];
if (!pdfHeader) throw new Error('Review the upstream PDF.js license header before packaging.');

/** @type {import('esbuild').BuildOptions[]} */
const builds = [
  {
    entryPoints: ['src/webview/mermaid.ts'],
    bundle: true,
    minify: true,
    outfile: 'dist/mermaid.js',
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
  },
  {
    entryPoints: ['src/webview/pdf.ts'],
    bundle: true,
    minify: true,
    banner: { js: pdfHeader + '\n// Foglio bundles and minifies PDF.js with its first-page preview code.' },
    outfile: 'dist/pdf.js',
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
  },
  {
    entryPoints: ['src/webview/diagram-renderer.ts'],
    bundle: true,
    outfile: 'dist/renderer.js',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
  },
  {
    entryPoints: ['src/extension.ts'],
    bundle: true,
    outfile: 'dist/extension.js',
    minify: !watch,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
    external: ['vscode'],
  },
  {
    entryPoints: { webview: 'src/webview/index.ts' },
    minify: !watch,
    bundle: true,
    outdir: 'dist',
    chunkNames: 'chunks/[name]-[hash]',
    splitting: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    sourcemap: true,
    plugins: [katexFonts],
    loader: {
      '.css': 'css',
      '.woff2': 'file',
      '.svg': 'file',
    },
  },
];

mkdirSync('dist', { recursive: true });
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'dist/pdf.worker.js');
if (watch) {
  for (const options of builds) {
    const ctx = await esbuild.context(options);
    await ctx.watch();
  }
} else {
  const results = await Promise.all(builds.map(options => esbuild.build({ ...options, metafile: true })));
  // Do not package obsolete chunks left by watch mode or previous builds.
  const outputs = new Set(results.flatMap(result => Object.keys(result.metafile.outputs)));
  for (const name of readdirSync('dist/chunks')) {
    const path = 'dist/chunks/' + name;
    if (/^[\w-]+-[A-Z0-9]{8}\.js(?:\.map)?$/.test(name) && !outputs.has(path)) unlinkSync(path);
  }
  writeNotices(results);
  // Limit URL rewriting to screenshots. The README also teaches relative Markdown links.
  const raw = 'https://raw.githubusercontent.com/marcocello/foglio-markdown/main/';
  writeFileSync('dist/marketplace.md', read('README.md').replaceAll('](images/marketplace/', '](' + raw + 'images/marketplace/'));
}

function writeNotices(results) {
  // The worker is included outside the bundler graph.
  const packages = new Set(['node_modules/pdfjs-dist']);
  for (const { metafile } of results) {
    for (const file of Object.keys(metafile.inputs)) {
      if (!file.startsWith('node_modules/')) continue;
      const dir = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
      if (!dir) throw new Error('Unknown package path: ' + file);
      packages.add(dir);
    }
  }

  const notices = [];
  for (const dir of [...packages].sort()) {
    const { name, version } = JSON.parse(read(dir + '/package.json'));
    const id = name + '@' + version;
    const files = readdirSync(dir).filter(file => /^(license|licence|notice)(\.|$)/i.test(file)).sort();
    const texts = files.map(file => read(dir + '/' + file).trim());
    if (id === 'remark-math@6.0.0') texts.push(read('licenses/remark-math-6.0.0.txt').trim());
    if (name === 'fastdom' || name === 'strictdom') {
      const license = read(dir + '/README.md').split('## License\n')[1]?.trim();
      if (license?.includes('Permission is hereby granted')) texts.push(license);
    }
    if (!texts.some(Boolean)) throw new Error('Missing license text for ' + id);
    if (name === 'katex') texts.push(read('licenses/KaTeX-OFL-1.1.txt').trim());
    notices.push([id, ...texts].join('\n'));
  }
  writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices.join('\n\n') + '\n');
}
