# Changelog

## Foglio Markdown 1.1.0

- Find Foglio under **Foglio — Visual Markdown Editor**. The extension ID and your settings stay the same.
- See visual editing, a draw.io update and light mode beside dark code in the README. Open the source and issue tracker directly from the extension page.

## Foglio Markdown 1.0.47

- Load syntax highlighting for each programming language when a code block needs it. Package only the WOFF2 versions of the math fonts.
- Open large documents faster and measure table columns together. Transfer the draw.io viewer directly to its isolated frame.

## Foglio Markdown 1.0.46

- Match the default reading width of VS Code's Markdown Editor. The centered text column uses up to 900 pixels and adapts to narrower panes.
- Keep the margin button aligned when another tab changes the page width. Restore the last choice after rapid changes even before VS Code registers the setting.

## Foglio Markdown 1.0.45

- Find and replace text in the Markdown source, including URLs and tables. Check the highlighted source line, navigate matches and replace one or all. Filter by case, whole word or regular expression.
- Keep an immediate save after Undo when VS Code and Foglio agree on the restored text.

## Foglio Markdown 1.0.44

- Remove source popups on hover. Click to edit links, preview filenames, anchors and formatted text.
- Limit Select All to the active source field, including inside tables. Keep incomplete Markdown links, plain replacements and deletions when saving.

## Foglio Markdown 1.0.43

- Show unsaved changes in the VS Code tab while you edit a link or formatted text. File > Save and Auto Save now receive valid edits while the source stays open. Escape keeps the last saved value.

## Foglio Markdown 1.0.42

- Follow links to HTML anchors and headings in PDF and HTML exports, including links inside tables.
- Keep relative file links and their section references in both formats. PDF readers can restrict access to local files.

## Foglio Markdown 1.0.41

- Fix a crash when clicking directly from one table link to another. Keep the second link editable even when the first label changes length.

## Foglio Markdown 1.0.40

- Open links in table cells and headers for editing with a single click. The usual modifier still follows the link.
- Honor a width comment in the paragraph immediately after a standalone attachment, including draw.io diagrams. Keep it out of the layout, update it in place on resize and use the width in exports.
- Preserve escaped brackets in link labels when saving changes elsewhere.

## Foglio Markdown 1.0.39

- Show the original punctuation and delimiters when a link is wrapped in bold or italic text. Keep the caret on the clicked character and preserve surrounding Markdown when editing a link in a final list.

## Foglio Markdown 1.0.38

- Use the full text width for tables by default in the editor and in HTML and PDF exports. Double-click an edge or corner to reset a table to 100%. Saved widths still apply.

## Foglio Markdown 1.0.37

- Keep inline Markdown open when the pointer or keyboard focus moves away. Click elsewhere to apply the edit. Incomplete edits stay open for correction.

## Foglio Markdown 1.0.36

- Keep table resize handles hidden on hover. Show the handles and width while dragging or adjusting with the keyboard.

## Foglio Markdown 1.0.35

- Resize tables from either side or any corner. The width indicator appears next to the point where you start dragging.

## Foglio Markdown 1.0.34

- Bring text closer to bullets and list numbers. Align numbered items at the decimal point so the text stays aligned across single and double digits.

## Foglio Markdown 1.0.33

- Center tables at 75% of the text area and tint the header row in both themes. Drag the right grip to resize a whole table. Foglio remembers the width in the workspace and uses it for HTML and PDF exports.

## Foglio Markdown 1.0.32

- PDF exports now use the text size selected in Foglio, matching the printed HTML. Table text keeps its smaller size.

## Foglio Markdown 1.0.31

- Table headers and cells use 90% of the paragraph text size, with a 12 px minimum. The same scale applies to HTML and PDF exports.

## Foglio Markdown 1.0.30

- Click a link, formatted text, HTML anchor or preview filename to edit its source in the paragraph. The caret follows the click and syntax colors adapt to light and dark themes.

## Foglio Markdown 1.0.29

- Hover to inspect source, click to edit and use the VS Code open-link shortcut to follow a destination. Inspect and edit HTML anchors and inline formatting directly in the document.

## Foglio Markdown 1.0.28

- Remove duplicate link labels above standalone draw.io and PDF previews. Click the filename in the header to edit the Markdown link.

## Foglio Markdown 1.0.27

- Inspect draw.io, Mermaid, SVG, PNG and PDF previews with a shared toolbar. Expand, zoom and pan inside the editor without changing the Markdown. Keep inline images in the text.

## Foglio Markdown 1.0.26

- View draw.io diagrams in centered preview blocks. Use Source to inspect the Markdown reference, adjust the attachment or open the file from the header above the diagram.

## Foglio Markdown 1.0.25

- View empty HTML anchors as compact labels. Click a label to inspect the original HTML without editing the document.

## Foglio Markdown 1.0.24

- Match code blocks to the active Foglio theme. Syntax colors, line numbers, the cursor and selections stay legible when you switch between light and dark.

## Foglio Markdown 1.0.23

- Remember the page width even when VS Code has not registered the setting after an update. Restore the saved width on reopen and keep it in sync across tabs.

## Foglio Markdown 1.0.22

- The width button now works like the theme button. Its icon shows the next action and returns to the same neutral color when the pointer leaves.
- Keep the page width in sync across open documents. Foglio remembers the selection in `foglio.pageWidth` and keeps your previous full-width preference.

## Foglio Markdown 1.0.21

- Use English throughout the editor, including tooltips, accessibility labels, permission prompts and export messages.
- Match the guides and examples to the English controls. Set the default language of exported HTML to English and preserve the original document text.

## Foglio Markdown 1.0.20

- Use system fonts for reading and export. Keep the saved family category and size.
- Load Mermaid on demand, reduce startup JavaScript and avoid repeated file lookups when only text changes.
- Validate editor messages, restrict HTML previews and check permission before reading external attachments.

## Foglio Markdown 1.0.19

- Remove the duplicate insert button from the upper right. Use the margin menu for blocks and links.
- Bundle Source Sans 3, Source Serif 4 and JetBrains Mono for offline use across macOS, Windows and Linux. Preserve the selected size and font category.
- Include the selected reading font in HTML and PDF exports.

## Foglio Markdown 1.0.18

- Use one menu for text styles and objects. The margin icon shows the current block style, with **+** on an empty line.
- Keep the menu open across choices, including repeated style changes on the same selection. Press Esc or click outside to close it.

## Foglio Markdown 1.0.17

- Use the margin **+** to change the current heading, paragraph, list item or quote in place. Select several paragraphs to change them together. Choose **Add below** to insert a new block.
- The top-right style selector now identifies lists and quotes and lets you turn them back into paragraphs.

## Foglio Markdown 1.0.16

- The six-dot drag handle is now a **+** button. Add text or an object below the block under the pointer. Closing the menu or cancelling the file picker leaves the document unchanged.

## Foglio Markdown 1.0.15

- Choose a centered or full-width layout on a continuous background. Select text for formatting or open **+** to insert content and change block styles.
- Choose a font family and size in **Aa**. Foglio remembers your choice across documents.
- Use the active VS Code dark palette when switching to dark mode. HTML export keeps your colors and type settings. PDF stays light on A4.

## Foglio Markdown 1.0.14

- Click a text link to view and edit its Markdown inline. Press Enter to apply or Esc to cancel. Diagram and PDF previews stay visible.

## Foglio Markdown 1.0.13

- Drag an edge or corner of an image, draw.io preview or PDF preview to resize it proportionally. Double-click its border to restore automatic sizing.
- Double-click a preview to edit its caption, width and source. Choose a replacement file or edit the path directly.

## Foglio Markdown 1.0.12

- Use the extension ID `marcocello.foglio-markdown`. Disable the previous `local.foglio-markdown` build before enabling this one.
- Retain the MIT license and upstream credits. Include the full font license and dependency notices in the VSIX.
- Update dependencies for Markdown editing, HTML sanitization, math and diagram rendering.
- Add a local release command that checks the VSIX and builds a source archive.

## Foglio 1.0.11

- Update the extension summary and rewrite the Details page in English.

## Foglio 1.0.10

- Use the purple layered F for Foglio in Extensions and on the Open in Foglio button.

## Foglio 1.0.9

- Export the current document as a light A4 PDF or HTML in the active theme. Embed local previews, preserve captions and warn about unavailable images.

## Foglio 1.0.8

- Match Markdown and HTML tables to the page with plain headers, subtle horizontal rules and top-aligned cells. Show the column divider on resize.

## Foglio 1.0.7

- Inspect and copy the Markdown reference from the preview.
- Add an optional Markdown caption and set a proportional width per occurrence.
- Insert local PDF links, preview the first page with bundled PDF.js and open the full file in the associated application.

## Foglio 1.0.6

- Use the native caret in Markdown and keep ProseMirror selections hidden when requested.
- Keep the insertion point or selected text active when clicking the theme and page width buttons.
- Preserve the spacing in unchanged Markdown tables when editing other paragraphs.

## Foglio 1.0.5

- Size columns to fit their content. Drag a divider for manual widths or double-click it to restore automatic sizing.
- Toggle between the standard page and full width with the new toolbar button. Remember the choice in VS Code.
- Recognize short GFM delimiters so narrow IDs do not shift stored widths to the following table.

## Foglio 1.0.4

- Refine Markdown and HTML tables with compact rows, tinted headers, tabular figures and subtle row highlights. Show column guides on hover in editable tables.
- Ignore a delayed table selection if the document has changed since the click.

## Foglio 1.0.3

- Align bullets, numbers and checkboxes with the first line of each list item and increase their contrast in both themes.
- Use progressively smaller headings from H1 to H6 in the editor.

## Foglio 1.0.2

- Open local image files from their previews with the Draw.io arrow. Show the filename in the tooltip.
- Keep the action in view while scrolling large images.

## Foglio 1.0.1

- Render linked Draw.io files locally with the viewer from Draw.io Integration. Keep Desktop export as a fallback.
- Load SVGs independently and refresh images on save, external file replacement and return to the Markdown tab.

## Foglio 1.0.0

- Added Page view and a persistent light or dark theme switch.
- Added links to local Draw.io diagrams with previews that refresh on save.
- Open Foglio from the book icon in a Markdown tab.

## MarkCanvas 0.0.1

- Initial public preview of the MarkCanvas custom editor for Markdown.
- Added rendered Markdown editing with Mermaid preview support.
- Added draw.io SVG detection and file-open integration.
- Added VSIX packaging and VS Code Marketplace publishing configuration.
