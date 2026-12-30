# Check the diagram block in VS Code

Run proof/run.sh on macOS with desktop VS Code and Draw.io Integration. This uses a packaged extension, a temporary profile and local fixtures.

- D1. Compare a linked diagram, an embedded diagram and an exported draw.io SVG to a Bash block. Check dimensions, themes and a narrow editor alongside a plain SVG.
- D2. Check both header controls against the diagram bounds and inspect the source path in Details. The live preview journey edits the actual diagram in draw.io and checks its updated preview. The resize and attachment journeys verify handles, captions and saved changes.
- D3. Compare the Markdown to the original after inspecting the previews. Run the existing link and export checks as regressions.
- D4. Expand and collapse references for both a link with spaces and an embedded image. Check the original spelling.

Open an image whose width comment occupies the next paragraph. Check 88% in the image and Details, zero height for the comment, and no effect on the next image. Change the width from Details and by dragging, then reset it. Compare the entire Markdown after each save, including both forms of bracketed references. Verify that HTML export carries the width.
