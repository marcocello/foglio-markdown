import {realpath} from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';

export const mediaExtensions = ['png','jpg','jpeg','gif','webp','svg','bmp','avif','ico','apng','drawio','dio','xml','pdf'];

function contains(root: string, file: string) {
  const relative = path.relative(root,file);
  return relative !== '..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative);
}

export type MediaTarget = {uri: vscode.Uri; external: boolean; missing?: boolean};

// Grants belong to this editor instance. Never grant a whole directory for one file.
export class MediaAccess {
  private readonly choices = new Map<string,Promise<boolean>>();
  private readonly roots: vscode.Uri[];
  private realRoots?: Promise<string[]>;
  constructor(private readonly document: vscode.Uri) {
    this.roots = [vscode.Uri.joinPath(document, '..'), ...(vscode.workspace.workspaceFolders ?? []).map(f=>f.uri)];
  }

  async picked(file: vscode.Uri) {
    if (file.scheme !== 'file') return;
    this.choices.set(await realpath(file.fsPath),Promise.resolve(true));
  }

  target(raw: string) { return this.resolveFile(raw, true); }

  // Explicit navigation can open documents. It never grants preview access to non-media files.
  linkTarget(raw: string) { return this.resolveFile(raw, false); }

  private async resolveFile(raw: string, mediaOnly: boolean): Promise<MediaTarget | null> {
    try {
      const file = decodeURIComponent(raw);
      if (/[\u0000-\u001f]|^[a-z][\w+.-]*:|^[\\/]{2}/i.test(file)) return null;
      if (mediaOnly && !mediaExtensions.includes(path.posix.extname(file).slice(1).toLowerCase())) return null;
      const uri = file.startsWith('/') ? this.document.with({path:file,query:'',fragment:''})
        : vscode.Uri.joinPath(this.document, '..', file);
      const roots = this.roots.filter(r => r.scheme===uri.scheme && r.authority===uri.authority);
      if (uri.scheme !== 'file') {
        return roots.some(r=>uri.path.startsWith(r.path.replace(/\/$/,'')+'/')) ? {uri,external:false} : null;
      }
      this.realRoots ??= Promise.all(roots.map(r=>realpath(r.fsPath).catch(()=>'')));
      const allowedRoots = await this.realRoots;
      const inScope = (canonical: string) => roots.some((root,i) => allowedRoots[i] &&
        contains(root.fsPath,uri.fsPath) && contains(allowedRoots[i],canonical));
      let canonical: string;
      try {
        canonical = await realpath(uri.fsPath);
      } catch {
        // Keep watching the parent across a delete followed by an atomic replacement.
        const parent = await realpath(path.dirname(uri.fsPath));
        return inScope(parent) ? {uri,external:false,missing:true} : null;
      }
      if (inScope(canonical)) return {uri,external:false};
      let choice = this.choices.get(canonical);
      if (!choice) {
        const allow = 'Allow';
        choice = Promise.resolve(vscode.window.showWarningMessage(
          mediaOnly ? 'Foglio · Attachment outside the workspace' : 'Foglio · Link outside the workspace',
          {modal:true,detail:canonical+'\n\nAllow Foglio to read this file until you close the note?'},allow,
        )).then(answer=>answer===allow);
        this.choices.set(canonical,choice);
      }
      if (!await choice) return null;
      return {uri:vscode.Uri.file(canonical), external:true};
    } catch { return null; }
  }
}
