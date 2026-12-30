import { DOMSerializer } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { exportPolicy, isDocumentLink, isRelativeLink, type ExportFormat, type ExportRequest, type ResourceDescriptor } from '../types';
import { decodeFragment, headingTargets } from './fragments';
import { emptyAnchor } from './html-preview';
import { readerCss } from './export-style';
import { separateWidth } from './media';

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function prepareTables(main: HTMLElement, view: EditorView) {
  const originals = view.dom.querySelectorAll<HTMLTableElement>('table.children');
  main.querySelectorAll('table').forEach((table,index) => {
    const original = originals[index];
    if (original?.style.tableLayout === 'fixed') {
      const group = original.querySelector('colgroup');
      if (group) {
        table.prepend(group.cloneNode(true));
        table.style.tableLayout = 'fixed';
      }
    }
    const header = table.rows[0];
    if (header?.querySelector('th')) table.createTHead().append(header);
  });
}

// An inline HTML link can consist of two separate HTML atoms with ordinary
// Markdown between them. Only wrap the label with a sanitized opening tag.
function wrapLabel(node: HTMLElement, link: Element) {
  let end = node.nextSibling;
  while (end) {
    if (end instanceof Element) {
      if (end.matches('span[data-type=html]') && /^<\/a\s*>$/i.test(end.getAttribute('data-value') ?? '')) {
        while (node.nextSibling && node.nextSibling !== end) link.append(node.nextSibling);
        end.remove();
        return;
      }
      if (end.matches('a,span[data-type=html]') || end.querySelector('a')) return;
    }
    end = end.nextSibling;
  }
}

function prepareMarkup(main: HTMLElement) {
  const doc = main.ownerDocument;
  main.querySelectorAll<HTMLElement>('span[data-type=html]').forEach(node => {
    if (!node.parentNode) return;
    const value = node.dataset.value ?? '';
    const anchor = emptyAnchor(node,value);
    if (anchor) {
      const target = doc.createElement('span');
      target.id = anchor.id;
      anchor.end?.remove();
      node.replaceWith(target);
      return;
    }
    const marker = /^<!--foglio width=(auto|[1-9]\d|100)( caption)?-->$/.exec(value);
    if (marker) {
      const image = node.previousElementSibling;
      if (image?.tagName === 'IMG' && marker[1] !== 'auto') {
        (image as HTMLImageElement).style.width = marker[1] + '%';
      }
      const br = node.nextElementSibling;
      const caption = br?.nextElementSibling;
      if (marker[2] && br?.tagName === 'BR' && caption?.tagName === 'EM') {
        br.remove();
        caption.className = 'caption';
      }
      node.remove();
      return;
    }
    const safe = DOMPurify.sanitize(value, {
      RETURN_DOM_FRAGMENT:true, USE_PROFILES:{html:true}, ALLOW_DATA_ATTR:false,
      FORBID_TAGS:['style','form','input','button','select','textarea','video','audio','source','link','meta','base','template'],
      FORBID_ATTR:['srcset','style','class','ping','target','autofocus'],
    });
    if (!safe) {
      node.replaceWith(doc.createTextNode(value));
      return;
    }
    safe.querySelectorAll('[name]').forEach(el=>{
      if (el.matches('a') && !el.id) el.id = el.getAttribute('name')!;
      el.removeAttribute('name');
    });
    const opener = safe.firstElementChild;
    if (opener?.matches('a[href]') && /^<a\s+[^>]*>$/i.test(value)) wrapLabel(node,opener);
    if (node.parentElement?.tagName === 'P' && node.parentElement.childNodes.length === 1 &&
        safe.querySelector('table,div,figure,details,section,pre')) node.parentElement.replaceWith(safe);
    else node.replaceWith(safe);
  });
  main.querySelectorAll<HTMLElement>('span[data-type=math_inline],pre[data-language=latex]').forEach(node => {
    const span = doc.createElement('span');
    span.innerHTML = katex.renderToString(node.dataset.value ?? node.textContent ?? '', {
      output:'mathml', displayMode:node.tagName === 'PRE', throwOnError:false, trust:false,
    });
    node.replaceWith(span);
  });
}

function prepareLinks(main: HTMLElement, format: ExportFormat) {
  const targets = new Set<string>();
  const headings = new Map<string,string>();
  const relativeLinks: Record<string,string> = {};
  // Explicit anchors take priority over generated heading IDs, as in the editor.
  for (const el of main.querySelectorAll('[id]:not(h1,h2,h3,h4,h5,h6)')) {
    if (!el.id || targets.has(el.id)) el.removeAttribute('id');
    else targets.add(el.id);
  }
  for (const {heading,slug} of headingTargets(main)) {
    const original = heading.id;
    const base = slug || original || 'section';
    let id = base;
    for (let i=1;targets.has(id);i++) id = base+'-'+i;
    heading.id = id;
    targets.add(id);
    if (original && !headings.has(original)) headings.set(original,id);
    if (slug && !headings.has(slug)) headings.set(slug,id);
  }
  for (const link of main.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')!.trim();
    if (href === '#') {
      if (!main.id) {
        let id = 'foglio-top';
        while (targets.has(id)) id += '-';
        main.id = id;
      }
      link.setAttribute('href','#'+main.id);
      continue;
    }
    if (href.startsWith('#')) {
      const fragment = decodeFragment(href.slice(1));
      const id = targets.has(fragment) ? fragment : headings.get(fragment) ?? headings.get(fragment.toLowerCase());
      if (id) {
        link.setAttribute('href','#'+encodeURIComponent(id));
        continue;
      }
    } else if (isRelativeLink(href)) {
      if (format==='pdf') {
        const key = 'https://foglio.invalid/'+crypto.randomUUID();
        relativeLinks[key] = href;
        link.setAttribute('href',key);
      }
      continue;
    } else if (isDocumentLink(href) && /^(?:https?:|mailto:|tel:)/i.test(href)) continue;
    link.replaceWith(...Array.from(link.childNodes));
  }
  return relativeLinks;
}

async function embed(source: string, resources: Map<string,ResourceDescriptor>, deadline: number) {
  if (/^data:image\//i.test(source)) return source;
  if (!source || /^[a-z][a-z0-9+.-]*:/i.test(source)) throw new Error('Not a local image');
  let entry = resources.get(source);
  while (Date.now() < deadline && (!entry || entry.previewPending || (entry.exists && !entry.resolved && !entry.pdfError && !entry.drawioPreviewStatus))) {
    await new Promise(resolve => setTimeout(resolve,80));
    entry = resources.get(source);
  }
  if (!entry?.resolved || entry.previewPending || !entry.exists) throw new Error('Preview unavailable');
  if (entry.resolved.startsWith('data:image/')) return entry.resolved;
  const response = await fetch(entry.resolved, {signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Preview unreadable');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('Unsupported preview type');
  const url = await dataUrl(blob);
  const check = new Image();
  check.src = url;
  await check.decode();
  return url;
}

export async function buildExport(
  view: EditorView, resources: Map<string,ResourceDescriptor>, format: ExportFormat, dark: boolean,
  renderDiagram: (source: string, light: boolean) => Promise<string>,
): Promise<ExportRequest> {
  // Serialize the current immutable document, including edits that have not reached disk.
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.lang = 'en';
  doc.documentElement.dataset.theme = dark && format === 'html' ? 'dark' : 'light';
  if (format === 'html') {
    // Capture the active editor palette without depending on VS Code in the reader.
    const palette = getComputedStyle(document.body);
    for (const [reader, editor] of Object.entries({
      paper: 'bg', ink: 'fg', heading: 'heading', muted: 'muted', link: 'primary',
      rule: 'table-border', code: 'code-bg', soft: 'surface-low',
    })) {
      const color = palette.getPropertyValue('--rm-' + editor).trim();
      if (CSS.supports('color', color)) doc.documentElement.style.setProperty('--' + reader, color);
    }
  }
  const text = getComputedStyle(view.dom);
  doc.body.style.fontSize = text.fontSize;
  doc.body.style.fontFamily = text.fontFamily;
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = exportPolicy(format);
  const charset = doc.createElement('meta');
  charset.setAttribute('charset','utf-8');
  doc.head.prepend(charset,policy);
  const viewport = doc.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  const css = doc.createElement('style');
  css.textContent = readerCss;
  doc.head.append(viewport,css);
  const main = doc.createElement('main');
  if (document.body.dataset.widePage === 'true') main.className = 'wide';
  doc.body.append(main);
  const state = view.state;
  // Join separate metadata only in the export snapshot. The editor keeps
  // the original paragraph boundaries for saving and undo.
  const snapshot = state.tr;
  state.doc.descendants((node,pos,parent,index)=>{
    if (node.type.name === 'paragraph' && parent && index && separateWidth(parent.child(index-1),node)) {
      snapshot.join(snapshot.mapping.map(pos));
    }
  });
  main.append(DOMSerializer.fromSchema(state.schema).serializeFragment(snapshot.doc.content, {document:doc}));
  doc.title = main.querySelector('h1')?.textContent || 'Document';
  prepareTables(main,view);
  main.querySelectorAll('a[href]').forEach(link => {
    const href = link.getAttribute('href')!;
    if (!/\.(?:(drawio|dio)(\.(svg|png))?|pdf)([?#]|$)/i.test(href) || /^[a-z]+:/i.test(href)) return;
    const image = doc.createElement('img');
    image.className = 'preview';
    image.alt = link.textContent || href;
    image.setAttribute('src',href);
    link.after(image);
  });
  prepareMarkup(main);
  const relativeLinks = prepareLinks(main,format);
  // HTML tables join the serialized Markdown tables only after sanitization.
  const rendered = view.dom.querySelectorAll('table.children, .markcanvas-html-preview table');
  main.querySelectorAll('table').forEach((table,index)=>{
    const block=rendered[index]?.closest<HTMLElement>('.milkdown-table-block, .foglio-html-table');
    const width=block?.style.getPropertyValue('--foglio-table-width');
    if (width) table.style.width=width;
  });
  const missing = new Set<string>();
  const cache = new Map<string, Promise<string>>();
  const deadline = Date.now()+5500;
  await Promise.all(Array.from(main.querySelectorAll('img'), async image => {
    const source = image.getAttribute('src') ?? '';
    if (format==='html' && /^https:\/\//i.test(source)) return;
    try {
      if (!cache.has(source)) cache.set(source,embed(source,resources,deadline));
      image.src = await cache.get(source)!;
    } catch {
      const label = image.alt || source.split('/').pop() || 'Image';
      missing.add(label);
      const fallback = doc.createElement('span');
      fallback.className = 'missing';
      fallback.textContent = '[' + label + ']';
      image.replaceWith(fallback);
    }
  }));
  for (const block of Array.from(main.querySelectorAll('pre[data-language="mermaid" i]'))) {
    try {
      const svg = await renderDiagram(block.textContent ?? '',format === 'pdf' && dark);
      const image = doc.createElement('img');
      // A standalone SVG with width=100% loses its inline max-width when it becomes an image.
      const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
      const width = Number(root.getAttribute('viewBox')?.trim().split(/[ ,]+/)[2]);
      if (width > 0 && Number.isFinite(width)) image.width = Math.ceil(width);
      image.className = 'mermaid';
      image.alt = 'Mermaid diagram';
      image.src = await dataUrl(new Blob([svg], {type:'image/svg+xml'}));
      block.replaceWith(image);
    } catch {
      missing.add('Mermaid');
    }
  }
  return {type:'exportDocument',format,html:'<!doctype html>\n' + doc.documentElement.outerHTML,missing:[...missing],
    relativeLinks:format==='pdf' ? relativeLinks : undefined};
}
