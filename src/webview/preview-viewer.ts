type Visual = HTMLImageElement | SVGSVGElement;

// Reuse the rendered result. Opening the viewer never asks the host for another file.
function snapshot(visual: Visual) {
  if (visual instanceof HTMLImageElement) return visual.currentSrc || visual.src;
  const svg = visual.cloneNode(true) as SVGSVGElement;
  const box = visual.viewBox.baseVal;
  svg.removeAttribute('style');
  svg.setAttribute('width', String(box.width || visual.clientWidth));
  svg.setAttribute('height', String(box.height || visual.clientHeight));
  return URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type:'image/svg+xml'}));
}

export function showPreview(visual: Visual, title: string, trigger: HTMLButtonElement, open?: HTMLButtonElement) {
  const dialog = document.createElement('dialog');
  dialog.className = 'foglio-viewer';
  dialog.setAttribute('aria-label', title);
  const bar = document.createElement('div');
  const label = document.createElement('span');
  label.textContent = title;
  label.title = title;
  bar.append(label);
  const stage = document.createElement('div');
  stage.className = 'foglio-viewer-stage';
  const image = new Image();
  image.alt = title;
  image.draggable = false;
  stage.append(image);
  dialog.append(bar, stage);

  let scale = 1, x = 0, y = 0;
  let drag: {id:number; left:number; top:number} | undefined;
  function sizeToStage() {
    if (!image.naturalWidth) return;
    const available = stage.getBoundingClientRect();
    const fitScale = Math.min((available.width-48)/image.naturalWidth, (available.height-48)/image.naturalHeight);
    image.width = Math.max(1, Math.round(image.naturalWidth * fitScale));
    image.height = Math.max(1, Math.round(image.naturalHeight * fitScale));
    paint();
  }
  function paint() {
    // Keep an edge of the image reachable even after a long drag.
    const limitX = (stage.clientWidth + image.clientWidth*scale)/2 - 48;
    const limitY = (stage.clientHeight + image.clientHeight*scale)/2 - 48;
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    image.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    minus.disabled = scale <= .25;
    plus.disabled = scale >= 16;
    fit.textContent = scale === 1 ? 'Fit' : Math.round(scale*100) + '%';
  }
  function zoom(factor: number, anchorX = 0, anchorY = 0) {
    const next = Math.min(16, Math.max(.25, scale * factor));
    x = anchorX + (x - anchorX) * next/scale;
    y = anchorY + (y - anchorY) * next/scale;
    scale = next;
    paint();
  }
  function reset() {
    scale = 1;
    x = y = 0;
    paint();
  }
  function control(name: string, symbol: string, action: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', name);
    button.textContent = symbol;
    button.onclick = action;
    bar.append(button);
    return button;
  }
  const minus = control('Zoom out', '−', () => zoom(1/1.25));
  const fit = control('Fit', 'Fit', reset);
  const plus = control('Zoom in', '+', () => zoom(1.25));
  if (open) control(open.title, '↗', () => { if (open.isConnected) open.click(); });
  const close = control('Close', '×', () => dialog.close());
  close.autofocus = true;
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'Escape': event.preventDefault(); dialog.close(); return;
      case '+': case '=': zoom(1.25); break;
      case '-': zoom(1/1.25); break;
      case '0': reset(); break;
      case 'ArrowLeft': x += 36; break;
      case 'ArrowRight': x -= 36; break;
      case 'ArrowUp': y += 36; break;
      case 'ArrowDown': y -= 36; break;
      default: return;
    }
    event.preventDefault();
    paint();
  };
  stage.onwheel = event => {
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * .002), event.clientX-rect.x-rect.width/2, event.clientY-rect.y-rect.height/2);
  };
  stage.onpointerdown = event => {
    if (event.button !== 0 || drag) return;
    stage.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId, left:event.clientX-x, top:event.clientY-y};
  };
  stage.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    x = event.clientX - drag.left;
    y = event.clientY - drag.top;
    paint();
  };
  stage.onlostpointercapture = () => { drag = undefined; };
  stage.ondblclick = reset;
  const url = snapshot(visual);
  const observer = new ResizeObserver(sizeToStage);
  image.onload = sizeToStage;
  image.onerror = () => { stage.textContent = 'Preview unavailable. Close and try again.'; };
  image.src = url;
  dialog.onclose = () => {
    observer.disconnect();
    if (visual instanceof SVGSVGElement) URL.revokeObjectURL(url);
    dialog.remove();
    trigger.focus({preventScroll:true});
  };
  document.body.append(dialog);
  dialog.showModal();
  observer.observe(stage);
}
