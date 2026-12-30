import { changeStyle, styledBlocks, styleAt, textTarget, type BlockStyle, type TextTarget } from './block-style';
import { parseLink } from './link-source';
import { parserCtx } from '@milkdown/kit/core';
import type { Ctx } from '@milkdown/kit/ctx';
import { block } from '@milkdown/kit/plugin/block';
import type { Node } from '@milkdown/kit/prose/model';
import { Selection, type EditorState } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { codeBlockSchema, hrSchema, paragraphSchema } from '@milkdown/kit/preset/commonmark';
import { createTable } from '@milkdown/kit/preset/gfm';
import { bulletListIcon, codeBlockIcon, dividerIcon, imageIcon, linkIcon, mathIcon, orderedListIcon,
  quoteIcon, tableIcon, todoListIcon } from './icons';

interface Options {
  mark: () => void;
  pickFile: (finish: (markdown?: string) => void) => void;
}

// Replace Crepe's draggable handle while keeping its slash commands.
export function configureBlockInsert(options: Options) {
  return (ctx: Ctx) => ctx.set(block.key, {view: view => blockInsert(ctx, view, options)});
}

function blockInsert(ctx: Ctx, view: EditorView, options: Options) {
  const button = document.createElement('button');
  button.id = 'foglio-block-add';
  button.type = 'button';
  button.hidden = true;
  const menu = document.createElement('div');
  menu.id = 'foglio-block-menu';
  menu.className = 'foglio-popup';
  menu.popover = 'auto';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label','Styles and objects');
  button.popoverTargetElement = menu;
  document.body.append(button, menu);

  let anchor: HTMLElement | null = null;
  let text: TextTarget | undefined;
  let applying = false;
  const objects = document.createElement('div');
  objects.className = 'block-objects';
  const styleChoices = new Map<string,{choice: HTMLButtonElement, icon: string}>();
  const isOpen = () => menu.matches(':popover-open');
  function syncChoices() {
    label.textContent = text && text.positions.length > 1
      ? text.positions.length + ' blocks selected' : 'Text';
    for (const [style,{choice}] of styleChoices) {
      choice.setAttribute('aria-pressed',String(text?.style === style));
      choice.autofocus = (text?.style ?? 'paragraph') === style;
    }
  }

  // A style change can replace the DOM node behind the open menu. Rebind the
  // handle to the new block, keeping the menu itself at the pointer position.
  function apply(run: () => void) {
    applying = true;
    try {
      run();
    } finally {
      applying = false;
    }
  }

  function restyle(style: BlockStyle) {
    if (!text) return;
    const updated = changeStyle(view, text, style, options.mark);
    if (!updated) return;
    text = updated;
    const el = view.nodeDOM(updated.positions[0].before());
    if (el instanceof HTMLElement) show(el);
    syncChoices();
  }

  function insertAt(target: HTMLElement, node: Node) {
    if (view.isDestroyed || !view.editable || target.parentElement !== view.dom) return;
    const index = Array.prototype.indexOf.call(view.dom.childNodes, target);
    const pos = view.posAtDOM(view.dom, index);
    const previous = view.state.doc.nodeAt(pos);
    if (!previous || view.nodeDOM(pos) !== target) return;
    const end = pos + previous.nodeSize;
    const empty = previous.type === paragraphSchema.type(ctx) && previous.content.size === 0;
    const start = empty ? pos : end;
    const tr = view.state.tr.replaceWith(start, end, node);
    // Put the caret in the new text block, including the first table cell.
    const cursor = start + (node.isLeaf ? node.nodeSize : 1);
    tr.setSelection(Selection.near(tr.doc.resolve(cursor)));
    options.mark();
    apply(() => {
      view.dispatch(tr.scrollIntoView());
      view.focus();
    });
    if (!isOpen()) return;
    const inserted = view.nodeDOM(start);
    if (inserted instanceof HTMLElement) {
      const row = inserted.matches('ul,ol,blockquote') ? inserted.querySelector('p') : null;
      show(row ?? inserted);
      updateTarget();
    }
  }

  function section(title: string, parent: HTMLElement) {
    const label = document.createElement('div');
    label.className = 'block-label';
    label.textContent = title;
    parent.append(label);
    return label;
  }

  function item(label: string, icon: string, action?: BlockStyle | 'link' | (() => Node), parent = objects) {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.setAttribute('aria-label', label);
    choice.title = label;
    choice.innerHTML = icon;
    if (parent !== styles) choice.append(label);
    if (typeof action === 'string' && action !== 'link') styleChoices.set(action, {choice,icon});
    choice.onclick = () => {
      const target = anchor;
      if (!target) return;
      if (action === 'link') {
        link.hidden = !link.hidden;
        if (!link.hidden) {
          link.focus();
          link.select();
        }
        return;
      }
      link.hidden = true;
      if (text && typeof action === 'string') {
        apply(() => restyle(action));
        return;
      }
      const root = target.closest<HTMLElement>('.ProseMirror[contenteditable=true] > *');
      if (!root) return;
      if (action) {
        insertAt(root, typeof action === 'string' ? styledBlocks(view.state.schema, action)[0] : action());
        return;
      }
      // Wait for the picker before making any change, including an empty paragraph.
      options.pickFile(markdown => {
        if (!markdown) return;
        const node = ctx.get(parserCtx)(markdown)?.firstChild;
        if (node) insertAt(root, node);
      });
    };
    parent.append(choice);
  }

  const label = section('Text', menu);
  const styles = document.createElement('div');
  styles.className = 'block-styles';
  menu.append(styles);
  item('Paragraph', '¶', 'paragraph', styles);
  for (let level = 1; level <= 6; level++) {
    item('Heading ' + level, 'H' + level, ('h' + level) as BlockStyle, styles);
  }
  item('Bulleted list', bulletListIcon, 'bullet_list', menu);
  item('Numbered list', orderedListIcon, 'ordered_list', menu);
  item('Task list', todoListIcon, 'task_list', menu);
  item('Block quote', quoteIcon, 'blockquote', menu);
  menu.append(objects);
  section('Objects', objects);
  item('Image or attachment', imageIcon);
  item('Link', linkIcon, 'link');
  const link = document.createElement('input');
  link.hidden = true;
  link.setAttribute('aria-label', 'New Markdown link');
  link.placeholder = '[Text](URL)';
  link.spellcheck = false;
  link.oninput = () => link.removeAttribute('aria-invalid');
  link.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing || !anchor) return;
    event.preventDefault();
    const root = anchor.closest<HTMLElement>('.ProseMirror[contenteditable=true] > *');
    const content = parseLink(ctx.get(parserCtx), link.value.trim());
    if (!content || !root) {
      link.setAttribute('aria-invalid', 'true');
      return;
    }
    link.hidden = true;
    link.value = '';
    insertAt(root, paragraphSchema.type(ctx).create(null, content));
  };
  objects.append(link);
  item('Table', tableIcon, () => createTable(ctx, 3, 3));
  item('Code block', codeBlockIcon, () => codeBlockSchema.type(ctx).create());
  item('Math block', mathIcon, () => codeBlockSchema.type(ctx).create({language:'LaTeX'}));
  item('Divider', dividerIcon, () => hrSchema.type(ctx).create());

  function updateTarget() {
    text = anchor?.matches('p,h1,h2,h3,h4,h5,h6') ? textTarget(view, anchor) : undefined;
    syncChoices();
  }

  function showIcon(target: HTMLElement) {
    const pos = target.matches('p,h1,h2,h3,h4,h5,h6')
      ? view.state.doc.resolve(view.posAtDOM(target,0)) : undefined;
    const style = pos && styleAt(pos);
    const empty = style === 'paragraph' && !pos?.parent.content.size;
    const item = style ? styleChoices.get(style) : undefined;
    const name = empty ? 'Blank line' : item?.choice.title ?? 'Objects';
    button.innerHTML = empty ? '+' : item?.icon ?? '⋯';
    button.dataset.kind = empty ? 'empty' : style?.startsWith('h') ? 'heading' : style ?? 'other';
    button.title = name + ' · Styles and objects';
    button.setAttribute('aria-label', button.title);
  }

  function hide() {
    if (!anchor) return;
    menu.hidePopover();
    anchor = null;
    text = undefined;
    button.hidden = true;
  }
  function show(target: HTMLElement) {
    if (!view.editable || view.composing || !view.dom.contains(target)) return hide();
    const rect = target.getBoundingClientRect();
    const css = getComputedStyle(target);
    const y = rect.top + parseFloat(css.paddingTop) + Math.min(rect.height, parseFloat(css.lineHeight) || 26) / 2;
    anchor = target;
    showIcon(target);
    if (y < 43 || y > innerHeight) {
      button.hidden = true;
      return;
    }
    const root = target.closest<HTMLElement>('.ProseMirror[contenteditable=true] > *')!;
    button.style.left = Math.max(1, root.getBoundingClientRect().left - 29) + 'px';
    button.style.top = (y - 12) + 'px';
    button.hidden = false;
  }
  const events = new AbortController();
  const {signal} = events;
  // Keep the keyboard insertion point available across the editor margin.
  function leaveBlock() {
    const {selection} = view.state;
    if (anchor && button.dataset.kind === 'empty' && selection.empty &&
        selection.$from.depth === 1 && view.nodeDOM(selection.$from.before()) === anchor) return;
    hide();
  }
  document.addEventListener('pointermove', event => {
    if (isOpen() || button.contains(event.target as Element)) return;
    if (event.buttons) return hide();
    if (!(event.target instanceof Element) || !view.dom.contains(event.target)) return leaveBlock();
    let el = event.target;
    if (anchor && !button.hidden) {
      const rect = button.getBoundingClientRect();
      if (event.clientX >= rect.left && event.clientX <= rect.right + 6 &&
          event.clientY >= rect.top && event.clientY <= rect.bottom) return;
    }
    if (el === view.dom) {
      // The pointer can cross the left padding on its way from text to +.
      const rect = view.dom.getBoundingClientRect();
      el = document.elementFromPoint(rect.left + rect.width / 2, event.clientY) ?? el;
    }
    const root = el.closest<HTMLElement>('.ProseMirror[contenteditable=true] > *');
    if (!root) return leaveBlock();
    let target = root;
    if (root.matches('ul,ol,blockquote')) {
      // Crossing the bullet or quote border must not switch to the whole list.
      const line = document.elementFromPoint(root.getBoundingClientRect().right - 6, event.clientY);
      const paragraph = el.closest<HTMLElement>('p,h1,h2,h3,h4,h5,h6')
        ?? line?.closest<HTMLElement>('p,h1,h2,h3,h4,h5,h6')
        ?? el.closest('li')?.querySelector<HTMLElement>('p');
      if (paragraph && root.contains(paragraph)) target = paragraph;
    }
    if (anchor !== target) show(target);
  }, {signal});
  view.dom.addEventListener('keydown', event => {
    if (!event.metaKey && !event.ctrlKey && !event.altKey) hide();
  }, {signal, capture:true});
  document.documentElement.addEventListener('pointerleave', () => {
    if (!isOpen()) leaveBlock();
  }, {signal});
  window.addEventListener('resize', hide, {signal});
  // A width change in another tab can move the text without resizing the window.
  const pageWidth = new MutationObserver(() => {
    if (anchor) show(anchor);
  });
  pageWidth.observe(document.body, {attributes:true, attributeFilter:['data-wide-page']});
  window.addEventListener('scroll', () => {
    if (anchor && (isOpen() || button.dataset.kind === 'empty')) show(anchor);
    else hide();
  }, {signal});
  button.onmousedown = e => e.preventDefault();
  menu.onbeforetoggle = event => {
    if (event.newState !== 'open') return;
    link.hidden = true;
    link.value = '';
    link.removeAttribute('aria-invalid');
    const rect = button.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(rect.right + 4, innerWidth - 238)) + 'px';
    updateTarget();
    const last = text?.positions.at(-1);
    const bottom = last && view.nodeDOM(last.before());
    const below = bottom instanceof HTMLElement ? bottom.getBoundingClientRect().bottom + 4 : rect.bottom + 6;
    menu.style.top = Math.max(6, Math.min(below, innerHeight - 436)) + 'px';
  };
  menu.onkeydown = event => {
    if (event.target === link || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(menu.querySelectorAll('button')).filter(item => item.offsetWidth);
    const i = items.findIndex(el => el === document.activeElement);
    items[(i + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  };
  return {
    update(_: EditorView, previous: EditorState) {
      if (applying) return;
      const {selection, doc} = view.state;
      if (doc === previous.doc && (!anchor || anchor.isConnected)) return;
      if (anchor) hide();
      const {$from} = selection;
      if (selection.empty && $from.depth === 1 && !$from.parent.content.size &&
          $from.parent.type === paragraphSchema.type(ctx)) {
        const empty = view.nodeDOM($from.before());
        if (empty instanceof HTMLElement) show(empty);
      }
    },
    destroy() {
      pageWidth.disconnect();
      events.abort();
      button.remove();
      menu.remove();
    },
  };
}
