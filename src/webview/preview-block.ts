import type { ResourceDescriptor } from '../types';
import { showPreview } from './preview-viewer';

const formats = {
  drawio: ['draw.io', 'M3 3h7v6H3z M14 15h7v6h-7z M6 9v9h8'],
  mermaid: ['Mermaid', 'M8 3h8v6H8z M2 16h7v5H2z M15 16h7v5h-7z M12 9v3m-7 4v-4h14v4'],
  pdf: ['PDF', 'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6m-6 4h4'],
  svg: ['SVG', 'M3 17C3 1 21 1 21 17 M1 17h4v4H1z M19 17h4v4h-4z M6 5h12'],
  png: ['PNG', 'M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M15 9h1'],
};
type Kind = keyof typeof formats;
const attachments = new WeakMap<HTMLImageElement, PreviewBlock>();
const diagrams = new WeakMap<HTMLElement, PreviewBlock>();

function icon(path: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('foglio-preview-icon');
  const line = document.createElementNS(svg.namespaceURI, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
}

function control(name: string, action: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.onclick = action;
  return button;
}

function filename(source: string) {
  const name = source.split(/[?#]/)[0].split(/[\\/]/).pop() || source;
  try { return decodeURIComponent(name); } catch { return name; }
}

// The block owns presentation only. ProseMirror owns references and Milkdown owns fenced code.
export class PreviewBlock {
  private actions = document.createElement('span');
  private status = document.createElement('span');
  private expand: HTMLButtonElement;
  private open?: HTMLButtonElement;
  private target?: string | null;
  private details?: HTMLButtonElement;
  get hasDetails() { return !!this.details; }
  private lastDiagram?: SVGSVGElement;

  private constructor(readonly root: HTMLElement, header: HTMLElement, kind: Kind, file?: string, editLink = false) {
    const [format, path] = formats[kind];
    root.classList.add('foglio-preview-block');
    root.dataset.kind = kind;
    header.classList.add('foglio-preview-header');
    header.prepend(icon(path));
    if (file) {
      const label = document.createElement('span');
      label.textContent = format;
      const name = document.createElement('button');
      name.type = 'button';
      name.onkeydown = event => event.stopPropagation();
      name.setAttribute('aria-label', (editLink ? 'Edit Markdown link for ' : 'Edit Markdown image for ') + file);
      if (editLink) name.dataset.link = 'true';
      name.className = 'foglio-preview-name';
      name.textContent = file;
      header.append(label, name);
    }
    this.actions.className = 'foglio-preview-actions';
    for (const type of ['mousedown','click','keydown']) {
      this.actions.addEventListener(type, event => event.stopPropagation());
    }
    this.expand = control('Expand', () => {
      const visual = root.querySelector<HTMLImageElement | SVGSVGElement>('img, .mermaid-preview svg');
      if (visual) showPreview(visual, kind === 'pdf' ? file + ' · Page 1' : file ?? format, this.expand, this.open);
    });
    this.expand.setAttribute('aria-haspopup', 'dialog');
    this.expand.setAttribute('aria-label', 'Expand');
    this.expand.title = 'Expand';
    this.expand.replaceChildren(icon('M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6'));
    this.actions.append(this.expand);
    header.append(this.actions);
    this.status.className = 'foglio-preview-status';
    this.status.setAttribute('role','status');
    header.after(this.status);
    this.state('Loading…', false);
  }

  private state(message: string, ready: boolean) {
    if (this.status.textContent !== message) {
      this.status.textContent = message;
      this.status.dataset.updating = String(message === 'Updating…');
    }
    this.expand.disabled = !ready;
  }

  private source(toggle: () => boolean, visible = false) {
    const button = control('Source', () => {
      const visible = toggle();
      button.textContent = visible ? 'Hide source' : 'Source';
      button.setAttribute('aria-expanded', String(visible));
    });
    if (visible) button.textContent = 'Hide source';
    button.setAttribute('aria-expanded',String(visible));
    this.actions.prepend(button);
  }

  static attachment(image: HTMLImageElement, kind: Kind, reference: () => string, editLink = false) {
    const root = document.createElement('span');
    root.contentEditable = 'false';
    const header = document.createElement('span');
    root.append(header, image);
    const block = new PreviewBlock(root, header, kind, filename(image.dataset.foglioOriginal!), editLink);
    if (kind === 'drawio') {
      const text = document.createElement('span');
      text.className = 'foglio-drawio-source';
      text.hidden = true;
      image.before(text);
      block.source(() => {
        if (text.hidden) text.textContent = reference();
        text.hidden = !text.hidden;
        return !text.hidden;
      });
    }
    attachments.set(image, block);
    return root;
  }

  static forImage(image: HTMLImageElement) { return attachments.get(image); }

  updateFile(image: HTMLImageElement, resource: ResourceDescriptor, details: HTMLButtonElement | undefined,
             createOpen: (target: string) => HTMLButtonElement) {
    // Keep focused controls mounted when other resources or the document change.
    if (this.target !== resource.openTarget) {
      this.open?.remove();
      this.target = resource.openTarget;
      this.open = this.target ? createOpen(this.target) : undefined;
      if (this.open) {
        this.open.hidden = false;
        this.actions.append(this.open);
      }
    }
    if (details && !this.details) {
      details.hidden = false;
      this.details = details;
      this.expand.after(details);
    }
    const failed = !resource.exists || resource.pdfError ||
      (resource.drawioPreviewStatus && resource.drawioPreviewStatus !== 'ready');
    const error = this.root.dataset.kind === 'pdf' ? 'PDF preview unavailable'
      : resource.drawioPreviewMessage || 'Preview unavailable. Check the file path.';
    if (failed || !resource.resolved) {
      image.onload = image.onerror = null;
      image.hidden = true;
      this.state(failed ? error : 'Loading…', false);
      return;
    }
    const update = () => {
      const ready = image.naturalWidth > 0;
      image.hidden = !ready;
      const message = ready ? '' : image.complete ? error : 'Loading…';
      this.state(ready && resource.previewPending ? 'Updating…' : message, ready);
    };
    image.onload = image.onerror = update;
    update();
  }

  static mermaid(preview: HTMLElement) {
    const root = preview.closest<HTMLElement>('.milkdown-code-block')!;
    const existing = diagrams.get(root);
    if (existing) return existing;
    const header = root.querySelector<HTMLElement>('.tools')!;
    const block = new PreviewBlock(root, header, 'mermaid');
    diagrams.set(root, block);
    // Delegate editing and copying to the code block's own Vue controls.
    block.source(() => {
      const show = !!root.querySelector('.codemirror-host.hidden');
      header.querySelector<HTMLButtonElement>('.preview-toggle-button')?.click();
      return show;
    }, !root.querySelector('.codemirror-host.hidden'));
    block.actions.append(control('Copy', () => header.querySelector<HTMLButtonElement>('.copy-button')?.click()));
    // Milkdown reuses the same node view when the user changes language.
    const observer = new MutationObserver(() => {
      if (root.querySelector('.mermaid-preview')) return;
      observer.disconnect();
      diagrams.delete(root);
      root.classList.remove('foglio-preview-block');
      delete root.dataset.kind;
      header.classList.remove('foglio-preview-header');
      header.querySelector('.foglio-preview-icon')?.remove();
      block.actions.remove();
      block.status.remove();
    });
    observer.observe(root, {childList:true});
    return block;
  }

  renderDiagram(preview: HTMLElement, svg?: string, error?: string) {
    if (svg) {
      preview.innerHTML = svg;
      this.lastDiagram = preview.querySelector('svg') ?? undefined;
    } else if (this.lastDiagram && !preview.contains(this.lastDiagram)) {
      preview.replaceChildren(this.lastDiagram);
    }
    const loading = this.lastDiagram ? 'Updating…' : 'Loading…';
    if (error && this.lastDiagram) error = 'Showing the last valid diagram. ' + error;
    this.state(error || (svg ? '' : loading), !!this.lastDiagram);
  }
}
