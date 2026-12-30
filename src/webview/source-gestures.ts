import { decodeFragment, headingTargets } from './fragments';
import { clickedOffset } from './inline-draft';
import type { EditorView } from '@milkdown/kit/prose/view';
import { isDocumentLink, type ResourceDescriptor, type WebviewToExtensionMessage } from '../types';
import { sourceElement, type resolveInline } from './inline-source';

export type Source = NonNullable<ReturnType<typeof resolveInline>> & {baseline?:string};
const mac = /Mac|iPhone|iPad/.test(navigator.platform);

function fragmentTarget(root: HTMLElement, fragment: string) {
  const name = decodeFragment(fragment);
  if (!name) return root;
  for (const target of Array.from(root.querySelectorAll<HTMLElement>('.foglio-anchor'))) {
    if (target.dataset.anchor === name) return target;
  }
  for (const {heading,slug} of headingTargets(root)) {
    if (slug === name.toLowerCase() || heading.id === name) return heading;
  }
}

export function sourceGestures(view: EditorView, resolve: (element:Element)=>Source | undefined,
  closeDraft: (next?:Source)=>boolean,
  edit: (source:Source,offset:number)=>void, post:(message:WebviewToExtensionMessage)=>void,
  resources:Map<string,ResourceDescriptor>, useAlt:()=>boolean) {
  const hint = document.createElement('div');
  hint.className = 'foglio-source-hint';
  hint.setAttribute('role','status');
  hint.textContent = 'Destination not found';
  hint.hidden = true;
  document.body.append(hint);
  function dismiss() {
    hint.hidden = true;
  }
  function missingDestination(element:Element) {
    const bounds = element.getBoundingClientRect();
    hint.hidden = false;
    hint.style.left = Math.max(8,Math.min(bounds.left,innerWidth-hint.offsetWidth-8))+'px';
    const top = bounds.top-hint.offsetHeight-7;
    hint.style.top = (top>8 ? top : Math.max(8,Math.min(innerHeight-hint.offsetHeight-8,bounds.bottom+7)))+'px';
  }
  function follow(element:Element, source:Source) {
    const href = source.href?.trim();
    if (!href || !isDocumentLink(href)) return;
    if (href.startsWith('#')) {
      const target = fragmentTarget(view.dom,href.slice(1));
      if (!target) return missingDestination(element);
      target.scrollIntoView({block:'center'});
      return;
    }
    const resource = resources.get(href);
    if (resource?.openTarget) post({type:'openImageFile',target:resource.openTarget});
    else post({type:'followLink',href});
  }

  const controller = new AbortController();
  const options = {capture:true,signal:controller.signal};
  const tableLink = (target: EventTarget | null) => target instanceof Element &&
    !!target.closest(':is(td,th) :is(a[href],.foglio-html-link,.foglio-link-source)');
  // Milkdown selects the entire cell on both events. Leave native selection
  // intact so dragging across a link still selects text.
  function keepLinkTarget(event: MouseEvent) {
    if (event.button===0 && !event.shiftKey && tableLink(event.target)) event.stopPropagation();
  }
  view.dom.addEventListener('pointerdown',keepLinkTarget,options);
  view.dom.addEventListener('mousedown',keepLinkTarget,options);
  function clickTarget(event: MouseEvent) {
    if (!(event.target instanceof Node) || !view.dom.contains(event.target)) return;
    const element = sourceElement(event.target);
    if (!element) return;
    if (element.matches('a[href]')) event.preventDefault();
    const modified = useAlt() ? event.altKey : mac ? event.metaKey : event.ctrlKey;
    if (event.shiftKey || (!modified && (event.altKey || event.ctrlKey || event.metaKey))) return;
    if (!modified && !element.matches('button,.markcanvas-html-preview a')) {
      // The model can still hold the previous cell until selectionchange.
      if (tableLink(element) ? !document.getSelection()?.isCollapsed : !view.state.selection.empty) return;
    }
    const source = resolve(element);
    if (!source || (modified && !source.href)) return;
    return {element,source,modified,offset:modified ? 0 : clickedOffset(view,element,event,source)};
  }
  document.addEventListener('click',event=>{
    dismiss();
    if (event.button!==0 || (event.target instanceof Element && event.target.closest('.foglio-link-source'))) return;
    // Removing a draft can rebuild the entire table. Read the target and
    // caret while the clicked DOM nodes still belong to the editor.
    const target = clickTarget(event);
    if (!closeDraft(target?.source)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!target) return;
    const {element,source,modified,offset} = target;
    event.preventDefault();
    event.stopPropagation();
    if (modified) {
      if (event.isTrusted) follow(element,source);
    } else edit(source,offset);
  },options);
  window.addEventListener('pointerdown',dismiss,options);
  window.addEventListener('keydown',dismiss,options);
  window.addEventListener('blur',dismiss,options);
  window.addEventListener('scroll',dismiss,options);
  window.addEventListener('resize',dismiss,options);
  return {destroy() { controller.abort(); dismiss(); hint.remove(); }};
}
