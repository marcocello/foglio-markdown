import * as path from 'node:path';
import * as vscode from 'vscode';

import {mediaExtensions} from './media-access';

export type ImageInsertionResult = {
  ok: boolean;
  cancelled?: boolean;
  markdown?: string;
  source?: string;
  error?: string;
};

export async function promptForImageInsertion(documentUri: vscode.Uri, replace = false, picked?: (file: vscode.Uri) => Promise<void>): Promise<ImageInsertionResult> {
  try {
    const defaultUri = vscode.Uri.joinPath(documentUri, '..');
    const selection = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      defaultUri,
      filters: {
        'Images, diagrams and PDFs': mediaExtensions,
      },
      openLabel: replace ? 'Choose file' : 'Insert',
    });

    const imageUri = selection?.[0];
    if (!imageUri) {
      return {
        ok: false,
        cancelled: true,
      };
    }

    await picked?.(imageUri);
    return {
      ok: true,
      source: relativeSource(documentUri, imageUri),
      markdown: buildMarkdownImage(documentUri, imageUri),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to select image.',
    };
  }
}

function relativeSource(documentUri: vscode.Uri, imageUri: vscode.Uri): string {
  const documentDirectory = path.posix.dirname(documentUri.path);
  return (path.posix.relative(documentDirectory, imageUri.path) || path.posix.basename(imageUri.path))
    .replace(/[%#?<>\\\r\n]/g, encodeURIComponent);
}

function buildMarkdownImage(documentUri: vscode.Uri, imageUri: vscode.Uri): string {
  const relativePath = relativeSource(documentUri, imageUri);
  const altText = path.posix.basename(imageUri.path, path.posix.extname(imageUri.path));
  const destination = /[\s()]/.test(relativePath) ? `<${relativePath}>` : relativePath;
  const escapedAltText = altText.replace(/[\\[\]]/g, '\\$&');
  const prefix = /\.pdf$/i.test(imageUri.path) ? "" : "!";
  return `${prefix}[${escapedAltText}](${destination})`;
}

export async function openOriginal(uri: vscode.Uri): Promise<void> {
  if (uri.scheme === 'file' && /\.pdf$/i.test(uri.path)) {
    if (!await vscode.env.openExternal(uri)) throw new Error('Could not open the PDF.');
    return;
  }
  await vscode.commands.executeCommand('vscode.open', uri, { preview: false });
}
