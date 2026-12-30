import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { PanelState } from './panel-state';
import type { ResourceDescriptor } from './types';

const execFileAsync = promisify(execFile);
const DRAWIO_PREVIEW_UNAVAILABLE_MESSAGE = 'Install draw.io Desktop to preview draw.io files in Foglio.';
const DRAWIO_PREVIEW_FAILED_MESSAGE = 'Cannot preview this diagram. Check the file in draw.io Desktop and save it again.';


export class DrawioPreviewManager {
  private drawioCliPathPromise: Promise<string | null> | null = null;


  public dispose(state: PanelState): void {
    void this.deletePreviewDirectory(state.drawioPreviewRoot);
  }

  public async resolvePreviewResource(
    state: PanelState,
    original: string,
    suffix: string,
    targetUri: vscode.Uri,
    targetStat: vscode.FileStat,
  ): Promise<ResourceDescriptor> {
    const fallback: ResourceDescriptor = {
      original,
      resolved: null,
      exists: true,
      isDrawio: true,
      openTarget: targetUri.toString(),
      drawioPreviewStatus: 'unavailable',
      drawioPreviewMessage: DRAWIO_PREVIEW_UNAVAILABLE_MESSAGE,
    };

    if (targetUri.scheme !== 'file') {
      return fallback;
    }

    if (!vscode.workspace.isTrusted) {
      return { ...fallback, drawioPreviewMessage: 'Open a trusted workspace to preview this diagram.' };
    }
    const cliPath = await this.findCliPath();
    if (!cliPath) {
      return fallback;
    }

    const outputKey = [
      targetUri.toString(),
      targetStat.mtime,
      targetStat.size,
    ].join(':');
    const existingOutputUri = state.drawioPreviewOutputs.get(outputKey);
    if (existingOutputUri) {
      return {
        ...fallback,
        resolved: `${state.panel.webview.asWebviewUri(existingOutputUri).toString()}${suffix}`,
        drawioPreviewStatus: 'ready',
        drawioPreviewMessage: undefined,
      };
    }

    const outputName = `${createHash('sha256').update(outputKey).digest('hex')}.svg`;
    const outputUri = vscode.Uri.joinPath(state.drawioPreviewRoot, outputName);

    try {
      await this.clearStaleOutputs(state, targetUri);
      await vscode.workspace.fs.createDirectory(state.drawioPreviewRoot);
      await execFileAsync(
        cliPath,
        [
          '--export',
          '--format',
          'svg',
          // Desktop changed page numbering in 27.0.2. The default is the first page on both versions.
          '--output',
          outputUri.fsPath,
          targetUri.fsPath,
        ],
        {
          timeout: 30000,
          windowsHide: true,
        },
      );
      await vscode.workspace.fs.stat(outputUri);
      state.drawioPreviewOutputs.set(outputKey, outputUri);

      return {
        ...fallback,
        resolved: `${state.panel.webview.asWebviewUri(outputUri).toString()}${suffix}`,
        drawioPreviewStatus: 'ready',
        drawioPreviewMessage: undefined,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[markcanvas] draw.io preview generation failed: ${message}`);
      return {
        ...fallback,
        drawioPreviewStatus: 'failed',
        drawioPreviewMessage: DRAWIO_PREVIEW_FAILED_MESSAGE,
      };
    }
  }

  private async clearStaleOutputs(state: PanelState, targetUri: vscode.Uri): Promise<void> {
    const targetPrefix = `${targetUri.toString()}:`;
    const staleEntries = Array.from(state.drawioPreviewOutputs.entries())
      .filter(([key]) => key.startsWith(targetPrefix));

    if (staleEntries.length === 0) {
      return;
    }

    await Promise.all(staleEntries.map(async ([key, uri]) => {
      state.drawioPreviewOutputs.delete(key);
      await this.deletePreviewFile(uri);
    }));
  }

  private async findCliPath(): Promise<string | null> {
    this.drawioCliPathPromise ??= this.resolveCliPath();
    return this.drawioCliPathPromise;
  }

  private async resolveCliPath(): Promise<string | null> {
    const candidates = this.getCliCandidates();
    for (const candidate of candidates) {
      if (existsSync(candidate) && await this.canExecuteCli(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  private getCliCandidates(): string[] {
    // Never implicitly search the document directory for an executable.
    const windows = process.platform === 'win32';
    const names = windows ? ['drawio.exe','draw.io.exe','diagrams.net.exe'] : ['drawio','draw.io','diagrams.net'];
    const pathCandidates = [...new Set((process.env.PATH ?? '').split(path.delimiter))]
      .filter(dir => path.isAbsolute(dir) && path.resolve(dir) !== process.cwd())
      .flatMap(dir => names.map(name => path.join(dir,name)));
    if (process.platform === 'darwin') {
      return [
        '/Applications/draw.io.app/Contents/MacOS/draw.io',
        '/Applications/diagrams.net.app/Contents/MacOS/diagrams.net',
        ...pathCandidates,
      ];
    }

    if (process.platform === 'win32') {
      return [
        ...[
          process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'draw.io', 'draw.io.exe'),
          process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'draw.io', 'draw.io.exe'),
          process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'draw.io', 'draw.io.exe'),
          process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'diagrams.net', 'diagrams.net.exe'),
          process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'diagrams.net', 'diagrams.net.exe'),
          process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'diagrams.net', 'diagrams.net.exe'),
        ].filter((candidate): candidate is string => typeof candidate === 'string'),
        ...pathCandidates,
      ];
    }

    return pathCandidates;
  }

  private async canExecuteCli(command: string): Promise<boolean> {
    try {
      await execFileAsync(command, ['--version'], {
        timeout: 10000,
        windowsHide: true,
      });
      return true;
    } catch {
      return false;
    }
  }

  private async deletePreviewDirectory(uri: vscode.Uri): Promise<void> {
    try {
      await vscode.workspace.fs.stat(uri);
      await vscode.workspace.fs.delete(uri, { recursive: true, useTrash: false });
    } catch (error) {
      if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[markcanvas] failed to clean draw.io preview files: ${message}`);
    }
  }

  private async deletePreviewFile(uri: vscode.Uri): Promise<void> {
    try {
      await vscode.workspace.fs.stat(uri);
      await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: false });
    } catch (error) {
      if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[markcanvas] failed to clean draw.io preview file: ${message}`);
    }
  }
}
