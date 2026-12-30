import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { EditorView } from '@milkdown/kit/prose/view';
import { Decoration } from '@milkdown/kit/prose/view';
import { isDocumentLink } from '../types';
import { markdownInlineSources } from './markdown-reconciler';
import { readMedia } from './media';

type Parse = (input: string) => ProseNode;
const formats = new Set(['strong','emphasis','strike_through','inlineCode']);

export function sourceElement(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest('.milkdown-code-block,.foglio-link-source,.foglio-drawio-source')) return;
  const link = target.closest('a[href],.foglio-html-link,.foglio-anchor,button.foglio-preview-name');
  if (link) return link;
  if (target.closest('.markcanvas-html-preview,.foglio-preview-block,pre,.katex')) return;
  const tags = 'strong,em,del,code';
  let format = target.closest(tags);
  // Expose the enclosing run so editing nested emphasis keeps the outer marks.
  while (format?.parentElement?.matches(tags)) format = format.parentElement;
  return format ?? undefined;
}

export function parseLink(parse: Parse, value: string) {
  try {
    const doc = parse(value);
    const block = doc.firstChild;
    if (doc.childCount !== 1 || block?.type.name !== 'paragraph' || !block.childCount) return;
    const link = block.firstChild?.marks.find(mark => mark.type.name === 'link');
    if (!link || !isDocumentLink(link.attrs.href)) return;
    for (let i = 0; i < block.childCount; i++) {
      if (!link.isInSet(block.child(i).marks)) return;
    }
    return block.content;
  } catch {
    return;
  }
}

function inlineContent(parse: Parse, value: string, type: string, requireLink = false) {
  if (type === 'link') return parseLink(parse,value);
  try {
    const doc = parse(value);
    const block = doc.firstChild;
    if (doc.childCount !== 1 || block?.type.name !== 'paragraph' || !block.childCount) return;
    if (type === 'image') {
      if (block.childCount !== 1 || block.firstChild?.type.name !== 'image' ||
          !isDocumentLink(block.firstChild.attrs.src)) return;
    } else if (type === 'anchor') {
      const match = /^<(a|span)\s+(id|name)\s*=\s*(?:"([^"<>]+)"|'([^'<>]+)'|([^\s"'=<>\x60]+))\s*(?:\/>|>\s*<\/\1\s*>)$/i.exec(value);
      if (!match || !(match[3] ?? match[4] ?? match[5]).trim() ||
          (match[1].toLowerCase()==='span' && match[2].toLowerCase()!=='id')) return;
    } else {
      let hasLink = false;
      for (let i=0; i<block.childCount; i++) {
        const part = block.child(i);
        if (!part.isText) return;
        const link = part.marks.find(mark => mark.type.name === 'link');
        if (!link) continue;
        if (!isDocumentLink(link.attrs.href)) return;
        hasLink = true;
      }
      if (requireLink && !hasLink) return;
    }
    return block.content;
  } catch { return; }
}

function htmlHref(open: string) {
  const match = /^<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>$/i.exec(open);
  const href = (match?.[1] ?? match?.[2] ?? match?.[3])?.replaceAll('&amp;','&');
  return href && isDocumentLink(href) ? href : undefined;
}

// Milkdown stores inline HTML tags as two atoms around ordinary text. Decorate
// the label without running any document HTML or adding attributes from it.
export function decorateHtmlLink(parent: ProseNode, index: number, pos: number, decorations: Decoration[]) {
  const first = parent.child(index);
  const href = htmlHref(first.attrs.value);
  if (!href) return;
  let end = pos+first.nodeSize;
  for (let i=index+1; i<parent.childCount; i++) {
    const next = parent.child(i);
    if (next.isText) {
      end+=next.nodeSize;
      continue;
    }
    if (i>index+1 && next.type.name==='html' && /^<\/a\s*>$/i.test(next.attrs.value)) {
      decorations.push(Decoration.node(pos,pos+first.nodeSize,{class:'foglio-link-hidden'}),
        Decoration.inline(pos+first.nodeSize,end,{class:'foglio-html-link',role:'link'}),
        Decoration.node(end,end+next.nodeSize,{class:'foglio-link-hidden'}));
    }
    return;
  }
}

function inlineHtmlLink(view: EditorView, element: Element, baseline: string, parse: Parse) {
  const {doc}=view.state;
  const pos=doc.resolve(view.posAtDOM(element,0));
  let from=pos.pos, to=from;
  for(let i=pos.index()-1; i>=0 && pos.parent.child(i).isText; i--) from-=pos.parent.child(i).nodeSize;
  for(let i=pos.index(); i<pos.parent.childCount && pos.parent.child(i).isText; i++) to+=pos.parent.child(i).nodeSize;
  const open=doc.resolve(from).nodeBefore, close=doc.nodeAt(to);
  if (!open || !close) return;
  const href=htmlHref(open.attrs.value);
  if (!href) return;
  from-=open.nodeSize;
  to+=close.nodeSize;
  const read=(value:string)=>{
    try {
      const parsed=parse(value);
      const block=parsed.firstChild;
      if (parsed.childCount!==1 || block?.type.name!=='paragraph' || block.childCount<3 ||
          !htmlHref(block.firstChild!.attrs.value) || !/^<\/a\s*>$/i.test(block.lastChild!.attrs.value)) return;
      for(let i=1;i<block.childCount-1;i++) if (!block.child(i).isText) return;
      return block.content;
    } catch { return; }
  };
  let occurrence=0;
  doc.nodesBetween(0,from,node=>{
    if (node.type.name==='html' && node.attrs.value===open.attrs.value) occurrence++;
  });
  const entries=markdownInlineSources(baseline,'html');
  const start=entries.filter(e=>e.raw===open.attrs.value)[occurrence]?.start;
  const end=entries.find(e=>e.start>start && e.raw===close.attrs.value)?.end;
  if (start===undefined || !end) return;
  const original=baseline.slice(start,end);
  if (!read(original)?.eq(doc.slice(from,to).content)) return;
  return {from,to,original,href,label:'HTML link',read,start};
}

type InlineRange = {from:number; to:number; type:string; href?:string; raw?:string};

function rangesFor(view: EditorView, element: Element): InlineRange[] | undefined {
  const doc = view.state.doc;
  if (element.matches('.foglio-anchor')) {
    const atom = element.closest<HTMLElement>('span[data-type=html]');
    if (!atom?.parentNode) return;
    const from = view.posAtDOM(atom.parentNode, Array.prototype.indexOf.call(atom.parentNode.childNodes, atom));
    const raw = (element as HTMLElement).dataset.source!;
    let to = from, text = '';
    while (text.length < raw.length) {
      const part = doc.nodeAt(to);
      if (!part || !(part.isText || part.type.name==='html')) return;
      text += part.isText ? part.textContent : part.attrs.value;
      to += part.nodeSize;
    }
    if (raw !== text) return;
    return [{from,to,type:'anchor',raw}];
  }
  let position: number;
  if (element.matches('.foglio-preview-name')) {
    const image = element.closest('.foglio-preview-block')?.querySelector('img');
    const media = image && readMedia(image);
    if (!media) return;
    const to = media.from;
    const previous = doc.resolve(to).nodeBefore;
    if (previous?.type.name === 'image') return [{from:to-1,to,type:'image',href:media.source}];
    if (!previous) return;
    position = to - previous.nodeSize;
  } else position = view.posAtDOM(element,0);
  if (position < 0 || position > doc.content.size) return;
  const pos = doc.resolve(position);
  // DOM nesting follows schema order. The Markdown may wrap the link and
  // adjacent punctuation together, or put formatting inside the label.
  const node = pos.nodeAfter;
  if (!node) return;
  const marks = node.marks.filter(mark=>formats.has(mark.type.name));
  const link = node.marks.find(mark=>mark.type.name==='link');
  if (link && element.matches('a[href],.foglio-preview-name')) marks.unshift(link);
  const ranges = marks.map(mark => {
    let from=pos.pos, to=from;
    for (let i=pos.index()-1; i>=0; i--) {
      const part=pos.parent.child(i);
      if (!mark.isInSet(part.marks)) break;
      from-=part.nodeSize;
    }
    for (let i=pos.index(); i<pos.parent.childCount; i++) {
      const part=pos.parent.child(i);
      if (!mark.isInSet(part.marks)) break;
      to+=part.nodeSize;
    }
    return {from,to,type:mark.type.name,href:mark.attrs.href};
  });
  return ranges.sort((a,b)=>(b.to-b.from)-(a.to-a.from));
}

// Raw HTML blocks (for example a table) are single ProseMirror atoms. Keep the
// rest of the atom intact and only expose a link whose literal href matches.
function htmlLink(view: EditorView, element: Element, baseline: string) {
  const atom = element.closest<HTMLElement>('span[data-type=html]');
  const html = atom?.dataset.value;
  const href = element.getAttribute('href');
  if (!atom?.parentNode || !html || !href) return;
  const from = view.posAtDOM(atom.parentNode,Array.prototype.indexOf.call(atom.parentNode.childNodes,atom));
  const {doc}=view.state;
  if (doc.nodeAt(from)?.attrs.value !== html) return;
  const index = Array.from(atom.querySelectorAll('a[href]')).indexOf(element);
  const match = Array.from(html.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>[\s\S]*?<\/a\s*>/gi))[index];
  if (!match || (match[1] ?? match[2] ?? match[3])?.replaceAll('&amp;','&') !== href) return;
  const original = match[0];
  const before = html.slice(0,match.index);
  const after = html.slice(match.index! + original.length);
  let occurrence = 0;
  doc.nodesBetween(0,from,node=>{
    if (node.type.name==='html' && node.attrs.value===html) occurrence++;
  });
  const entry=markdownInlineSources(baseline,'html').filter(e=>e.raw===html)[occurrence];
  const read=(value:string)=>{
    const replacement=/^<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>[\s\S]*?<\/a\s*>$/i.exec(value);
    if (!replacement || !isDocumentLink(replacement[1] ?? replacement[2] ?? replacement[3])) return;
    const node=doc.type.schema.nodes.html.create({value:before+value+after});
    return doc.slice(from,from+1).content.replaceChild(0,node);
  };
  return {from,to:from+1,original,href,label:'HTML link',read,start:entry ? entry.start+before.length : undefined};
}

export function resolveInline(view: EditorView, element: Element, baseline: string,
  parse: Parse, serialize: (node: ProseNode)=>string) {
  if (view.isDestroyed || !view.dom.contains(element)) return;
  if (element.closest('.foglio-html-link')) return inlineHtmlLink(view,element,baseline,parse);
  if (element.closest('.markcanvas-html-preview')) return htmlLink(view,element,baseline);
  const ranges = rangesFor(view,element);
  if (!ranges?.length) return;
  // Equally long marks can mean either **[label](url)** or [**label**](url).
  // Only the original outer slice parses back to the full set of marks.
  const link = ranges.find(range=>range.type==='link');
  for (const range of ranges) {
    const source = resolveRange(view,range,baseline,parse,link?.href);
    if (source) return source;
  }
  const range = ranges[0];
  const {doc,schema}=view.state;
  const content=doc.slice(range.from,range.to).content;
  const original=serialize(schema.topNodeType.create(null,schema.nodes.paragraph.create(null,content))).trim();
  return draftSource(range,original,parse,link?.href);
}

function draftSource(range: InlineRange, original:string, parse:Parse, linkHref?:string, start?:number) {
  const {from,to,type}=range;
  const read=(value:string)=>inlineContent(parse,value,type,linkHref!==undefined);
  const label=linkHref!==undefined?'Markdown link':type==='image'?'Markdown image':type==='anchor'?'HTML anchor':'Markdown formatting';
  return {from,to,original,href:linkHref ?? range.href,label,read,start,markdownLink:type==='link' || linkHref!==undefined};
}

function resolveRange(view: EditorView, range: InlineRange, baseline:string, parse:Parse, linkHref?:string) {
  const {from,to,type,href,raw}=range;
  const {doc}=view.state;
  let occurrence=0;
  doc.nodesBetween(0,from,(node,pos,parent,index)=>{
    if (pos>=from) return;
    if (type==='image') {
      if (node.type.name==='image' && node.attrs.src===href) occurrence++;
    } else if (type==='anchor') {
      if (node.type.name==='html' && node.attrs.value===doc.nodeAt(from)?.attrs.value) occurrence++;
    } else {
      const mark=node.marks.find(m=>m.type.name===type);
      if (!mark || mark.attrs.href!==href || (index && parent && mark.isInSet(parent.child(index-1).marks))) return;
      occurrence++;
    }
  });
  const mdType=type==='strike_through'?'delete':type==='anchor'?'html':type;
  const entries=markdownInlineSources(baseline,mdType,href);
  const source=raw ? entries.filter(e=>baseline.startsWith(raw,e.start))[occurrence] : entries[occurrence];
  if (!source && !raw) return;
  const draft=draftSource(range,raw ?? source.raw,parse,linkHref,source?.start);
  if (raw || draft.read(draft.original)?.eq(doc.slice(from,to).content)) return draft;
}
