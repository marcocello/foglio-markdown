import { MIN_TABLE_WIDTH } from '../types';

// Scale the outer block. Milkdown still owns the full width of its inner table,
// so its column dividers and selection geometry use the same coordinates.
export function createTableSizing(sizes: Record<string,number>, save: (index:number, percent:number|null)=>void) {
  let cancel: (()=>void) | undefined;

  function render(grip: HTMLElement, value?: number) {
    const block = grip.parentElement!;
    const width = value ?? 100;
    const custom = value === undefined ? '' : value+'%';
    if (grip.getAttribute('aria-valuenow') === String(width) &&
        block.style.getPropertyValue('--foglio-table-width') === custom) return;
    block.style.setProperty('--foglio-table-width',custom);
    grip.setAttribute('aria-valuenow',String(width));
    grip.setAttribute('aria-valuetext',width+'%');
  }

  function addGrip(block: HTMLElement) {
    const grip = document.createElement('span');
    grip.className = 'foglio-table-grip';
    grip.contentEditable = 'false';
    grip.tabIndex = 0;
    grip.setAttribute('role','slider');
    grip.setAttribute('aria-label','Table width');
    grip.setAttribute('aria-valuemin',String(MIN_TABLE_WIDTH));
    grip.setAttribute('aria-valuemax','100');
    grip.setAttribute('aria-description','Use the arrow keys to resize. Press Enter to reset the width.');
    // Share one keyboard control and one width value across all six hit areas.
    for (const edge of ['w','e','nw','ne','sw','se']) {
      const area = document.createElement('span');
      area.dataset.edge = edge;
      grip.append(area);
    }
    block.append(grip);

    const index = () => Number(grip.dataset.index);
    const current = () => sizes[index()] ?? 100;
    const clamp = (width:number) => Math.round(Math.max(MIN_TABLE_WIDTH,Math.min(width,100)));
    function commit(value:number|null) {
      if (value === null) delete sizes[index()];
      else sizes[index()] = value;
      render(grip,value ?? undefined);
      save(index(),value);
    }
    grip.ondblclick = event => {
      event.preventDefault();
      event.stopPropagation();
      commit(null);
    };
    grip.onkeydown = event => {
      if (cancel || event.altKey || event.ctrlKey || event.metaKey) return;
      const step = event.shiftKey ? 1 : 5;
      const keys: Record<string,number|null> = {
        ArrowLeft: current()-step, ArrowDown: current()-step, ArrowRight: current()+step,
        ArrowUp: current()+step, Home: MIN_TABLE_WIDTH, End: 100, Enter: null,
      };
      if (!Object.hasOwn(keys,event.key)) return;
      event.stopPropagation();
      event.preventDefault();
      const value = keys[event.key];
      commit(value === null ? null : clamp(value));
    };
    grip.onpointerdown = event => {
      if (!event.isPrimary || event.button!==0 || cancel) return;
      if (!(event.target instanceof HTMLElement)) return;
      const edge = event.target.dataset.edge;
      if (!edge) return;
      const direction = edge.endsWith('w') ? -1 : 1;
      event.preventDefault();
      event.stopPropagation();
      const {pointerId,clientX} = event;
      const start = current();
      const bounds = block.getBoundingClientRect();
      const available = bounds.width * 100 / start;
      const controller = new AbortController();
      const options = {signal:controller.signal, capture:true};
      let width = start;
      function finish(apply:boolean) {
        controller.abort();
        cancel = undefined;
        delete grip.dataset.dragging;
        grip.style.removeProperty('cursor');
        grip.style.removeProperty('--grab-y');
        if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
        if (apply && width!==start) commit(width);
        else render(grip,sizes[index()]);
      }
      cancel = () => finish(false);
      grip.setPointerCapture(pointerId);
      grip.dataset.dragging = edge;
      grip.style.cursor = getComputedStyle(event.target).cursor;
      grip.style.setProperty('--grab-y', (event.clientY-bounds.top)+'px');
      grip.addEventListener('pointermove', move=>{
        if (move.pointerId!==pointerId) return;
        // A centered table expands equally on both sides.
        width = clamp(start + direction*(move.clientX-clientX)*200/available);
        render(grip,width);
      },options);
      grip.addEventListener('pointerup',up=>{ if (up.pointerId===pointerId) finish(true); },options);
      grip.addEventListener('lostpointercapture',cancel,options);
      grip.addEventListener('pointercancel',cancel,options);
      window.addEventListener('blur',cancel,{signal:controller.signal});
      window.addEventListener('keydown',key=>{
        if (key.key!=='Escape') return;
        key.preventDefault();
        key.stopPropagation();
        finish(false);
      },options);
    };
    return grip;
  }

  function refresh() {
    document.querySelectorAll<HTMLElement>('.ProseMirror .milkdown-table-block, .ProseMirror .foglio-html-table')
      .forEach((block,index)=>{
        const grip = block.querySelector<HTMLElement>(':scope > .foglio-table-grip') ?? addGrip(block);
        if (grip.dataset.index !== String(index)) grip.dataset.index = String(index);
        if (!grip.hasAttribute('data-dragging')) render(grip,sizes[index]);
      });
  }
  return {refresh, destroy() { cancel?.(); }};
}
