import { Fragment, type Node, type ResolvedPos, type Schema } from '@milkdown/kit/prose/model';
import { EditorState, TextSelection } from '@milkdown/kit/prose/state';
import { liftListItem } from '@milkdown/kit/prose/schema-list';
import { liftTarget } from '@milkdown/kit/prose/transform';
import type { EditorView } from '@milkdown/kit/prose/view';

export type BlockStyle = 'paragraph' | 'bullet_list' | 'ordered_list' | 'task_list' | 'blockquote' | `h${number}`;

export function styleAt(pos: ResolvedPos) {
  const block = pos.parent;
  if (block.type.name === 'heading') return 'h' + block.attrs.level;
  if (pos.depth === 1) return 'paragraph';
  const wrapper = pos.node(-1);
  if (wrapper.type.name === 'list_item') {
    return wrapper.attrs.checked == null ? pos.node(-2).type.name : 'task_list';
  }
  return wrapper.type.name;
}

export function textTarget(view: EditorView, element?: HTMLElement) {
  const {doc, selection} = view.state;
  const point = element ? doc.resolve(view.posAtDOM(element, 0)) : selection.$from;
  if (!point.parent.isTextblock) return;
  const start = point.start(), end = point.end();
  const useSelection = selection instanceof TextSelection && selection.from <= end && selection.to >= start;
  return useSelection ? readRange(doc,selection.from,selection.to,selection.head) : readRange(doc,start,end,end);
}

function readRange(doc: Node, from: number, to: number, caret: number) {
  const positions: ResolvedPos[] = [];
  let valid = true;
  doc.nodesBetween(from, to, (node,pos) => {
    if (node.type.name === 'heading' || node.type.name === 'paragraph') {
      positions.push(doc.resolve(pos + 1));
      return false;
    }
    // Never flatten a table, code block, diagram or divider into a text style.
    if (!['bullet_list','ordered_list','list_item','blockquote'].includes(node.type.name)) {
      valid = false;
      return false;
    }
    return true;
  });
  if (!valid || !positions.length) return;
  const style = styleAt(positions[0]);
  return {
    doc, positions, style: positions.every(p => styleAt(p) === style) ? style : 'mixed',
    caret,
  };
}

export type TextTarget = NonNullable<ReturnType<typeof textTarget>>;

// Build the same structure for insertion and conversion. Retain the inline nodes
// rather than serializing links, emphasis and attachments through plain text.
export function styledBlocks(schema: Schema, style: BlockStyle, positions: ResolvedPos[] = []): Node[] {
  const {paragraph, heading, blockquote, ordered_list, bullet_list, list_item} = schema.nodes;
  const content = positions.length ? positions.map(p => p.parent.content) : [Fragment.empty];
  if (style.startsWith('h')) {
    return content.map((inline,i) => heading.create({
      level: Number(style.slice(1)), id: positions[i]?.parent.attrs.id,
    },inline));
  }
  const paragraphs = content.map(inline => paragraph.create(null,inline));
  if (style === 'paragraph') return paragraphs;
  if (style === 'blockquote') return [blockquote.create(null,paragraphs)];
  const ordered = style === 'ordered_list';
  const items = paragraphs.map((p,i) => list_item.create({
    label: ordered ? (i + 1) + '.' : '•', listType: ordered ? 'ordered' : 'bullet',
    checked: style === 'task_list' ? (positions[i]?.node(-1).attrs.checked ?? false) : null,
  }, p));
  return [(ordered ? ordered_list : bullet_list).create(null,items)];
}

// Apply the structural changes together, so one Undo restores the original blocks.
export function changeStyle(view: EditorView, target: TextTarget, style: BlockStyle, mark?: () => void) {
  if (!view.editable || view.state.doc !== target.doc) return;
  if (style === target.style) {
    view.focus();
    return target;
  }
  const {positions} = target;
  const {schema, tr} = view.state;
  const {list_item} = schema.nodes;
  // Lift only the specified items, leaving neighboring list items and quotes intact.
  for (const point of [...positions].reverse()) {
    let pos = tr.doc.resolve(tr.mapping.map(point.pos));
    while (pos.depth > 1) {
      if (pos.node(-1).type === list_item) {
        const state = EditorState.create({doc: tr.doc, selection: TextSelection.create(tr.doc, pos.pos)});
        if (!liftListItem(list_item)(state, lifted => lifted.steps.forEach(step => tr.step(step)))) return;
      } else {
        const range = pos.blockRange();
        const depth = range && liftTarget(range);
        if (!range || depth == null) return;
        tr.lift(range, depth);
      }
      const next = tr.doc.resolve(tr.mapping.map(point.pos));
      if (next.depth >= pos.depth) return;
      pos = next;
    }
  }

  const blocks = positions.map(p => tr.doc.resolve(tr.mapping.map(p.pos)));
  const from = blocks[0].before(), to = blocks[blocks.length - 1].after();
  if (blocks.some((p,i) => i > 0 && blocks[i-1].after() !== p.before())) return;
  const replacement = styledBlocks(schema, style, positions);
  tr.replaceWith(from, to, replacement);
  const last = positions[positions.length - 1];
  const offset = Math.min(last.parent.content.size, Math.max(0, target.caret - last.pos));
  const end = from + Fragment.from(replacement).size;
  const cursor = TextSelection.findFrom(tr.doc.resolve(end), -1, true);
  // Keep the range selected while changing multiple paragraphs.
  const first = positions.length > 1 ? TextSelection.findFrom(tr.doc.resolve(from), 1, true) : null;
  if (cursor && first) tr.setSelection(TextSelection.create(tr.doc, first.from, cursor.to));
  else if (cursor) tr.setSelection(TextSelection.create(tr.doc, cursor.$head.start() + offset));
  mark?.();
  view.dispatch(tr.scrollIntoView());
  view.focus();
  // Return fresh positions for the margin control after replacing the nodes.
  return readRange(view.state.doc, from, end, view.state.selection.head);
}
