import { GFM, parser } from '@lezer/markdown';
import { decodeString } from 'micromark-util-decode-string';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { resolveInline } from './inline-source';

const markdown = parser.configure(GFM);
type Source = NonNullable<ReturnType<typeof resolveInline>>;
type Color = 'marker' | 'url' | 'string' | 'tag' | 'code' | 'entity';
type Token = {from:number; to:number; color:Color; linkEnd?:number};
const colors: Record<string,Color> = {
  LinkMark:'marker', CodeMark:'marker', StrikethroughMark:'marker', EmphasisMark:'marker',
  URL:'url', LinkTitle:'string', HTMLTag:'tag', Entity:'entity',
};

function tokens(text: string) {
  const result: Token[] = [];
  markdown.parse(text).iterate({enter(ref) {
    const {name,from,to}=ref;
    const color = colors[name];
    if (name==='LinkMark' && text[from]===']') result.push({from,to,color,linkEnd:ref.node.parent?.to});
    else if (color) result.push({from,to,color});
    if (name==='Escape') result.push({from,to:from+1,color:'marker'});
    if (name==='InlineCode') result.push({from,to,color:'code'});
    if (name==='HTMLTag') {
      for (const match of text.slice(from,to).matchAll(/"[^"]*"|'[^']*'/g)) {
        const start = from + match.index;
        result.push({from:start,to:start+match[0].length,color:'string'});
      }
    }
  }});
  return result;
}

// Convert a rendered offset to the original source before the decoration replaces the label.
export function clickedOffset(view:EditorView, element:Element, event:MouseEvent, source:Source) {
  const {original,from,to} = source;
  const point = event.detail ? document.caretPositionFromPoint?.(event.clientX,event.clientY) : null;
  let index = 0;
  if (point && element.contains(point.offsetNode)) {
    const prefix = document.createRange();
    prefix.selectNodeContents(element);
    prefix.setEnd(point.offsetNode,point.offset);
    index = prefix.toString().length;
  }
  if (element.matches('.foglio-anchor')) {
    const id = (element as HTMLElement).dataset.anchor!;
    return original.indexOf(id,original.indexOf('=')+1) + Math.max(0,index-1);
  }
  if (element.matches('.foglio-preview-name')) {
    const destination = tokens(original).find(token=>token.color==='url');
    const filename = element.textContent ?? '';
    const at = original.indexOf(filename,destination?.from ?? 0);
    if (at>=0) return at+index;
    const start = original.lastIndexOf('/',destination?.to)+1;
    return Math.max(start,destination?.from ?? 0);
  }
  if (!element.closest('.markcanvas-html-preview')) {
    // A formatted link can be split across multiple DOM elements.
    const pos = point && view.dom.contains(point.offsetNode)
      ? view.posAtDOM(point.offsetNode,point.offset)
      : view.posAtCoords({left:event.clientX,top:event.clientY})?.pos;
    if (pos!==undefined && pos>=from && pos<=to) index=view.state.doc.textBetween(from,pos).length;
  }
  // The caret and Lezer both count UTF-16 units. Skip invisible delimiters
  // and count a character reference by its rendered length.
  let cursor = 0;
  let end = 0;
  for (const token of tokens(original)) {
    if (token.color!=='marker' && token.color!=='tag' && token.color!=='entity') continue;
    if (token.from<cursor) continue;
    const length = token.from-cursor;
    if (index<length) return cursor+index;
    index-=length;
    if (length) end=token.from;
    // The destination is invisible. Continue counting visible punctuation
    // and words after the link in the same formatted span.
    if (token.linkEnd) {
      if (!index && element.matches('a[href]')) return end;
      cursor=token.linkEnd;
      continue;
    }
    if (token.color==='entity') {
      const decoded = decodeString(original.slice(token.from,token.to));
      if (index<decoded.length) return token.from;
      index-=decoded.length;
      end=token.to;
    }
    cursor=token.to;
  }
  return cursor===original.length ? end : Math.min(cursor+index,original.length);
}

// Highlight native text ranges without rewriting the editable DOM, selection or undo stack.
export function inlineDraft(original:string, label:string) {
  const wrapper = document.createElement('span');
  wrapper.contentEditable = 'false';
  const field = document.createElement('span');
  field.className = 'foglio-link-source';
  field.contentEditable = 'plaintext-only';
  field.setAttribute('role','textbox');
  field.setAttribute('aria-label',label);
  field.spellcheck = false;
  field.textContent = original;
  // Chromium can extend Select All from a nested editable to the entire
  // ProseMirror document, especially inside a table.
  field.addEventListener('keydown',event=>{
    if (event.isComposing || event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey)
        || event.key.toLowerCase() !== 'a') return;
    event.preventDefault();
    event.stopPropagation();
    document.getSelection()?.selectAllChildren(field);
  });
  wrapper.append(field);
  const keys = new Set<string>();
  function clear() {
    for (const key of keys) CSS.highlights.delete(key);
    keys.clear();
  }
  function paint() {
    clear();
    if (!CSS.highlights) return;
    const ranges = new Map<Color,Highlight>();
    const walker = document.createTreeWalker(field,NodeFilter.SHOW_TEXT);
    const parts = tokens(field.textContent ?? '');
    let offset=0;
    for (let node=walker.nextNode(); node; node=walker.nextNode()) {
      const end=offset+(node.textContent?.length ?? 0);
      for (const token of parts) {
        if (token.to<=offset || token.from>=end) continue;
        const range = document.createRange();
        range.setStart(node, Math.max(offset,token.from)-offset);
        range.setEnd(node, Math.min(end,token.to)-offset);
        if (!ranges.has(token.color)) ranges.set(token.color,new Highlight());
        ranges.get(token.color)!.add(range);
      }
      offset=end;
    }
    for (const [color,highlight] of ranges) {
      const key='foglio-'+color;
      keys.add(key);
      CSS.highlights.set(key,highlight);
    }
  }
  field.addEventListener('input',paint);
  return {wrapper, field, clear, focus(offset:number) {
    field.focus({preventScroll:true});
    document.getSelection()?.collapse(field.firstChild!,Math.max(0,Math.min(original.length,offset)));
    paint();
  }};
}
