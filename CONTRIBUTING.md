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

### GitHub Actions

Branch pushes and pull requests run [Build Foglio](.github/workflows/build.yml) with read-only repository access. Download the artifact from the run summary to get `foglio.vsix` and `foglio-source.zip`. After a local build, run `node test/workflows.mjs` with Ruby, Bash and sha256sum to check the release commands offline.

### Connect the Marketplace once

1. In GitHub, open **Settings → Environments**. Create the `marketplace` environment. In **Deployment branches and tags**, choose **Selected branches and tags**. Add a **Tag** rule for `v*.*.*`. Leave branches out of the rule.
2. In [Manage Publishers & Extensions](https://marketplace.visualstudio.com/manage/publishers/marcocello/trustedpublishing), select **Trusted Publishing → Create**. Select **GitHub Actions**. Use owner `marcocello`, repository `foglio-markdown`, workflow `release.yml` and environment `marketplace`. Name the policy `Foglio releases`.
3. Check all four values before creating the policy. Only the Marketplace job requests a short-lived OIDC credential. Keep publisher tokens out of the repository.

### Publish a stable version

1. Select an unused version. For example, run `npm version 1.1.1 --no-git-tag-version` for version 1.1.1. Update the changelog and run the checks above.
2. Commit the changes and push them to `main`. Wait for the build to pass. Check that the release commit includes every screenshot referenced by the README.
3. Tag that commit with the exact version, for example `git tag v1.1.1`. Pushing the tag with `git push origin refs/tags/v1.1.1` starts [Release Foglio](.github/workflows/release.yml). This publishes publicly.
4. Check the [GitHub Release](https://github.com/marcocello/foglio-markdown/releases) and the [Marketplace listing](https://marketplace.visualstudio.com/items?itemName=marcocello.foglio-markdown). Microsoft validates each upload before users can install it.

The release workflow builds once, checks that the tag matches the package, then verifies both file digests before creating the GitHub Release. It checks the VSIX again before uploading it to Microsoft. Other tags only run the build.

If Marketplace submission fails after GitHub creates the release, check the publisher dashboard first. If the version is absent, fix the policy or environment and choose **Re-run failed jobs** in Actions. Re-running the entire workflow stops at the existing GitHub Release. For a wrong version or a changed package, use a fresh version and tag.
