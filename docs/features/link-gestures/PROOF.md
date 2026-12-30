# Verify link gestures

Run proof/run.sh in an isolated desktop VS Code profile on macOS with Draw.io Integration installed. Inspect real rendered text and preview headers. Check that hovering shows no source tooltip. Compare the source after a click with the fixture, check editing and cancellation, and verify navigation by the visible fragment or active file. Include safety checks at the message boundary. Keep external applications out of automated UI tests.

Inspect original Markdown delimiters on repeated formatted runs. Edit and save a formatted word and an HTML target. Verify that the rest of the document is unchanged. Check a formatted link, a fenced code example and a header backed by image syntax.

Enter a header or body link from another table cell with one click. Check that modified clicks navigate, that Escape leaves the source untouched and that saving changes only the chosen link.

Switch directly between links in the same cell and in the header without pressing Escape. Check that a modified click navigates. Select the entire source with the keyboard, type a replacement, then save an incomplete link and edit its neighbor. Compare the file with the expected Markdown after each save. Check that deleting a link preserves the other cells.
