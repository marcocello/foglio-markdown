// Runs in an opaque sandbox. Only the local Draw.io viewer is loaded, never user scripts.
type DiagramViewer = {
  graph: {
    getSvg(background: string | null, scale: number, border: number): SVGElement;
    destroy(): void;
  };
};
declare const GraphViewer: new (container: HTMLElement, xml: Element, options: object) => DiagramViewer;
declare const mxUtils: { parseXml(value: string): Document };

window.addEventListener('message', event => {
  if (event.source !== parent || !event.ports[0]) return;
  const port = event.ports[0];
  const container = document.createElement('div');
  document.body.append(container);
  let viewer: DiagramViewer | undefined;
  try {
    const xml = mxUtils.parseXml(event.data);
    if (!['mxfile', 'mxGraphModel', 'diagram'].includes(xml.documentElement.nodeName)) {
      throw new Error('Invalid diagram XML');
    }
    viewer = new GraphViewer(container, xml.documentElement, {
      nav: false, toolbar: '', lightbox: false, page: 0, 'auto-fit': false, 'auto-crop': true,
    });
    const svg = viewer.graph.getSvg(null, 1, 1);
    port.postMessage(new XMLSerializer().serializeToString(svg));
  } catch (error) {
    console.warn('[Foglio] Diagram error', String(error));
    port.postMessage(null);
  } finally {
    viewer?.graph.destroy();
    container.remove();
    port.close();
  }
});
