import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from '../types';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { Node } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';

// The same file can appear at several positions with different settings.
type Anchor = { view: EditorView; end: () => number | undefined };
const anchors = new WeakMap<HTMLImageElement, Anchor>();
const marker = /^<!--foglio width=(auto|[1-9]\d|100)( caption)?-->$/;

// A blank line puts the width comment in a separate paragraph. Only pair
// consecutive sibling blocks containing exactly one attachment and its width.
export function separateWidth(attachment: Node | null, paragraph: Node | null) {
  if (paragraph?.type.name !== 'paragraph' || paragraph.childCount !== 1 ||
      attachment?.type.name !== 'paragraph') return;
  const comment = paragraph.firstChild!;
  const match = comment.type.name === 'html' && marker.exec(comment.attrs.value);
  if (!match || match[2]) return;
  if (attachment.childCount === 1 && attachment.firstChild?.type.name === 'image') return comment;
  const link = attachment.firstChild?.marks.find(mark => mark.type.name === 'link');
  if (link && /\.(?:(drawio|dio)(\.(svg|png))?|pdf)([?#]|$)/i.test(link.attrs.href)
      && attachment.content.content.every(part => part.isText && link.isInSet(part.marks))) return comment;
}

export function bindMedia(image: HTMLImageElement, view: EditorView, end: Anchor['end']) {
  anchors.set(image, { view, end });
}

export function readMedia(image: HTMLImageElement) {
  const anchor = anchors.get(image);
  if (!anchor || !image.isConnected) return;
  const from = anchor.end();
  if (from === undefined) return;
  const { view } = anchor;
  const { doc } = view.state;
  const pos = doc.resolve(from);
  const previous = pos.nodeBefore;
  const source = previous?.type.name === 'image' ? previous.attrs.src
    : previous?.marks.find(mark => mark.type.name === 'link')?.attrs.href;
  if (typeof source !== 'string' || !source || source.startsWith('data:')) return;
  const separate = pos.depth && pos.parentOffset === pos.parent.content.size
    ? separateWidth(pos.parent,doc.nodeAt(pos.after())) : undefined;
  const node = separate ?? doc.nodeAt(from);
  const match = node?.type.name === 'html' && marker.exec(node.attrs.value);
  let caption = '';
  let width = 0;
  let to = from;
  if (match) {
    width = Number(match[1]) || 0;
    if (!separate) to++;
    if (match[2] && doc.nodeAt(to)?.type.name === 'hardbreak') {
      const text = doc.nodeAt(to + 1);
      if (text?.isText && text.marks.some(mark => mark.type.name === 'emphasis')) {
        caption = text.textContent;
        to += 1 + text.nodeSize;
      }
    }
  }
  return { view, from, to, separate, caption, width, source };
}

export function applyWidth(image: HTMLImageElement, width: number) {
  image.style.width = width ? width + '%' : '';
  image.style.height = 'auto';
}

export function prepareMedia(image: HTMLImageElement) {
  const info = readMedia(image);
  if (!info) return false;
  if (!image.dataset.adjusting) applyWidth(image, info.width);
  return true;
}

type Media = NonNullable<ReturnType<typeof readMedia>>;
type SourceResult = Extract<ExtensionToWebviewMessage, {type: 'mediaSourceResult'}>;
let nextId = 0;
const pending = new Map<number, (result: SourceResult) => void>();
export function resolveMediaSource(result: SourceResult) {
  pending.get(result.id)?.(result);
  pending.delete(result.id);
}

function metadata(width: number, caption: string) {
  return '<!--foglio width=' + (width || 'auto') + (caption ? ' caption' : '') + '-->';
}

function changeSeparateWidth(tr: Transaction, media: Media, width: number) {
  const paragraph = media.from + 1;
  if (width) tr.setNodeMarkup(paragraph + 1, undefined, {value:metadata(width,'')});
  else tr.delete(paragraph, paragraph + tr.doc.nodeAt(paragraph)!.nodeSize);
}

export function setMediaWidth(image: HTMLImageElement, width: number, commit: () => void) {
  const current = readMedia(image);
  if (!current || current.width === width) return;
  const { view, from, to, caption } = current;
  // Change only the comment. The original caption and its marks survive the drag.
  const tr = view.state.tr;
  const end = from + Number(to !== from);
  if (current.separate) changeSeparateWidth(tr,current,width);
  else if (width || caption) {
    tr.replaceWith(from, end, view.state.schema.nodes.html.create({value: metadata(width, caption)}));
  } else tr.delete(from, end);
  view.dispatch(tr);
  commit();
}

function updateMedia(media: Media, source: string, width: number, caption: string) {
  const {view, from, to} = media;
  const {schema, tr, doc} = view.state;
  if (media.separate && !caption && width !== media.width) {
    changeSeparateWidth(tr,media,width);
  } else if (width !== media.width || caption !== media.caption) {
    // Captions use the existing inline marker and hard break.
    if (media.separate) changeSeparateWidth(tr,media,0);
    const nodes: Node[] = [];
    if (width || caption) nodes.push(schema.nodes.html.create({value: metadata(width,caption)}));
    if (caption) nodes.push(schema.nodes.hardbreak.create(), schema.text(caption, [schema.marks.emphasis.create()]));
    tr.replaceWith(from, to, nodes);
  }
  // Apply edits from right to left so the old document positions stay valid.
  if (source !== media.source) {
    const pos = doc.resolve(from);
    const previous = pos.nodeBefore!;
    if (previous.type.name === 'image') {
      tr.setNodeMarkup(from - previous.nodeSize, undefined, {...previous.attrs, src: source}, previous.marks);
    } else {
      const link = previous.marks.find(mark => mark.type.name === 'link')!;
      let start = from;
      for (let i = pos.index() - 1; i >= 0; i--) {
        const part = pos.parent.child(i);
        if (!link.isInSet(part.marks)) break;
        start -= part.nodeSize;
      }
      if (/\.(?:(drawio|dio)(\.(svg|png))?|pdf)([?#]|$)/i.test(source) && !/^https?:/i.test(source)) {
        tr.removeMark(start, from, link);
        tr.addMark(start, from, link.type.create({...link.attrs, href:source}));
      } else {
        tr.replaceWith(start, from, schema.nodes.image.create({
          src:source, alt:doc.textBetween(start,from), title:link.attrs.title,
        }));
      }
    }
  }
  if (!tr.docChanged) return false;
  view.dispatch(tr);
  return true;
}

export function editMedia(image: HTMLImageElement, source: string, button: HTMLElement,
  sync: () => void, commit: () => void, post: (message: WebviewToExtensionMessage) => void) {
  const original = readMedia(image);
  if (!original) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'foglio-media';
  dialog.setAttribute('aria-label', 'Attachment details');
  dialog.innerHTML = [
    '<form><div class="media-row"><label for="media-src">Source</label><span role="status"></span></div>',
    '<div class="media-row"><input aria-required="true" spellcheck="false" id="media-src"><button type="button" class="browse" aria-label="Choose file" title="Choose file">',
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 19V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v3H6l-3 8h16l3-8h-2"/></svg></button><button type="button" class="copy" aria-label="Copy source" title="Copy source">',
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4Q16 3 14 3H5Q3 3 3 5V14Q3 16 5 16"/></svg></button></div>',
    '<label for="media-caption">Caption</label><input autofocus id="media-caption" placeholder="Optional">',
    '<div class="media-row"><label for="media-size">Width</label><output for="media-size"></output></div>',
    '<div class="media-row"><input type="range" min="10" max="100" step="1" id="media-size"><button type="button" class="auto">Auto</button></div>',
    '<footer><button type="button" class="cancel">Cancel</button><button type="submit">Apply</button></footer></form>',
  ].join('');
  const input = (id: string) => dialog.querySelector<HTMLInputElement>('#media-' + id)!;
  const reference = input('src');
  reference.value = source;
  reference.title = source;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const browse = dialog.querySelector<HTMLButtonElement>('.browse')!;
  const form = dialog.querySelector('form')!;
  let requestId = 0;
  form.addEventListener('submit', event => {
    if (event.submitter) delete form.dataset.save;
  });
  function requestSource(value: string | undefined, receive: (result: string) => void) {
    pending.delete(requestId);
    requestId = ++nextId;
    status.textContent = '';
    pending.set(requestId, result => {
      if (!dialog.open) return;
      if (result.error) status.textContent = result.error;
      else if (result.source) receive(result.source);
    });
    post({type:'mediaSource',id: requestId,source:value});
  }
  reference.oninput = () => {
    pending.delete(requestId);
    status.textContent = '';
    reference.title = reference.value;
  };
  browse.onclick = () => requestSource(undefined, selected => {
    reference.title = reference.value = selected;
    reference.focus();
    reference.select();
  });
  dialog.querySelector<HTMLButtonElement>('.copy')!.onclick = () => {
    reference.select();
    status.textContent = document.execCommand('copy') ? 'Copied' : 'Press ⌘C or Ctrl+C';
  };
  const caption = input('caption');
  caption.value = original.caption;
  const slider = input('size');
  let width = original.width;
  image.dataset.adjusting = 'true';
  const preview = (value: number) => {
    width = value;
    applyWidth(image, width);
    slider.value = String(width || image.offsetWidth * 100 / (image.parentElement?.clientWidth || 1));
    const label = width ? width + '%' : 'Automatic';
    dialog.querySelector('output')!.value = label;
    slider.setAttribute('aria-valuetext', label);
    dialog.querySelector('.auto')!.setAttribute('aria-pressed', String(!width));
    sync();
  };
  preview(width);
  slider.oninput = () => preview(slider.valueAsNumber);
  dialog.querySelector<HTMLButtonElement>('.auto')!.onclick = () => preview(0);
  const close = () => {
    pending.delete(requestId);
    dialog.close();
    delete image.dataset.adjusting;
    prepareMedia(image);
    sync();
    dialog.remove();
  };
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick = close;
  dialog.oncancel = event => {
    event.preventDefault();
    close();
  };
  function apply(value: string) {
    const current = readMedia(image);
    if (!current || current.source !== source || current.caption !== original?.caption || current.width !== original.width) {
      status.textContent = 'The attachment changed. Reopen its details.';
      return;
    }
    if (updateMedia(current, value, width, caption.value.trim())) commit();
    if (form.dataset.save) form.dispatchEvent(new Event('mediaApplied'));
    close();
  }
  form.onsubmit = event => {
    event.preventDefault();
    const value = reference.value.trim();
    if (value === source) return apply(value);
    const remote = /^https?:\/\//i.test(value);
    if (!value || /[<>\r\n]/.test(value) || (!remote && (/^[a-z]+:/i.test(value) ||
        !/\.(?:avif|bmp|gif|ico|apng|jpe?g|png|svg|webp|drawio|dio|xml|pdf)(?:[?#]|$)/i.test(value)))) {
      status.textContent = 'Choose an image, a diagram or a PDF.';
      return;
    }
    if (remote) {
      if (!/^https:/i.test(value)) {
        status.textContent = 'Use an HTTPS URL for remote images.';
        return;
      }
      try { new URL(value); } catch { status.textContent = 'Invalid URL.'; return; }
      if (/\.(?:drawio|dio|xml|pdf)(?:[?#]|$)/i.test(value)) {
        status.textContent = 'Choose a local file for diagrams and PDFs.';
        return;
      }
      apply(value);
    } else requestSource(value, apply);
  };
  const anchor = button.getBoundingClientRect();
  document.body.append(dialog);
  dialog.showModal();
  const bounds = image.getBoundingClientRect();
  // Leave the entire preview visible while dragging when the expanded image fits.
  const expandedBottom = bounds.top + (image.parentElement?.clientWidth || bounds.width)
    * image.naturalHeight / image.naturalWidth;
  const below = Math.max(bounds.bottom, expandedBottom) + 10;
  const top = below + dialog.offsetHeight + 8 < innerHeight ? below : anchor.bottom + 8;
  dialog.style.top = Math.max(8, top + dialog.offsetHeight + 8 < innerHeight ? top :
    Math.min(innerHeight - dialog.offsetHeight - 8, anchor.top - dialog.offsetHeight - 8)) + 'px';
  dialog.style.left = Math.max(8, Math.min(innerWidth - dialog.offsetWidth - 8, anchor.right - dialog.offsetWidth + 32)) + 'px';
}
