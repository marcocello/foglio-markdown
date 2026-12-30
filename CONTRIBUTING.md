# Contributing to Foglio Markdown

For bugs, include the extension and VS Code versions, your operating system, the steps to reproduce the issue and the expected result. Use a small Markdown example with no private data. For sensitive reports, follow [the security policy](SECURITY.md).

## Run the editor

1. Install Node.js 22.22.2 or newer in the 22.x series, 24.15 or newer in the 24.x series, or 26.x and run `npm ci`.
2. Run `npm run build`. Open the project in VS Code and press **F5**.
3. In the new window, open [the sample document](docs/manual-test.md). Choose **Reopen Editor With… → Foglio**.
4. Save an edit. Reopen the file in the text editor and check that unrelated Markdown has stayed intact.

## Check a change

- Run `npm run release` with Info-ZIP `zip` and `unzip` available. This checks types, Markdown serialization, file handling, package identity, icons and license notices.
- Run `npm run test:extension` after building to open the editor in a VS Code test host. Set `VSCODE_BIN` to an existing VS Code executable or let the test runner download VS Code.
- For preview changes, run `npm run test:ui` on macOS with VS Code, Draw.io Integration and draw.io Desktop installed. It exercises both preview paths in temporary profiles.
- For dependency changes, run `npm audit --omit=dev` and read [the licensing notes](licenses/README.md). Check list and image serialization before changing the ProseMirror version pins. Milkdown 7.20 can pass incompatible attribute types to newer versions of the model.

Keep the pull request focused. Describe what changed and which checks you ran. Include screenshots for visual changes when useful. Preserve Markdown as the source of truth.

By contributing, you agree to license your contributions under the [MIT License](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Prepare a release

Check the version in the manifest, lockfile and changelog. Run `npm ci`, `npm audit` and `npm run release`. Extract `dist/foglio-source.zip` in an empty directory and repeat both commands there. Install the rebuilt `dist/foglio.vsix` in an isolated profile. Verify the toolbar, a saved list, a local diagram and both export formats.

Before a marketplace release, confirm control of the publisher namespace and set the repository URL to the public Foglio repository. The build never creates accounts, pushes commits or uploads packages.
