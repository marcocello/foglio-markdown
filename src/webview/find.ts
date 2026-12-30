import { undo, redo } from '@milkdown/kit/prose/history';
import type { Fragment } from '@milkdown/kit/prose/model';
import type { ReplaceStep } from '@milkdown/kit/prose/transform';
import type { EditorView } from '@milkdown/kit/prose/view';
import { search, replaceMatches, type Match } from './find-matches';
import { previewIndex, showSourceLine } from './find-preview';
import './find.css';

type Options = {
  view: () => EditorView | undefined;
  flush: () => boolean;
  read: () => string | undefined;
  write: (markdown: string) => void;
  restored: (markdown: string) => void;
};

export function createFind(options: Options) {
  const panel = document.createElement('section');
  panel.id = 'foglio-search';
  panel.hidden = true;
  panel.setAttribute('role','search');
  panel.setAttribute('aria-label','Find and replace in Markdown');
  panel.innerHTML = `
    <div class="find-row">
      <button title="Toggle replace" aria-expanded="false"><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5"/></svg></button>
      <div class="find-field">
        <input aria-label="Find" placeholder="Find" spellcheck="false">
        <button title="Match case" aria-pressed="false">Aa</button>
        <button title="Whole word" aria-pressed="false"><u>ab</u></button>
        <button title="Regular expression" aria-pressed="false">.*</button>
      </div>
      <output aria-live="polite"></output>
      <button title="Previous match"><svg viewBox="0 0 16 16"><path d="M8 14V2M3 7l5-5 5 5"/></svg></button>
      <button title="Next match"><svg viewBox="0 0 16 16"><path d="M8 2v12M3 9l5 5 5-5"/></svg></button>
      <button title="Close"><svg viewBox="0 0 16 16"><path d="m3 3 10 10M13 3 3 13"/></svg></button>
    </div>
    <div class="find-row replace-row" hidden>
      <div class="find-field"><input aria-label="Replace" placeholder="Replace" spellcheck="false"></div>
      <button title="Replace">Replace</button>
      <button title="Replace all">Replace all</button>
    </div>
    <div class="find-source" hidden></div>`;
  const [toggle,exact,word,regex,previous,next,close,one,all] = panel.querySelectorAll('button');
  for (const button of panel.querySelectorAll('button')) button.setAttribute('aria-label', button.title);
  const [query,value] = panel.querySelectorAll('input');
  const row = panel.querySelector<HTMLElement>('.replace-row')!;
  const sourceLine = panel.querySelector<HTMLElement>('.find-source')!;
  const count = panel.querySelector('output')!;
  let source = '';
  let matches: Match[] = [];
  let active = 0;
  let index: ReturnType<typeof previewIndex> | undefined;
  let cancel: (() => void) | undefined;
  let scrollFrame = 0;

  function clear() {
    cancel?.();
    cancel = undefined;
    cancelAnimationFrame(scrollFrame);
    CSS.highlights?.delete('foglio-current');
    CSS.highlights?.delete('foglio-match');
  }

  function display(status = '', reveal = true) {
    const current = matches[active];
    previous.disabled = next.disabled = one.disabled = all.disabled = !current;
    count.textContent = current ? (active+1)+' of '+matches.length : status;
    sourceLine.hidden = !current;
    CSS.highlights?.delete('foglio-current');
    if (!current) return;
    showSourceLine(sourceLine,source,current);
    const range = index?.(current);
    if (range && CSS.highlights) CSS.highlights.set('foglio-current',new Highlight(range));
    if (!reveal) return;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => {
      const target = range ?? index?.(current,true);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const top = panel.getBoundingClientRect().bottom + 10;
      if (rect.top < top || rect.bottom > innerHeight-10) {
        window.scrollBy(0,rect.top - (top+innerHeight)/2);
      }
    });
  }

  function refresh(start = 0, reveal = true, selection?: Range) {
    if (panel.hidden) return;
    const view = options.view();
    const text = options.read();
    if (!view || text === undefined) return;
    clear();
    if (text !== source) index = undefined;
    source = text;
    matches = [];
    active = 0;
    if (!query.value) return display();
    const pressed = (b: HTMLButtonElement) => b.ariaPressed === 'true';
    if (pressed(regex)) display('Searching…');
    cancel = search({source, term:query.value, exact:pressed(exact), word:pressed(word), regex:pressed(regex)}, result => {
      if (typeof result === 'string') return display(result);
      matches = result;
      if (!matches.length) return display('No results');
      active = Math.max(0,matches.findIndex(m => m.from >= start));
      index ??= previewIndex(source,view.dom);
      if (selection?.startContainer.isConnected) {
        const selected = matches.findIndex(m => index?.(m)?.comparePoint(selection.startContainer,selection.startOffset) === 0);
        if (selected !== -1) active = selected;
      }
      if (CSS.highlights) {
        const marks = new Highlight();
        for (const match of matches.slice(0,3000)) {
          const range = index(match);
          if (range) marks.add(range);
        }
        CSS.highlights.set('foglio-match',marks);
      }
      display('',reveal);
    });
  }

  function move(delta: number) {
    if (!matches.length) return;
    active = (active + delta + matches.length) % matches.length;
    display();
  }

  // A full-document history step retains its original Fragment. Keep the
  // corresponding Markdown only as long as that step is reachable, so Undo
  // also restores invisible syntax, table padding and the original whitespace.
  const originals = new WeakMap<Fragment,string>();
  function restore(view: EditorView, forward: boolean) {
    let handled = false;
    (forward ? redo : undo)(view.state, tr => {
      // Milkdown may load more than one copy of prosemirror-transform.
      // Identify our own step by the saved Fragment, not class identity.
      const step = tr.steps[0] as Partial<ReplaceStep>;
      if (tr.steps.length !== 1 || step.from !== 0 || step.to !== tr.before.content.size || !step.slice) return;
      const markdown = originals.get(step.slice.content);
      if (markdown === undefined) return;
      const current = options.read();
      if (current === undefined) return;
      originals.set(tr.before.content,current);
      view.dispatch(tr);
      options.restored(markdown);
      handled = true;
    });
    return handled;
  }

  function replace(batch: boolean) {
    const match = matches[active];
    if (!match || !options.flush()) return;
    if (source !== options.read()) return refresh();
    const updated = replaceMatches(source,batch ? matches : [match],value.value);
    const after = match.to + updated.length - source.length + Number(match.to === match.from);
    const view = options.view();
    if (updated !== source && view) {
      originals.set(view.state.doc.content,source);
      options.write(updated);
    }
    refresh(batch ? 0 : after);
  }

  function expand(open: boolean) {
    row.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
  }

  function open(replace = false) {
    const view = options.view();
    if (!view || document.querySelector('dialog[open]')) return;
    const selection = window.getSelection();
    let selectedRange: Range | undefined;
    let sourceStart = 0;
    if (selection?.anchorNode && view.dom.contains(selection.anchorNode) && !selection.isCollapsed) {
      const selected = selection.toString().trim();
      if (selected && !selected.includes('\n')) {
        query.value = selected;
        // Applying an inline Markdown draft removes its selection from the DOM.
        const range = selection.getRangeAt(0);
        const field = range.startContainer.parentElement?.closest<HTMLElement>('.foglio-link-source[data-source-start]');
        if (field) {
          const prefix = range.cloneRange();
          prefix.selectNodeContents(field);
          prefix.setEnd(range.startContainer,range.startOffset);
          sourceStart = Number(field.dataset.sourceStart) + prefix.toString().length;
        } else selectedRange = range.cloneRange();
      }
    }
    if (!options.flush()) return;
    if (!panel.isConnected) document.getElementById('foglio-controls')!.after(panel);
    if (panel.hidden || replace) expand(replace);
    panel.hidden = false;
    document.getElementById('foglio-find')!.setAttribute('aria-expanded','true');
    refresh(sourceStart,true,selectedRange);
    const input = replace && query.value ? value : query;
    input.focus({preventScroll:true});
    input.select();
  }

  function hide() {
    clear();
    panel.hidden = true;
    source = '';
    index = undefined;
    matches = [];
    sourceLine.replaceChildren();
    document.getElementById('foglio-find')!.setAttribute('aria-expanded','false');
    options.view()?.focus();
  }

  for (const button of [exact,word,regex]) button.onclick = () => {
    button.ariaPressed = String(button.ariaPressed !== 'true');
    refresh();
    query.focus();
  };
  toggle.onclick = () => { expand(row.hidden); (row.hidden ? query : value).focus(); };
  previous.onclick = () => move(-1);
  next.onclick = () => move(1);
  close.onclick = hide;
  query.oninput = () => refresh();
  one.onclick = () => replace(false);
  all.onclick = () => replace(true);
  window.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && (event.code === 'KeyZ' || (event.ctrlKey && event.code === 'KeyY'))) {
      const view = options.view();
      if (view && event.target === view.dom && restore(view,event.shiftKey || event.code === 'KeyY')) {
        // Do not also trigger the VS Code workspace undo for this same step.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    const find = mod && !event.shiftKey && (event.code === 'KeyF' || event.key.toLowerCase() === 'f');
    const substitute = event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'h';
    if (find || substitute) {
      event.preventDefault();
      event.stopImmediatePropagation();
      open(substitute || event.altKey);
      return;
    }
    if (panel.hidden || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') hide();
    else if (event.key === 'F3' || (mod && event.key.toLowerCase() === 'g')) move(event.shiftKey ? -1 : 1);
    else if (event.key === 'Enter' && mod && event.altKey && !row.hidden && panel.contains(event.target as Node)) replace(true);
    else if (event.key === 'Enter' && event.target === query) move(event.shiftKey ? -1 : 1);
    else if (event.key === 'Enter' && event.target === value) replace(false);
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);

  return { open, updated() {
    if (!panel.hidden && options.read() !== source) {
      index = undefined;
      refresh(matches[active]?.from ?? 0,false);
    }
  }};
}
