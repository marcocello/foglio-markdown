import { isDocumentLink, type ResourceDescriptor, type WebviewToExtensionMessage } from '../types';
import { parserCtx, serializerCtx } from '@milkdown/kit/core';
import { Fragment } from '@milkdown/kit/prose/model';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { resolveInline } from './inline-source';
import { inlineDraft } from './inline-draft';
import { sourceGestures, type Source } from './source-gestures';
export { parseLink } from './inline-source';

const key = new PluginKey<DecorationSet>('foglio-link-source');

export function linkSource(markdown: () => string, commit: (source?: string) => void, refresh: () => void,
    post: (message: WebviewToExtensionMessage)=>void, resources: Map<string,ResourceDescriptor>) {
  let active: {
    baseline: string;
    close(apply:boolean,focus:boolean,next?:Source): boolean;
    saved(markdown:string): void;
  } | undefined;
  let alt = false;
  const plugin = $prose(ctx => new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, previous) {
        return tr.getMeta(key) ?? (tr.docChanged ? DecorationSet.empty : previous);
      },
    },
    props: {
      decorations: state => key.getState(state),
      // Preserve the title in the Markdown model without a competing native tooltip.
      markViews: {
        link(mark) {
          const dom = document.createElement('a');
          if (isDocumentLink(mark.attrs.href)) dom.setAttribute('href',mark.attrs.href);
          return {dom,contentDOM:dom};
        },
      },
    },
    view(view) {
      const parse = ctx.get(parserCtx);
      const serialize = ctx.get(serializerCtx);
      // The visible marks still refer to the document from before the draft.
      const resolve = (element:Element) => resolveInline(view,element,active?.baseline ?? markdown(),parse,serialize);
      return sourceGestures(view,resolve,next => active?.close(true,false,next) ?? true,(source,offset) => {
        const {doc} = view.state;
        const {from,to,original,start} = source;
        const baseline = source.baseline ?? markdown();
        let timer = 0;
        let staged = {value:original, markdown:baseline};
        let savedValue = original;
        const draft = inlineDraft(original,source.label);
        const {field} = draft;
        if (start !== undefined) field.dataset.sourceStart = String(start);
        const decorations = DecorationSet.create(doc, [
          Decoration.inline(from, to, {class: 'foglio-link-hidden'}),
          Decoration.widget(from, draft.wrapper, {
            side: -1, marks: [], stopEvent: () => true, ignoreSelection: true,
            destroy() {
              clearTimeout(timer);
              draft.clear();
              if (active?.close === close) active = undefined;
            },
          }),
        ]);

        const markdownLink = 'markdownLink' in source && source.markdownLink;
        function draftValue() {
          const value = field.textContent ?? '';
          return markdownLink ? value : value.trim();
        }

        // Parsing determines the preview, not whether the user may save.
        // Never create a live link from unrecognized or disallowed syntax.
        function readDraft(value: string) {
          const parsed = source.read(value);
          if (parsed || !markdownLink) return parsed;
          return value ? Fragment.from(doc.type.schema.text(value)) : Fragment.empty;
        }

        function matchesDocument(text: string, editedDoc: typeof doc) {
          try {
            const parsed = parse(text);
            // Milkdown adds an empty editing paragraph after a final list or
            // other non-text block. Ignore only that extra node in this check.
            const last = editedDoc.lastChild;
            const edited = last?.type.name === 'paragraph' && !last.content.size
              && editedDoc.childCount === parsed.childCount + 1
              && !parsed.lastChild?.isTextblock
              ? editedDoc.cut(0,editedDoc.content.size - last.nodeSize) : editedDoc;
            return parsed.eq(edited) || serialize(parsed) === serialize(edited);
          } catch {
            return false;
          }
        }

        let verifiedBaseline: boolean | undefined;
        function exactSource(value: string, editedDoc: typeof doc) {
          // Preserve the surrounding Markdown byte-for-byte, including
          // other links that Milkdown would normalize on serialization.
          // Never overwrite concurrent edits with an older source snapshot.
          if (start === undefined || !baseline.startsWith(original,start)) return;
          const next = baseline.slice(0,start) + value + baseline.slice(start + original.length);
          // A broken delimiter can change how neighboring Markdown parses.
          // Verify the source before the edit so we can retain exactly what
          // was typed even when a round trip would escape it or drop it.
          if (markdownLink && (verifiedBaseline ??= matchesDocument(baseline,doc))) return next;
          if (matchesDocument(next,editedDoc)) return next;
        }

        // Keep the native field and its selection intact while VS Code saves.
        function syncDraft() {
          if (active?.close !== close || view.isDestroyed || doc !== view.state.doc) return;
          const value = draftValue();
          if (value === staged.value) return;
          let next = baseline;
          if (value !== original) {
            const replacement = readDraft(value);
            if (!replacement) {
              indicateInvalid();
              return;
            }
            const candidate = exactSource(value,view.state.tr.replaceWith(from,to,replacement).doc);
            if (candidate === undefined) return;
            next = candidate;
          }
          staged = {value,markdown:next};
          commit(next);
        }

        function indicateInvalid() {
          field.setAttribute('aria-invalid','true');
          field.title = 'Enter valid source for this ' + source.label.toLowerCase() + '.';
        }

        function close(apply: boolean, focus: boolean, target?: Source): boolean {
          if (active?.close !== close || view.isDestroyed || doc !== view.state.doc) return true;
          clearTimeout(timer);
          const value = apply ? draftValue() : savedValue;
          const tr = view.state.tr.setMeta(key, DecorationSet.empty);
          // A click moves the browser selection before ProseMirror receives
          // selectionchange. Map that selection through the pending edit.
          const selection = document.getSelection();
          if (!focus && view.hasFocus() && selection?.anchorNode && selection.focusNode
              && view.dom.contains(selection.anchorNode) && view.dom.contains(selection.focusNode)) {
            const anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset);
            const head = view.posAtDOM(selection.focusNode, selection.focusOffset);
            if (anchor>=0 && head>=0) tr.setSelection(TextSelection.between(doc.resolve(anchor), doc.resolve(head)));
          }
          let end = to;
          if (value !== original) {
            const replacement = readDraft(value);
            if (!replacement) {
              indicateInvalid();
              field.focus({preventScroll:true});
              return false;
            }
            tr.replaceWith(from, to, replacement);
            end = from + replacement.size;
          }
          if (focus) tr.setSelection(TextSelection.create(tr.doc, end));
          view.dispatch(tr);
          if (tr.docChanged) {
            const next = value === staged.value ? staged.markdown : exactSource(value,tr.doc);
            if (target) {
              // The next link can move in both the editor and the Markdown.
              // The host may not have acknowledged this edit when it opens.
              target.from = tr.mapping.map(target.from,1);
              target.to = tr.mapping.map(target.to,-1);
              if (next === undefined || start === undefined) target.start = undefined;
              else if (target.start !== undefined && target.start > start) {
                target.start += value.length - original.length;
              }
              target.baseline = next;
            }
            commit(next);
          } else if (staged.markdown !== baseline) {
            commit(baseline);
          }
          if (focus) view.focus();
          refresh();
          return true;
        }
        field.onkeydown = e => {
          if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
          e.preventDefault();
          e.stopPropagation();
          close(e.key === 'Enter',true);
        };
        function scheduleSync() {
          clearTimeout(timer);
          timer = window.setTimeout(syncDraft,180);
        }
        field.addEventListener('compositionstart',() => clearTimeout(timer));
        field.addEventListener('compositionend',scheduleSync);
        field.addEventListener('input',event => {
          if (!(event as InputEvent).isComposing) scheduleSync();
          field.removeAttribute('aria-invalid');
          field.removeAttribute('title');
        });
        active = {
          baseline, close,
          saved(text) {
            // Escape must not undo a successful File > Save or Auto Save.
            if (text === staged.markdown) savedValue = staged.value;
          },
        };
        view.dispatch(view.state.tr.setMeta(key, decorations));
        draft.focus(offset);
        refresh();
      },post,resources,()=>alt);
    },
  }));
  return {
    plugin,
    saved: (value:string) => active?.saved(value),
    apply: () => active?.close(true,true) ?? true,
    setModifier(value:boolean) { alt=value; },
  };
}
