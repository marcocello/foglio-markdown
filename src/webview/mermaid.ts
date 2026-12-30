import mermaid from 'mermaid';

declare global {
  interface Window {
    foglioMermaid: typeof mermaid;
  }
}

window.foglioMermaid = mermaid;
