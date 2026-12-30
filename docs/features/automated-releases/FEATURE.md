# Build and publish Foglio with GitHub Actions

- A1. Build on pushes and pull requests. A passing run provides the tested VSIX and the source ZIP. Branch pushes and pull requests have read access only and never publish.
- A2. A stable version tag such as `v1.1.1` runs the same build. Require the exact version in the package. Stop before publishing on a failed check, a version mismatch or a damaged artifact.
- A3. Create a GitHub Release for the existing tag with both files. Submit that same VSIX to the VS Code Marketplace through GitHub OIDC scoped to the `marketplace` environment. Do not store a publisher token or replace existing releases.
- A4. Document how to restrict the environment to tags, connect the publisher, start a release and retry a failed step.

The first setup push exercises the branch workflow. Testing the release path uses local stand-ins for the two publishing services. A real release requires a separate version tag and a configured publisher.
