import { applyWidth, prepareMedia, readMedia, setMediaWidth } from './media';

// A single frame outside contenteditable survives resource refreshes and never
// enters the Markdown, clipboard, or exported document.
export function installMediaResize(sync: () => void, commit: () => void, details: (image: HTMLImageElement) => void) {
  const frame = document.createElement('div');
  frame.className = 'foglio-resize';
  frame.hidden = true;
  frame.setAttribute('aria-hidden', 'true');
  for (const edge of ['n','e','s','w','ne','nw','se','sw']) {
    const handle = document.createElement('span');
    handle.dataset.edge = edge;
    handle.title = 'Drag to resize · Double-click to reset to Auto';
    frame.append(handle);
  }
  const label = document.createElement('output');
  label.className = 'foglio-resize-label';
  frame.append(label);
  document.body.append(frame);

  let active: HTMLImageElement | undefined;
  let drag: { id: number; x: number; y: number; edge: string; width: number; height: number;
    available: number; value?: number; centered: boolean } | undefined;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  function position() {
    if (!active?.isConnected || !active.naturalWidth || !active.width || document.querySelector('dialog[open]')) {
      frame.hidden = true;
      return;
    }
    const box = active.getBoundingClientRect();
    frame.hidden = false;
    frame.style.transform = 'translate(' + box.left + 'px,' + box.top + 'px)';
    frame.style.width = box.width + 'px';
    frame.style.height = box.height + 'px';
    frame.classList.toggle('compact',box.height < 38);
    label.style.top = Math.min(Math.max(8, innerHeight - box.top - 42), Math.max(8,box.height - 38)) + 'px';
  }
  const observer = new ResizeObserver(position);
  function show(image?: HTMLImageElement) {
    if (active === image) return;
    observer.disconnect();
    active = image;
    if (image) observer.observe(image);
    position();
  }
  function finish(save: boolean) {
    if (!drag || !active) return;
    const { id, value } = drag;
    drag = undefined;
    if (frame.hasPointerCapture(id)) frame.releasePointerCapture(id);
    delete active.dataset.adjusting;
    delete frame.dataset.dragging;
    frame.style.cursor = '';
    if (save && value !== undefined) setMediaWidth(active, value, commit);
    prepareMedia(active);
    sync();
    position();
  }
  function start(event: PointerEvent, image: HTMLImageElement, edge: string) {
    if (drag || !event.isPrimary || event.button !== 0 || !readMedia(image)) return;
    event.preventDefault();
    event.stopPropagation();
    show(image);
    const box = image.getBoundingClientRect();
    const parent = image.parentElement!;
    const style = getComputedStyle(parent);
    const available = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (!available || !box.width || !box.height) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, edge,
      width: box.width, height: box.height, available,
      centered: image.classList.contains('foglio-diagram') || style.textAlign === 'center' };
    image.dataset.adjusting = 'true';
    frame.setPointerCapture(event.pointerId);
    frame.style.cursor = edge + '-resize';
  }
  document.addEventListener('pointerdown', event => {
    const target = event.target;
    if (active && target instanceof HTMLElement && target.dataset.edge && frame.contains(target)) {
      start(event,active,target.dataset.edge);
    } else if (target instanceof HTMLImageElement && readMedia(target)) {
      show(target);
      const rect = target.getBoundingClientRect();
      const hit = event.pointerType === 'touch' ? 12 : 6;
      const x = event.clientX-rect.left, y = event.clientY-rect.top;
      const edge = (y<hit?'n':rect.height-y<hit?'s':'') + (x<hit?'w':rect.width-x<hit?'e':'');
      if (edge) start(event,target,edge);
    }
  }, options);
  document.addEventListener('pointermove', event => {
    if (!drag) {
      const target = event.target;
      if (target instanceof Element && (frame.contains(target) || target.closest('.foglio-details,.markcanvas-drawio-overlay-button'))) return;
      show(target instanceof HTMLImageElement && readMedia(target) ? target : undefined);
      return;
    }
    if (!active?.isConnected) return finish(false);
    if (event.pointerId !== drag.id) return;
    const { edge, width, height, available } = drag;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (drag.value === undefined && Math.hypot(dx,dy) < 3) return;
    // Project the pointer movement onto the original diagonal. A centered
    // image grows on both sides, so its horizontal handle moves half as far.
    const vx = (edge.includes('e') ? 1 : edge.includes('w') ? -1 : 0) * (drag.centered ? 0.5 : 1);
    const vy = (edge.includes('s') ? 1 : edge.includes('n') ? -1 : 0) * height / width;
    const next = width + (vx * dx + vy * dy) / (vx * vx + vy * vy);
    drag.value = Math.max(10, Math.min(100, Math.round(100 * next / available)));
    frame.dataset.dragging = 'true';
    label.value = drag.value + '%';
    applyWidth(active, drag.value);
    position();
    sync();
  }, options);
  frame.addEventListener('pointerup', e => { if (drag?.id === e.pointerId) finish(true); });
  frame.addEventListener('lostpointercapture', () => finish(false));
  frame.addEventListener('pointercancel', () => finish(false));
  window.addEventListener('keydown', e => {
    if (!drag || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(false);
  },options);
  window.addEventListener('blur', () => { finish(false); show(); },options);
  window.addEventListener('scroll', position, options);
  window.addEventListener('resize', position, options);
  document.addEventListener('pointerout', e => { if (!drag && !e.relatedTarget) show(); },options);
  document.addEventListener('dblclick', event => {
    const target = event.target;
    if (target instanceof HTMLImageElement && readMedia(target)) {
      event.preventDefault();
      event.stopPropagation();
      show();
      details(target);
    } else if (active && target instanceof HTMLElement && frame.contains(target)) {
      event.preventDefault();
      event.stopPropagation();
      setMediaWidth(active, 0, commit);
      sync();
      position();
    }
  },options);
  return () => { finish(false); observer.disconnect(); controller.abort(); frame.remove(); };
}
