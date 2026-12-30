import type { ResourceDescriptor } from '../types';

const bootstrap = document.querySelector<HTMLScriptElement>('script#foglio-bootstrap')!;
// Only load optional renderers from the fixed URLs supplied by the extension.
export function loadRenderer(name: 'pdf' | 'mermaid') {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = bootstrap.dataset[name]!;
    script.type = 'module';
    script.nonce = bootstrap.nonce;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(name + ' unavailable'));
    document.head.append(script);
  });
}

let pdfModule: Promise<void> | undefined;
async function renderPdf(url: string) {
  await (pdfModule ??= loadRenderer('pdf'));
  return window.foglioFirstPage(url, bootstrap.dataset.pdfWorker!);
}

let renderer: Promise<Window> | undefined;
async function startRenderer(): Promise<Window> {
  const { viewer, stencils, renderer: driver } = bootstrap.dataset;
  if (!viewer || !driver) return Promise.reject(new Error('Missing local viewer'));
  // The opaque frame cannot use VS Code's resource service worker. Load the three
  // fixed extension assets in the parent and pass only those scripts into the frame.
  const scripts = await Promise.all([viewer, stencils, driver].filter(url => url !== undefined).map(async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Local viewer script unavailable: ' + response.status);
    return response.arrayBuffer();
  }));
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.sandbox.add('allow-scripts');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:900px;visibility:hidden';
    frame.setAttribute('aria-hidden', 'true');
    const ns = bootstrap.nonce;
    // Transfer the viewer once instead of copying megabytes of source into srcdoc.
    // A second CSP blocks remote images and connections in the renderer.
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'nonce-${ns}'; style-src 'unsafe-inline'; img-src data:; font-src data:">
      <body><script nonce="${ns}">
        window.onDrawioViewerLoad=()=>{};
        window.onerror=(msg,s,l,c)=>console.warn('[Foglio] renderer',msg,l,c);
        const channel = new MessageChannel();
        channel.port1.onmessage = ({ data }) => {
          channel.port1.close();
          for (const bytes of data) {
            const script = document.createElement('script');
            script.nonce = '${ns}';
            script.textContent = new TextDecoder().decode(bytes);
            document.body.append(script);
            script.remove();
          }
          parent.postMessage({foglioReady:typeof GraphViewer==='function'}, '*');
        };
        parent.postMessage({foglioInit:true}, '*', [channel.port2]);
      </script>`;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', ready);
    };
    const fail = () => { cleanup(); frame.remove(); reject(new Error('Draw.io viewer unavailable')); };
    const timer = setTimeout(fail, 4000);
    function ready(event: MessageEvent) {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.foglioInit && event.ports[0]) {
        event.ports[0].postMessage(scripts, scripts);
        event.ports[0].close();
        return;
      }
      if (typeof event.data?.foglioReady !== 'boolean') return;
      if (!event.data.foglioReady) return fail();
      cleanup();
      resolve(frame.contentWindow!);
    }
    window.addEventListener('message', ready);
    document.body.append(frame);
  });
}

async function render(xml: string): Promise<string | null> {
  const frame = await (renderer ??= startRenderer());
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      reject(new Error('Draw.io renderer timeout'));
    }, 5000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      port1.close();
      resolve(typeof data === 'string' ? URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' })) : null);
    };
    frame.postMessage(xml, '*', [port2]);
  });
}

export function localPreviews(display: (resources: ResourceDescriptor[]) => void, fallback: () => void) {
  const current = new Map<string, ResourceDescriptor>();
  let failed = false;
  let scheduled = false;
  function refresh() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      display([...current.values()]);
    });
  }
  function release(resource?: ResourceDescriptor) {
    if (resource?.resolved?.startsWith('blob:')) URL.revokeObjectURL(resource.resolved);
  }
  return (resources: ResourceDescriptor[]) => {
    const keep = new Set(resources.map(r => r.original));
    for (const [key, value] of current) {
      if (!keep.has(key)) {
        release(value);
        current.delete(key);
      }
    }
    for (const r of resources) {
      const previous = current.get(r.original);
      if (r.revision !== undefined && previous?.revision === r.revision) continue;
      if (r.pdfUrl) {
        const next = { ...r, previewPending: true, resolved: previous?.resolved ?? null };
        current.set(r.original, next);
        void renderPdf(r.pdfUrl).catch(() => null).then(url => {
          if (current.get(r.original) !== next) {
            if (url) URL.revokeObjectURL(url);
            return;
          }
          release(previous);
          next.resolved = url;
          next.previewPending = false;
          next.pdfError = !url;
          refresh();
        });
        continue;
      }
      if (r.diagramXml === undefined) {
        release(previous);
        current.set(r.original, r);
        continue;
      }
      const { diagramXml, ...next } = r;
      next.previewPending = true;
      next.resolved = previous?.resolved ?? null;
      current.set(r.original, next);
      void render(diagramXml).then(url => {
        if (current.get(r.original) !== next) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        release(previous);
        next.resolved = url;
        next.previewPending = false;
        next.drawioPreviewStatus = url ? 'ready' : 'failed';
        if (!url) next.drawioPreviewMessage = 'Preview unavailable. Check the diagram and save it again.';
        refresh();
      }).catch(error => {
        if (failed) return;
        failed = true;
        console.warn('[Foglio] Using draw.io Desktop', error);
        fallback();
      });
    }
    refresh();
  };
}
