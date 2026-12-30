# Verify exported links

Run proof/run.sh on macOS with desktop VS Code, Draw.io Integration and Microsoft Edge. The export journey in test/export.mjs uses an isolated profile and a temporary note.

For X1 and X2, follow links in both HTML themes offline. Check the visible destination and inspect the resulting PDF annotations with PDF.js. Resolve each internal destination to the page that contains the final section. Repeat for browser prints of both HTML files. Check external URLs without contacting their hosts. For X3, compare the saved Markdown with the original and inspect the exported palette, text size, and page dimensions.

Check relative paths and fragments in the HTML and the direct PDF export. Use a sample base URL to check how a PDF reader resolves them. The reader decides whether to open the file.
