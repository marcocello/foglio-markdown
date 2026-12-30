# Verify shared previews

Run proof/run.sh on macOS with desktop VS Code and Draw.io Integration. Test a packaged extension in an isolated profile using local attachments.

- P1 and P2. Inspect headers in light and narrow dark layouts, exercise keyboard disclosure and Mermaid source editing controls, and check a true inline image alongside the standalone formats.
- P3. Open each viewer, measure zoom and pan, restore the fit and dismiss it. Compare the Markdown on disk and inspect the dirty state.
- P4. Verify the previous Mermaid diagram stays visible during edits, save the changed source, and check that replacing a broken image restores the preview. Regression checks cover draw.io source and live saves, resize, captions, references and exports.
