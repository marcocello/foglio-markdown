# License sources

[MIT](../LICENSE) covers Foglio and the original [MarkCanvas source](https://github.com/yatarousan0227/MarkCanvas/tree/b47003fc43414a4e2e8b610fc0b17177dcbbcd38). Preserve both copyright notices. The serialization fixture and diagram samples in `docs` come from that revision.

The build collects license and notice files for the npm packages in the esbuild inputs and the separately copied PDF.js worker. The VSIX includes the result in `dist/THIRD_PARTY_NOTICES.txt`. A package without a license text stops the build. Review these cases after upgrades.

- [remark-math 6.0.0](remark-math-6.0.0.txt) omits its license file from npm. This copy comes from the [release commit](https://github.com/remarkjs/remark-math/blob/d5d0660b150810a535bbb07eac6cc96a4510aa24/license).
- [KaTeX fonts](KaTeX-OFL-1.1.txt) retain their original copyright notices and reserved names from the font metadata. The [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/) text comes from [SPDX](https://github.com/spdx/license-list-data/blob/main/text/OFL-1.1.txt). The KaTeX JavaScript has a separate MIT license.
- FastDom supplies its MIT license in its npm README. PDF.js keeps its Apache 2.0 notice in both the minified preview and the unmodified worker.
- Foglio reads the local viewer and stencil scripts from a separately installed [Draw.io Integration](https://github.com/hediet/vscode-drawio). The VSIX does not distribute those files or draw.io Desktop. Review the [upstream terms](https://github.com/jgraph/drawio#license) before changing that arrangement.
