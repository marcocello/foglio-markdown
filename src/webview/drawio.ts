import { PreviewBlock } from './preview-block';
import type { ResourceDescriptor, WebviewToExtensionMessage } from '../types';

type DrawioOverlayRenderOptions = {
  resourceCache: Map<string, ResourceDescriptor>;
  resolvedResourceCache: Map<string, ResourceDescriptor>;
};

type DrawioOverlayManagerOptions = {
  prepareMedia?: (image: HTMLImageElement) => boolean;
  onDetails?: (image: HTMLImageElement, source: string, button: HTMLElement) => void;
  postMessage: (message: WebviewToExtensionMessage) => void;
};

type DrawioOverlayEntry = {
  button: HTMLButtonElement;
  details?: HTMLButtonElement;
  image: HTMLImageElement;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function createOverlayButton(
  target: string,
  postMessage: (message: WebviewToExtensionMessage) => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'markcanvas-drawio-overlay-button';
  button.hidden = true;
  const filename = new URL(target).pathname.split('/').pop()!;
  button.title = 'Open ' + decodeURIComponent(filename);
  button.setAttribute('aria-label', button.title);
  button.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M14 5h5v5h-2V8.41l-6.29 6.3-1.42-1.42 6.3-6.29H14V5Zm-3 3v2H7v7h7v-4h2v6H5V8h6Z" fill="currentColor"></path>
    </svg>
  `;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    postMessage({
      type: 'openImageFile',
      target,
    });
  });

  return button;
}

function createPlaceholderButton(
  target: string,
  postMessage: (message: WebviewToExtensionMessage) => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'markcanvas-drawio-placeholder-button';
  button.textContent = 'Open draw.io file';
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    postMessage({
      type: 'openDrawioFile',
      target,
    });
  });

  return button;
}

function createPlaceholder(
  image: HTMLImageElement,
  resource: ResourceDescriptor,
  postMessage: (message: WebviewToExtensionMessage) => void,
): HTMLElement {
  const placeholder = document.createElement('div');
  placeholder.className = 'markcanvas-drawio-placeholder';
  placeholder.contentEditable = 'false';

  const title = document.createElement('strong');
  title.textContent = 'draw.io preview unavailable';
  placeholder.append(title);

  const message = document.createElement('p');
  message.textContent = resource.drawioPreviewMessage
    ?? 'Install draw.io Desktop to preview draw.io files in Foglio.';
  placeholder.append(message);

  if (image.alt) {
    const alt = document.createElement('span');
    alt.className = 'markcanvas-drawio-placeholder-alt';
    alt.textContent = image.alt;
    placeholder.append(alt);
  }

  if (resource.openTarget) {
    placeholder.append(createPlaceholderButton(resource.openTarget, postMessage));
  }

  return placeholder;
}

export function createDrawioOverlayManager(options: DrawioOverlayManagerOptions) {
  const layer = document.createElement('div');
  layer.className = 'markcanvas-drawio-overlay-layer';
  document.body.append(layer);

  const entries: DrawioOverlayEntry[] = [];
  let rafId = 0;

  const clear = (): void => {
    blockSizes.disconnect();
    while (entries.length > 0) {
      const entry = entries.pop();
      entry?.image.removeEventListener('load', scheduleSync);
      entry?.image.removeEventListener('error', scheduleSync);
      entry?.button.remove();
      entry?.details?.remove();
    }
  };

  const syncPositions = (): void => {
    rafId = 0;
    const viewportMargin = 8;
    const toolbar = document.querySelector('#foglio-controls');
    const visibleTop = Math.max(0, toolbar?.getBoundingClientRect().bottom ?? 0);

    for (const entry of entries) {
      if (!entry.image.isConnected) {
        entry.button.hidden = true;
        if (entry.details) entry.details.hidden = true;
        continue;
      }

      const rect = entry.image.getBoundingClientRect();
      const topEdge = Math.max(visibleTop, rect.top);
      const bottomEdge = Math.min(window.innerHeight, rect.bottom);
      const leftEdge = Math.max(0, rect.left);
      const rightEdge = Math.min(window.innerWidth, rect.right);
      // A tall diagram may never be half visible. Anchor in the visible intersection.
      if (!entry.image.naturalWidth || bottomEdge - topEdge < Math.min(rect.height, 32)
          || rightEdge - leftEdge < Math.min(rect.width, 32) || !rect.width || !rect.height) {
        entry.button.hidden = true;
        if (entry.details) entry.details.hidden = true;
        continue;
      }

      entry.button.hidden = false;
      const buttonWidth = entry.button.offsetWidth;
      const buttonHeight = entry.button.offsetHeight;
      const left = clamp(rightEdge - buttonWidth - viewportMargin, leftEdge, window.innerWidth - buttonWidth);
      const top = clamp(topEdge + viewportMargin, topEdge, Math.max(topEdge, bottomEdge - buttonHeight));
      if (entry.details) {
        entry.details.hidden = false;
        entry.details.style.transform = 'translate(' + Math.max(0, Math.round(left - buttonWidth - 5)) + 'px, ' + Math.round(top) + 'px)';
      }
      entry.button.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    }
  };

  const scheduleSync = (): void => {
    if (rafId !== 0) {
      return;
    }

    rafId = window.requestAnimationFrame(syncPositions);
  };

  // Expanding a reference or decoding a diagram shifts the other attachments
  // below it, even when the viewport hasn't scrolled or changed size.
  const blockSizes = new ResizeObserver(scheduleSync);

  const handleViewportChange = (): void => {
    scheduleSync();
  };

  window.addEventListener('scroll', handleViewportChange, true);
  window.addEventListener('resize', handleViewportChange);

  return {
    scheduleSync,
    render(renderOptions: DrawioOverlayRenderOptions): void {
      clear();

      for (const placeholder of Array.from(document.querySelectorAll<HTMLElement>('.milkdown .markcanvas-drawio-placeholder[data-foglio-source]'))) {
        const source = placeholder.dataset.foglioSource!;
        const resource = renderOptions.resourceCache.get(source);
        if (!resource?.resolved) continue;
        const image = document.createElement('img');
        image.alt = placeholder.querySelector('.markcanvas-drawio-placeholder-alt')?.textContent ?? '';
        image.dataset.foglioOriginal = source;
        placeholder.replaceWith(image);
      }

      for (const image of Array.from(document.querySelectorAll<HTMLImageElement>('.milkdown img'))) {
        const rawSource = image.dataset.foglioOriginal ?? image.getAttribute('src');
        if (!rawSource) {
          continue;
        }

        const resource = renderOptions.resourceCache.get(rawSource)
          ?? renderOptions.resolvedResourceCache.get(rawSource);
        if (!resource) {
          continue;
        }

        const block = PreviewBlock.forImage(image);
        if (!block &&
          resource.isDrawio
          && resource.openTarget
          && resource.drawioPreviewStatus
          && resource.drawioPreviewStatus !== 'ready'
        ) {
          const placeholder = createPlaceholder(image, resource, options.postMessage);
          placeholder.dataset.foglioSource = resource.original;
          image.replaceWith(placeholder);
          continue;
        }

        if (!resource.exists && image.dataset.foglioOriginal) image.removeAttribute('src');
        if (resource.resolved && image.getAttribute('src') !== resource.resolved) {
          image.dataset.foglioOriginal = resource.original;
          image.src = resource.resolved;
        }

        let details: HTMLButtonElement | undefined;
        if (options.prepareMedia?.(image) && !block?.hasDetails && !resource.original.startsWith('data:')) {
          details = document.createElement('button');
          details.hidden = true;
          details.type = 'button';
          details.className = 'foglio-details';
          const name = resource.original.split(/[?#]/)[0].split('/').pop() || resource.original;
          try { details.title = 'Details for ' + decodeURIComponent(name); }
          catch { details.title = 'Details for ' + name; }
          details.setAttribute('aria-label', details.title);
          details.setAttribute('aria-haspopup', 'dialog');
          details.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>';
          details.onclick = () => options.onDetails?.(image, resource.original, details!);
        }
        if (block) {
          blockSizes.observe(block.root);
          block.updateFile(image, resource, details, target => createOverlayButton(target, options.postMessage));
          continue;
        }
        if (details) layer.append(details);
        if (resource.openTarget) {
          const button = createOverlayButton(resource.openTarget, options.postMessage);
          layer.append(button);
          entries.push({ button, details, image });
        } else if (details) {
          entries.push({ button: details, image });
        } else continue;

        image.addEventListener('load', scheduleSync, { once: true });
        image.addEventListener('error', scheduleSync, { once: true });
      }

      scheduleSync();
    },
    destroy(): void {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }

      clear();
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
      layer.remove();
    },
  };
}
