import { parseMarkdown, type MarkdownNode } from './markdown-reconciler';
import type { Match } from './find-matches';

// Only decorate text whose position can be mapped to the source. Never derive
// a replacement offset from rendered content (especially repeated link labels).
export function previewIndex(source: string, root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const runs: { node: Text; start: number }[] = [];
  let text = '';
  for (let node = walker.nextNode() as Text; node; node = walker.nextNode() as Text) {
    const parent = node.parentElement;
    if (!node.length || !parent?.closest('p,h1,h2,h3,h4,h5,h6,.cm-line,td,th')
        || parent.closest('button,.foglio-link-source,.foglio-preview-block,svg')) continue;
    runs.push({node, start:text.length});
    text += node.data;
  }

  const spans: {start: number; end: number; offset: number}[] = [];
  let cursor = 0;
  function collect(node: MarkdownNode) {
    const start = node.position?.start?.offset, end = node.position?.end?.offset;
    if (start !== undefined && end !== undefined && typeof node.value === 'string'
        && ['text','inlineCode','code'].includes(node.type ?? '')) {
      const raw = source.slice(start,end);
      let i = 0;
      for (const line of node.value.split(/\r?\n/)) {
        if (!line) continue;
        const pos = raw.indexOf(line,i);
        const offset = text.indexOf(line,cursor);
        if (pos < 0 || offset < 0) continue;
        spans.push({start:start+pos, end:start+pos+line.length, offset});
        cursor = offset + line.length;
        i = pos + line.length;
      }
    }
    node.children?.forEach(collect);
  }
  collect(parseMarkdown(source));

  function point(index: number) {
    const run = preceding(runs,index);
    return [run.node, index - run.start] as const;
  }
  return (match: Match, nearby = false) => {
    if (!spans.length) return;
    const span = preceding(spans,match.from);
    const visible = span.start <= match.from && span.end >= match.to;
    if (!visible && !nearby) return;
    const start = visible ? match.from : span.start;
    const end = visible ? match.to : span.end;
    const range = new Range();
    range.setStart(...point(span.offset + start - span.start));
    if (start !== end) {
      const [last,offset] = point(span.offset + end - span.start - 1);
      range.setEnd(last,offset + 1);
    }
    return range;
  };
}

function preceding<T extends {start: number}>(items: T[], target: number) {
  let lo = 0, hi = items.length;
  while (lo+1 < hi) {
    const mid = (lo+hi) >>> 1;
    if (items[mid].start <= target) lo = mid;
    else hi = mid;
  }
  return items[lo];
}

export function showSourceLine(row: HTMLElement, source: string, {from,to}: Match) {
  const number = document.createElement('span');
  let line = 1;
  for (let i=0; i<from; i++) if (source[i] === '\n') line++;
  number.textContent = 'Ln ' + line;
  const context = document.createElement('code');
  const mark = document.createElement('mark');
  mark.textContent = source.slice(from,to) || '│';
  const start = from ? source.lastIndexOf('\n',from-1)+1 : 0;
  const end = source.indexOf('\n',to);
  context.append(source.slice(start,from),mark,source.slice(to,end<0 ? undefined : end));
  row.replaceChildren(number,context);
  context.scrollLeft = mark.offsetLeft - context.clientWidth/3;
}
