import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';

declare global {
  interface Window {
    foglioFirstPage: (url: string, worker: string) => Promise<string>;
  }
}

async function startWorker(worker: string) {
  const script = await fetch(worker);
  if (!script.ok) throw new Error('Missing PDF worker');
  const url = URL.createObjectURL(new Blob([await script.arrayBuffer()], { type: 'text/javascript' }));
  try {
    GlobalWorkerOptions.workerPort = new Worker(url, { type: 'module' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

let ready: Promise<void> | undefined;
window.foglioFirstPage = async (url, worker) => {
  await (ready ??= startWorker(worker));
  const data = url.startsWith('data:application/pdf;base64,')
    ? Uint8Array.from(atob(url.slice(url.indexOf(',')+1)), ch => ch.charCodeAt(0))
    : await fetch(url).then(async response => {
      if (!response.ok) throw new Error('PDF unavailable');
      return new Uint8Array(await response.arrayBuffer());
    });
  const task = getDocument({
    data, useSystemFonts: true, useWasm: false,
    maxImageSize: 32_000_000,
  });
  const canvas = document.createElement('canvas');
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1800 / Math.max(width, height) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (!blob) throw new Error('PDF preview unavailable');
    return URL.createObjectURL(blob);
  } finally {
    canvas.width = canvas.height = 0;
    await task.destroy();
  }
};
