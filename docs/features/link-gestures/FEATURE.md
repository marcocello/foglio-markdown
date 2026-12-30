# Inspect, edit and follow links

- G1. Keep links, attachment filenames, HTML anchors and formatted text unchanged when the pointer moves over them. A click reveals the source for that occurrence, including the original title and delimiters.
- G2. While editing a link, Cmd+A or Ctrl+A selects only its source. Preserve edits to table links, including when switching between links in the same cell. Save incomplete Markdown links, plain replacements and deletions as typed. Escape cancels an unsaved draft. Inspecting a link leaves the document unchanged.
- G3. Use the editor's open-link modifier to follow a link without entering edit mode. Navigate to headings and HTML targets in the current document. Open local files and approved attachments with their usual handlers. Respect access checks, block unsafe schemes and report missing destinations.

- G4. Apply source inspection and inline editing to empty HTML anchors, bold, emphasis, strikethrough and inline code. A link takes precedence over formatting inside its label. Keep normal text selection, literal code blocks and attachment resizing intact. This replaces the read-only click behavior in A2.
