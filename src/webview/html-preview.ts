import DOMPurify from 'dompurify';
import { isDocumentLink } from '../types';
import type { ResourceDescriptor } from '../types';

const BLOCK_TAG_NAMES = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);

type HtmlPreviewOptions = {
  resourceCache: Map<string, ResourceDescriptor>;
  resolvedResourceCache: Map<string, ResourceDescriptor>;
};

// Keep document content separate from editor IDs, CSS classes and data attributes.
function sanitizeHtmlFragment(html: string, resolve: (value: string) => string | null) {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT:true,
    ALLOW_DATA_ATTR:false,
    ALLOWED_TAGS:[...BLOCK_TAG_NAMES, 'a','abbr','b','bdi','bdo','br','cite','code','col','colgroup',
      'dd','del','dfn','dt','em','i','img','ins','kbd','li','mark','picture','q','rp','rt','ruby',
      's','samp','small','source','span','strong','sub','sup','time','u','var','wbr','caption'],
    ALLOWED_ATTR:['href','src','title','alt','width','height','align','colspan','rowspan','scope','lang',
      'dir','start','reversed','span','open','type'],
    FORBID_ATTR:['srcset','style','class','id','name','ping','target','autofocus','is','popover','slot'],
  }) ?? document.createDocumentFragment();
  for (const link of Array.from(fragment.querySelectorAll('a[href]'))) {
    link.removeAttribute('title');
    const href = link.getAttribute('href')!.trim();
    if (!isDocumentLink(href)) link.removeAttribute('href');
    else link.setAttribute('rel','noopener noreferrer');
  }
  for (const element of Array.from(fragment.querySelectorAll('[src]'))) {
    const value = element.getAttribute('src')!.trim();
    const resolved = element.matches('img,source') ? resolve(value) : null;
    if (resolved) element.setAttribute('src', resolved);
    else element.removeAttribute('src');
  }
  return fragment;
}

function isBlockLike(fragment: DocumentFragment): boolean {
  const elementChildren = Array.from(fragment.childNodes).filter(
    (node): node is HTMLElement => node.nodeType === Node.ELEMENT_NODE,
  );

  if (elementChildren.some((element) => BLOCK_TAG_NAMES.has(element.tagName.toLowerCase()))) {
    return true;
  }

  return elementChildren.length > 1;
}

// Milkdown normally emits the opening and closing tags as separate inline atoms.
// Pair only empty targets. Never move document HTML or IDs onto editor controls.
export function emptyAnchor(node: HTMLElement, raw: string) {
  const open = /^<(a|span)\s+(id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))\s*(\/?)>/i.exec(raw);
  if (!open) return;
  const tag = open[1].toLowerCase();
  if (tag === 'span' && open[2].toLowerCase() !== 'id') return;
  const id = open[3] ?? open[4] ?? open[5];
  if (!id.trim()) return;
  const close = tag === 'a' ? /^\s*<\/a\s*>$/i : /^\s*<\/span\s*>$/i;
  const rest = raw.slice(open[0].length);
  if (open[6] ? !rest : close.test(rest)) return {id, html:raw};
  if (rest || open[6]) return;

  let next = node.nextSibling;
  let space = '';
  if (next?.nodeType === Node.TEXT_NODE && !next.textContent?.trim()) {
    space = next.textContent ?? '';
    next = next.nextSibling;
  }
  if (next?.nodeType !== Node.ELEMENT_NODE) return;
  const end = next as HTMLElement;
  const value = end.dataset.value;
  if (end.matches('span[data-type="html"]') && value && close.test(value)) {
    return {id, html:raw + space + value, end};
  }
}

function anchorButton(id: string, html: string) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'foglio-anchor';
  button.innerHTML = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"/><path d="M12 8v13M8 11h8M3 14c1 4 4 6 9 7 5-1 8-3 9-7M3 18v-4h4m10 0h4v4"/></svg>';
  const label = document.createElement('span');
  label.textContent = '#' + id;
  button.dataset.anchor = id;
  button.dataset.source = html;
  button.setAttribute('aria-label', 'Edit HTML for #' + id);
  button.append(label);
  button.onmousedown = event => event.stopPropagation();
  button.onkeydown = event => event.stopPropagation();
  return button;
}

const rendered = new WeakMap<HTMLElement, {raw: string; preview: HTMLElement}>();

export function renderHtmlPreviews(options: HtmlPreviewOptions): void {
  const htmlNodes = document.querySelectorAll<HTMLElement>('.milkdown .ProseMirror span[data-type="html"]');

  const resolveResourceUrl = (value: string): string | null => {
    const resource = options.resourceCache.get(value) ?? options.resolvedResourceCache.get(value);
    const resolved = resource?.resolved
      ?? resolveResourceWithSuffix(value, options);
    if (resolved) {
      return resolved;
    }

    if (/^data:image\//i.test(value)) {
      return value;
    }

    return null;
  };

  const closingTags = new Set<HTMLElement>();
  for (const node of Array.from(htmlNodes)) {
    const rawHtml = node.dataset.value ?? '';
    if (!rawHtml || rawHtml.startsWith('<!--foglio width=')) {
      continue;
    }

    const anchor = emptyAnchor(node, rawHtml);
    if (anchor?.end) closingTags.add(anchor.end);
    const closing = closingTags.has(node);
    const raw = closing ? '' : anchor?.html ?? rawHtml;
    const previous = rendered.get(node);
    if (previous?.raw === raw && previous.preview.parentElement === node && !/<(?:img|source)\b/i.test(rawHtml)) continue;
    if (anchor || closing) {
      const preview = anchor ? anchorButton(anchor.id, anchor.html) : document.createElement('span');
      preview.hidden = closing;
      node.replaceChildren(preview);
      rendered.set(node, {raw, preview});
      continue;
    }
    const fragment = sanitizeHtmlFragment(rawHtml, resolveResourceUrl);
    const preview = document.createElement('span');
    const blockLike = isBlockLike(fragment);
    preview.className = blockLike ? 'markcanvas-html-preview is-block' : 'markcanvas-html-preview';
    preview.contentEditable = 'false';
    preview.appendChild(fragment);
    if (preview.querySelector(':scope > table:only-child')) preview.classList.add('foglio-html-table');

    if (!preview.childNodes.length) {
      preview.textContent = rawHtml;
      preview.classList.add('is-fallback');
    }

    node.replaceChildren(preview);
    rendered.set(node, {raw: rawHtml, preview});
    node.classList.add('markcanvas-html-node');
    node.dataset.markcanvasHtmlRendered = 'true';
  }
}

function resolveResourceWithSuffix(value: string, options: HtmlPreviewOptions): string | null {
  const [path, suffix] = splitResourceReference(value);
  if (path === value) {
    return null;
  }

  const resolved = options.resourceCache.get(path)?.resolved
    ?? options.resolvedResourceCache.get(path)?.resolved;
  return resolved ? `${resolved}${suffix}` : null;
}

function splitResourceReference(value: string): [string, string] {
  const hashIndex = value.indexOf('#');
  const queryIndex = value.indexOf('?');
  const cutIndex = [hashIndex, queryIndex]
    .filter((index) => index >= 0)
    .reduce((min, index) => Math.min(min, index), value.length);

  return [value.slice(0, cutIndex), value.slice(cutIndex)];
}
