# Check the Marketplace package

Run `proof/run.sh` from the repository root with Node.js, zip and unzip. It builds the release and checks the VSIX manifest, description, search terms and extension ID (M1). Inspect the packaged README, the local images and the source archive for M2 and M3. Reject missing images and unexpected files in the VSIX.

For M2, use the packaged editor with Draw.io Integration in an isolated desktop VS Code profile. Select text, change a diagram label in draw.io and save, then compare the updated preview with the saved diagram and the unchanged Markdown link. Open code beside the document. Review the three pictures for readability, the updated label and the two themes. Use only example content.
