# Foglio Markdown for VS Code

Foglio is a **visual Markdown editor (WYSIWYG)** for VS Code with **live draw.io diagrams** and a **light theme** that works independently of your code editor.

- **Edit the page you’d normally preview.** Click a heading, type in a table cell or select a word to make it bold. You edit the rendered Markdown in one tab and save a plain `.md` file.
- **Save in draw.io and see the change in Markdown.** Link the original `.drawio` file. Foglio refreshes the diagram in place whenever you save it. No image exports or manual reloads.
- **Keep your code dark and your documents light.** Foglio opens on a light page by default, even when VS Code uses a dark theme. Switch the page to dark mode with one click.

## Get started

1. Open a `.md` or `.markdown` file in VS Code.
2. Click the **purple F** in the editor toolbar, or choose **Reopen Editor With… → Foglio**.
3. Edit the page and press **Cmd+S** on macOS or **Ctrl+S** on Windows and Linux.

Foglio leaves your default Markdown editor unchanged.

## Use draw.io diagrams in Markdown

Install [Draw.io Integration](https://marketplace.visualstudio.com/items?itemName=hediet.vscode-drawio) to preview and edit diagrams inside VS Code. Open a trusted workspace and save a diagram as `workflow.drawio` beside your Markdown file.

In the Markdown source, put this link on its own line with a blank line above and below it.

```markdown
[Workflow](workflow.drawio)
```

Foglio shows the first page of the diagram right in your document. Click the arrow on the preview to open the original in draw.io. Change a label from **Draft** to **Approved** and save the diagram. You’ll see **Approved** in Foglio. The Markdown link stays the same.

You can also insert the diagram from Foglio. Click **+** on a blank line and choose **Image or attachment**.

If the VS Code viewer is unavailable, Foglio can use [draw.io Desktop](https://www.drawio.com/) to generate previews. This can take a few seconds per file. For readers that only display images, use `.drawio.svg` or `.drawio.png`.

## Reading and editing

Select text to show bold, italic, strikethrough, code, inline math and link actions.

Hover over a block and click its margin icon. The icon shows the current style, such as **¶**, **H1** or a list symbol. Choose a style to change the text in place. Select several paragraphs first to style them together. The menu stays open so you can try another style on the same text.

On a blank line, use **+** in the margin to start a new block. The same menu lets you insert images, draw.io diagrams, PDFs, tables, code, math and dividers. To add a link as a separate paragraph, select **Link**, type `[Text](URL)` and press **Enter**. Objects use the blank line or go below the current block. Press **Esc** or click outside to dismiss the menu.

- **Font and size.** Open **Aa** and choose **System**, **Serif** or **Monospace**. The size ranges from 12 to 24 px. Reset restores the system font at 16 px. Foglio keeps the size and category in your VS Code profile. The exact face depends on macOS, Windows or Linux. Reading preferences leave the Markdown unchanged.
- **Page width.** By default, Foglio centers the text in a column up to 900 pixels wide, like VS Code's Markdown Editor. Click the outward arrows to use the full editor width. Click the inward arrows to return to the centered page. The change applies to open Foglio tabs and new documents. Like the theme, `foglio.pageWidth` uses your VS Code profile unless you have a workspace override. Choose `standard` or `full` in Settings. If VS Code has not registered the setting yet, Foglio saves the width in your profile and transfers it to Settings on a later launch.
- **Theme.** Click the moon or sun to switch between light and dark. When VS Code is dark, Foglio uses its editor colors in dark mode. Set `foglio.previewTheme` to `system` to follow VS Code.
- **Table width.** Tables use 100% of the text area by default and stay centered when resized. Drag the left edge, right edge or any corner of a Markdown or standalone HTML table to set its width from 40% to 100%. The handles appear while dragging or using the keyboard. Double-click either edge or any corner to reset. With the grip focused, use the arrow keys for 5% steps, Shift and an arrow for 1%, or Enter to reset.
- **Column width.** Columns fit their content automatically. Drag an inner divider to adjust individual columns. Double-click a divider to restore automatic sizing for that table.

Foglio remembers the overall width by file and table position in the current VS Code workspace. Resizing the whole table leaves the Markdown unchanged. The chosen width also applies to PDF and HTML exports. If you reorder tables, check their widths again.

When you save a manual column adjustment, Foglio records the proportions in the dashes of the Markdown table separator. It remembers which tables you adjusted in the current workspace. Moving the file, reordering tables, or editing the dashes elsewhere may require you to adjust the columns again. Returning to automatic sizing leaves the file unchanged.

## Find and replace

Click the magnifying glass or press **Cmd+F** on macOS or **Ctrl+F** on Windows and Linux. Select a word first to use it as the query. Foglio searches the entire Markdown file, including link destinations, anchors, table cells and formatting characters. The panel shows the matching source line and line number. Visible matches also appear highlighted in the page.

Use **Enter** and **Shift+Enter** to move between matches. Use **Aa** to match case, **ab** to match whole words or `.*` for regular expressions. With regular expressions enabled, use `$1`, `$2` and so on in the replacement to reuse captured text.

Expand the chevron or press **Option+Cmd+F** on macOS or **Ctrl+H** on Windows and Linux. Check the source line before choosing **Replace** or **Replace all**. An empty replacement deletes the matched text. Press **Esc** to return to the page. You can undo a batch in one step. Save as usual with **Cmd+S** or **Ctrl+S**.

## Inspect, edit and follow links

Click a link, a filename in a preview header, an HTML anchor or formatted text to edit the source directly in the line. This also works inside table cells and headers. Foglio highlights the syntax and places the caret where you clicked, even inside a formatted link label. This works with bold, italic, strikethrough and inline code. A link takes priority over formatting in its label.

- The source stays open when you move the pointer or shift keyboard focus. After a short pause, Foglio updates the VS Code document. The tab shows the unsaved indicator until you save. **File > Save** and Auto Save work while the source stays open.
- Click elsewhere or press **Enter** to return to the preview. **Cmd+S** or **Ctrl+S** applies the edit and saves immediately. **Esc** cancels unsaved changes in the field. If VS Code already received the edit, the tab can still show the unsaved indicator after you cancel.
- Inside the source, **Cmd+A** or **Ctrl+A** selects only that field. You can replace a Markdown link with plain text, delete it or save it with incomplete syntax. Foglio keeps the text you typed.
- To follow a link, hold **Cmd** on macOS or **Ctrl** on Windows and Linux while you click. If you use that key for multiple cursors, hold **Option** or **Alt** instead.
- A link such as `[Plan](#piano)` jumps to the matching heading or HTML anchor. Empty targets such as `<a id="piano"></a>`, `<a name="piano"></a>` and `<span id="piano"></span>` appear as compact labels. Editing a target changes that target only.

## Add images, diagrams, and PDFs

Choose **Image or attachment** in the margin menu to select a local file. Click the arrow on a preview to open the original. Save a change to the original file and Foglio refreshes the preview in the open document.

| Content | Markdown example | What you see |
| --- | --- | --- |
| Image | `![Overview](overview.svg)` | The image, with controls to resize it or add a caption |
| draw.io diagram | `[Workflow](<review process.drawio>)` | The first page of the diagram |
| Embedded draw.io image | `![Workflow](workflow.drawio.png)` | An image that other Markdown readers can also display |
| Local PDF | `[Report](report.pdf)` or `![Report](report.pdf)` | The first page, with an arrow to open the full PDF in your default viewer |

Foglio loads HTTPS images and XML diagrams only in trusted workspaces. Remote images can reveal that you opened the document to the image host. When a reference points outside the note folder and workspace, Foglio asks before reading that file. Permission lasts until you close the editor. Selecting the file in the picker also grants access. HTML exports can still load remote HTTPS images when opened.

For **Mermaid**, use a fenced code block with the language set to `mermaid`.

### Inspect a preview

Draw.io, Mermaid, local PDFs and standalone SVG and PNG images share a preview header. Images within a sentence stay inline. Hover over the preview or tab to its controls. On touch screens the controls stay visible. The arrow opens the original local file.

- When a draw.io or PDF link occupies its own paragraph, click the filename in the header to edit the Markdown link. Links in sentences stay visible.
- Select **Expand** to inspect the preview in the editor. For a PDF, this shows the first page. Use the arrow to open the full document.
- Zoom with the wheel, **+** or **−**. Drag or use the arrow keys to pan. Click the percentage or press **0** to fit the preview. Press **Esc** to return. These controls leave the saved width unchanged.
- For draw.io, **Source** shows the original Markdown reference. For Mermaid, **Source** opens the code editor and **Copy** copies the diagram code.

### Resize a preview, add a caption or change the source

Hover over a preview and drag any edge or corner. Foglio shows the width as a percentage of the available space, from 10% to 100%, and keeps the aspect ratio. Release to apply or press **Esc** to cancel. Double-click an edge or corner to restore automatic sizing.

Double-click the preview itself or click the sliders next to the arrow. In **Attachment details**, edit **Caption**, adjust **Width** or change **Source**. Choose **Copy source** to copy the path or URL. Enter a relative path, choose a local file with the folder button, or enter an HTTPS image URL. Click **Apply** and save the Markdown file. Replacing a diagram or PDF link with an ordinary image switches the link to Markdown image syntax so the preview stays visible.

Each occurrence of a file can have its own width and caption. Foglio saves captions as italic Markdown text and stores the display settings in an HTML comment. A width comment such as `<!--foglio width=88-->` can also occupy a paragraph of its own immediately after a standalone attachment. To remove the settings, clear the caption, choose **Auto**, and apply the change. Images written as raw HTML keep their own dimensions.

## Export to PDF or HTML

Click **Export** (the download arrow at the top right). Choose a format and a destination. Foglio includes visible edits, even if you have yet to save the Markdown file. Use the notification to open the exported document.

- **PDF** uses a light A4 layout with selectable text. Foglio prints locally with Edge, Chrome, or Chromium in a temporary profile. On macOS, install the browser in Applications.
- **HTML** keeps the active Foglio colors and typography. The page declares English as its default language. Font availability depends on the device. Remote HTTPS images require an internet connection.

Both formats keep web and email links, links to headings, and HTML anchors such as `<a id="plan"></a>`. Click a link in the exported document to follow it. A missing internal destination leaves the label as plain text.

Foglio preserves relative file links, including fragments such as `notes.md#plan`. Save the export beside the Markdown file or keep the same folder structure when you share it. Some PDF readers block local links. The application that opens the other file controls navigation to its section.

Both formats use the text size you select in **Font and size**. This also applies when you print the exported HTML. Both formats embed local images, diagram previews, and the first page of each attached PDF. If a preview is unavailable, Foglio warns you before continuing. PDF export also warns you about remote images. You can cancel or continue with text in place of the missing images.

## Installation and language

To install a local package, run **Extensions: Install from VSIX…** in the Command Palette and select the VSIX file.

If you used the local build (`local.foglio-markdown`), disable it before enabling `marcocello.foglio-markdown`. Both versions register the same commands and editor. Your Markdown files need no conversion. Check your page width and manual column widths after switching because VS Code stores some preferences per extension.

Foglio uses English for its menus, messages and tooltips. VS Code controls the language of its own dialogs. Foglio preserves the language of your notes.

## Development

Use Node.js 22.22.2 or newer in the 22.x series, 24.15 or newer in the 24.x series, or 26.x. Run `npm ci`, `npm run typecheck` and `npm run build`. Press **F5** in VS Code to launch an Extension Development Host.

- `npm run test:roundtrip` checks that saving preserves Markdown.
- `npm run package:vsix` creates `dist/foglio.vsix`.
- `npm run release` runs local checks and creates the VSIX and source ZIP. It requires the `zip` and `unzip` commands. It does not publish anything.
- After packaging, run `npm run test:reading` to check the toolbar and fonts in a temporary VS Code desktop profile. Set `VSCODE_BIN` if VS Code is installed outside the default location.
- `npm run test:ui` checks the extension in temporary VS Code profiles on macOS with draw.io Desktop and Draw.io Integration installed.

## Credits and license

Foglio Markdown is an independent fork of [MarkCanvas 0.1.3](https://github.com/yatarousan0227/MarkCanvas/tree/b47003fc43414a4e2e8b610fc0b17177dcbbcd38). Marco Cello maintains the Foglio changes, including page controls, table layout, local previews and export.

The project uses the MIT License. See `LICENSE` for the copyright notices and terms. Third-party components retain their own licenses. The VSIX includes `dist/THIRD_PARTY_NOTICES.txt` with the license texts for bundled dependencies, including the KaTeX math fonts. Draw.io Integration and draw.io Desktop are optional and installed separately.
