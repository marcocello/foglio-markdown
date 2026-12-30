import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';

export function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, scripts?: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js'));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.css'));
  const nonce = randomBytes(24).toString('base64');
  const viewer = scripts ? `data-viewer="${webview.asWebviewUri(vscode.Uri.joinPath(scripts, 'viewer-static.min.js'))}"
    data-stencils="${webview.asWebviewUri(vscode.Uri.joinPath(scripts, 'stencils.min.js'))}"
    data-renderer="${webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist/renderer.js'))}"` : '';

  const csp = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `img-src ${webview.cspSource} ${vscode.workspace.isTrusted ? 'https:' : ''} data: blob:`,
    `connect-src ${webview.cspSource} blob:`,
    "worker-src blob:",
    "frame-src 'self' about:",
    `script-src 'nonce-${nonce}'`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource} data:`,
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="${styleUri}" />
    <title>Foglio</title>
  </head>
  <body>
    <div id="app"></div>
    <script id="foglio-bootstrap" type="module" data-mermaid="${webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist/mermaid.js'))}" data-pdf="${webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist/pdf.js'))}" data-pdf-worker="${webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist/pdf.worker.js'))}" ${viewer} nonce="${nonce}" src="${scriptUri}"></script>
  </body>
</html>`;
}
