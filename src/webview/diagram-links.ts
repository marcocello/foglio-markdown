import { decorateHtmlLink } from './inline-source';
import { PreviewBlock } from './preview-block';
import { bindMedia, readMedia, separateWidth } from './media';
import { markdownLinkSources } from './markdown-reconciler';
import { $prose } from '@milkdown/kit/utils';
import type {Node} from '@milkdown/kit/prose/model';
import { Plugin } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import type { ResourceDescriptor } from '../types';

// Widgets keep both the label and destination editable without adding nodes to the saved document.
export function diagramLinks(resources: Map<string, ResourceDescriptor>, markdown: () => string) {
  // Cursor movement must not rescan all text and rebuild the same widgets.
  return $prose(() => new Plugin<DecorationSet>({
    state: {
      init: (_, state) => widgetsFor(state.doc),
      apply: (tr, previous) => tr.docChanged || tr.getMeta('foglioResources') ? widgetsFor(tr.doc) : previous,
    },
    props: {
      // Defer relative paths until VS Code supplies a webview URI or the local viewer
      // produces a blob. The source attribute in the Markdown document never changes.
      nodeViews: {
        image(node, view, getPos, decorations) {
          const image = document.createElement('img');
          const source = String(node.attrs.src);
          bindMedia(image, view, () => {
            const pos = getPos();
            return pos === undefined ? undefined : pos + node.nodeSize;
          });
          image.alt = node.attrs.alt ?? '';
          if (node.attrs.title) image.title = node.attrs.title;
          image.dataset.foglioOriginal = source;
          const ready = resources.get(source)?.resolved;
          if (ready) image.src = ready;
          else if (/^data:image\//i.test(source)) image.src = source;
          const standalone = decorations.some(d => d.spec.standalone);
          const kind = attachmentKind(source, standalone);
          return {
            dom: kind ? PreviewBlock.attachment(image, kind, () => diagramReference(image, markdown)) : image,
            update: (next, marks) => node.eq(next) && standalone === marks.some(d => d.spec.standalone),
            ignoreMutation: () => true,
          };
        },
      },
      decorations(state) { return this.getState(state); },
    },
  }));

  function widgetsFor(doc: Node) {
    const widgets: Decoration[] = [];
    doc.descendants((node, pos, parent, index) => {
      if (node.type.name === 'paragraph' && parent && index && separateWidth(parent.child(index-1),node)) {
        widgets.push(Decoration.node(pos,pos+node.nodeSize,{style:'display:none'}));
      }
      if (node.type.name === 'image' && parent?.type.name === 'paragraph' && !index && !node.marks.length &&
          (parent.childCount === 1 || (parent.child(1).type.name === 'html' &&
            String(parent.child(1).attrs.value).startsWith('<!--foglio width=')))) {
        widgets.push(Decoration.node(pos, pos + node.nodeSize, {}, {standalone:true}));
      }
      if (node.type.name === 'html' && parent) decorateHtmlLink(parent,index,pos,widgets);
      if (!node.isText) return;
      const link = node.marks.find(mark => mark.type.name === 'link');
      const href = link?.attrs.href;
      if (!link || typeof href !== 'string' || !/\.(?:(drawio|dio)(\.(svg|png))?|pdf)([?#]|$)/i.test(href)) return;
      if (parent && index + 1 < parent.childCount && link.isInSet(parent.child(index + 1).marks)) return;
      const resource = resources.get(href) ?? resources.get(safeDecode(href));
      if (!resource || /^(?:https?|data):/i.test(href)) return;
      const kind = /\.pdf([?#]|$)/i.test(href) ? 'pdf' : 'drawio';
      const end = pos + node.nodeSize;
      // A formatted label can span multiple text nodes. Only fold a reference
      // that occupies its own paragraph, optionally followed by Foglio metadata.
      let first = index, start = pos;
      while (parent && first && link.isInSet(parent.child(first - 1).marks)) {
        start -= parent.child(--first).nodeSize;
      }
      const next = parent?.maybeChild(index + 1);
      const standalone = first === 0 && parent?.type.name === 'paragraph' &&
        (!next || (next.type.name === 'html' && String(next.attrs.value).startsWith('<!--foglio width=')));
      if (standalone) widgets.push(Decoration.inline(start, end, {class: 'foglio-preview-label'}));
      const label = doc.textBetween(start, end);
      widgets.push(Decoration.widget(end, (view, getPos) => {
        const image = document.createElement('img');
        bindMedia(image, view, getPos);
        image.dataset.foglioOriginal = href;
        image.className = 'foglio-diagram';
        image.alt = label;
        if (resource.resolved) image.src = resource.resolved;
        return PreviewBlock.attachment(image, kind, () => diagramReference(image, markdown), standalone);
      }, { key: JSON.stringify([href, label, standalone]), side: 1 }));
    });
    return DecorationSet.create(doc, widgets);
  }
}

function attachmentKind(source: string, standalone: boolean) {
  if (/^data:/i.test(source)) return;
  const path = source.split(/[?#]/)[0].toLowerCase();
  if (/\.(?:(drawio|dio)(\.(png|svg))?|xml)$/.test(path)) return 'drawio';
  if (path.endsWith('.pdf')) return 'pdf';
  if (standalone && path.endsWith('.svg')) return 'svg';
  if (standalone && path.endsWith('.png')) return 'png';
}

// Resolve on demand. Repeated references may have different labels, titles and quoting.
function diagramReference(image: HTMLImageElement, markdown: () => string) {
  const media = readMedia(image);
  if (!media) return image.dataset.foglioOriginal ?? '';
  const {view, from, source} = media;
  const doc = view.state.doc;
  const kind = doc.resolve(from).nodeBefore?.type.name === 'image' ? 'image' : 'link';
  let occurrence = -1;
  doc.nodesBetween(0, from, (node, _pos, parent, index) => {
    if (kind === 'image') {
      if (node.type.name === 'image' && node.attrs.src === source) occurrence++;
    } else if (node.isText) {
      const link = node.marks.find(mark => mark.type.name === 'link');
      if (link?.attrs.href === source && !(index && parent && link.isInSet(parent.child(index - 1).marks))) occurrence++;
    }
  });
  return markdownLinkSources(markdown(), source, kind)[occurrence]?.raw ?? source;
}

function safeDecode(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}
