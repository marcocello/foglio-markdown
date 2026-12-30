# Verify the release path without publishing

Run `proof/run.sh` from the repository root with installed Node dependencies, Ruby, zip and unzip. It runs the project release checks and tests the actual GitHub Actions shell steps against the resulting files.

- A1. Check both triggers, permissions, build and artifact upload paths. For the setup push, also check the GitHub Actions conclusion and artifact list for the pushed commit.
- A2. Exercise matching, mismatched and prerelease tags and altered files. A failed gate must stop before either publishing command.
- A3. Check permissions, job dependencies and exact arguments to stand-ins for GitHub CLI and vsce. Simulate a publish failure. Check that the OIDC job consumes the tested VSIX.
- A4. Compare the contributor instructions with the workflow name, environment and CLI invocations.

The local checks cannot confirm the Marketplace policy, token exchange or acceptance of a live release.
