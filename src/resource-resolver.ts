import * as path from 'node:path';
import * as vscode from 'vscode';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import { DrawioPreviewManager } from './drawio-preview-manager';
import type { PanelState, ResourceResolutionCacheEntry } from './panel-state';
import type { ResourceDescriptor } from './types';

const parser = unified().use(remarkParse);
const mediaTypes: Record<string,string> = {
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.ico':'image/x-icon', '.apng':'image/apng', '.avif':'image/avif', '.bmp':'image/bmp', '.webp':'image/webp', '.gif':'image/gif', '.pdf':'application/pdf',
};

export class ResourceResolver {
  constructor(private readonly drawioPreviewManager: DrawioPreviewManager) {}

  public async collectResources(
    state: PanelState, markdown: string, publish: (resources: ResourceDescriptor[]) => void,
  ): Promise<void> {
    const urls = new Set<string>();
    // Plain text needs no syntax tree. Parse code fences correctly when a candidate exists.
    if (/!\[|<\s*(?:img|source)\b|\.(?:drawio|dio|pdf)\b/i.test(markdown)) {
      visit(parser.parse(markdown), node => {
        if (node.type === 'image' || (node.type === 'link' && /\.(?:(drawio|dio)(\.(svg|png))?|pdf)([?#]|$)/i.test(node.url))) {
          urls.add(node.url);
        } else if (node.type === 'html') {
          for (const value of extractHtmlResourceUrls(node.value)) urls.add(value);
        }
      });
    }
    const unique = [...urls];
    const references = JSON.stringify(unique);
    if (state.references === references && !state.invalidated.size && state.lastSent.size === unique.length) return;
    const targets = new Map<string,vscode.Uri>();
    const invalidated = state.invalidated;
    state.invalidated = new Set();
    const previous = state.resourceResolutionCache;
    const entries = new Map<string, ResourceResolutionCacheEntry>();
    const descriptors = new Map<string, ResourceDescriptor>();
    for (const url of unique) {
      const cached = previous.get(url);
      if (cached) descriptors.set(url, cached.descriptor);
    }
    const emit = () => {
      if (!state.disposed) publish([...descriptors.values()]);
    };
    const load = async (original: string) => {
      const resolved = await this.resolveResource(state, original, invalidated, targets);
      descriptors.set(original, resolved.descriptor);
      if (resolved.cacheEntry) entries.set(original, resolved.cacheEntry);
    };
    // Never queue an SVG or raster image behind a Desktop export.
    const desktop: string[] = [];
    const immediate = unique.filter(url => {
      if (state.useViewer || !/\.(?:drawio|dio|xml)(?:[?#]|$)/i.test(url)) return true;
      desktop.push(url);
      return false;
    });
    for (let i = 0; i < immediate.length && !state.disposed; i += 12) {
      await Promise.all(immediate.slice(i, i + 12).map(load));
    }
    for (const url of desktop) {
      if (state.disposed) return;
      emit();
      await load(url);
    }
    if (state.disposed) return;
    state.linkedPaths = new Set(targets.keys());
    const dirs = new Map([...targets.values()].map(uri => {
      const dir = vscode.Uri.joinPath(uri, '..');
      return [dir.toString(), dir] as const;
    }));
    for (const [key, watcher] of state.watchers) {
      if (!dirs.has(key)) {
        watcher.dispose();
        state.watchers.delete(key);
      }
    }
    for (const [key, dir] of dirs) {
      if (state.watchers.has(key)) continue;
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(dir, '*'));
      watcher.onDidChange(state.watch);
      watcher.onDidCreate(state.watch);
      watcher.onDidDelete(state.watch);
      state.watchers.set(key, watcher);
    }
    state.resourceResolutionCache = entries;
    emit();
    // Only skip later work after a complete, current publication.
    if (state.lastSent.size === descriptors.size &&
        [...descriptors].every(([key,entry]) => state.lastSent.get(key) === entry)) state.references = references;
  }

  private async resolveResource(
    state: PanelState,
    original: string,
    invalidated: Set<string>,
    targets: Map<string,vscode.Uri>,
  ): Promise<{
    descriptor: ResourceDescriptor;
    cacheEntry: ResourceResolutionCacheEntry | null;
  }> {
    if (/^[a-z][\w+.-]*:/i.test(original)) {
      if (!(vscode.workspace.isTrusted && /^https:\/\//i.test(original)) && !/^data:image\/[\w.+-]+;base64,/i.test(original)) {
        return {descriptor:missingResource(original),cacheEntry:null};
      }
      return {
        descriptor: {
          original,
          resolved: original,
          exists: true,
          isDrawio: false,
          openTarget: null,
        },
        cacheEntry: null,
      };
    }

    const [resourcePath, suffix] = splitResourceReference(original);
    const target = await state.access.target(resourcePath);
    if (!target || state.disposed) {
      return {
        descriptor: missingResource(original),
        cacheEntry: null,
      };
    }

    const {uri:targetUri,external} = target;
    targets.set(targetUri.toString(),targetUri);
    if (target.missing) return {descriptor:missingResource(original),cacheEntry:null};
    try {
      const stat = await vscode.workspace.fs.stat(targetUri);
      if (!(stat.type & vscode.FileType.File)) {
        return {
          descriptor: missingResource(original),
          cacheEntry: null,
        };
      }

      const cacheKey = this.createCacheKey(targetUri, stat, suffix);
      const cached = state.resourceResolutionCache.get(original);
      if (cached?.cacheKey === cacheKey && !invalidated.has(targetUri.toString())) {
        return {
          descriptor: cached.descriptor,
          cacheEntry: cached,
        };
      }

      const lowerPath = targetUri.path.toLowerCase();
      const extension = path.posix.extname(lowerPath);
      // An explicitly approved external file does not grant webview access to its siblings.
      const mediaUrl = async (suffix: string, revision: number) => {
        if (!external) return versionedImage(state.panel.webview.asWebviewUri(targetUri), suffix, revision);
        const mime = mediaTypes[extension];
        if (!mime) throw new Error('Unsupported media');
        return 'data:' + mime + ';base64,' + Buffer.from(await vscode.workspace.fs.readFile(targetUri)).toString('base64');
      };
      if (lowerPath.endsWith('.pdf')) {
        const revision = ++state.revision;
        const descriptor: ResourceDescriptor = {
          original, resolved: null, revision, exists: true, isDrawio: false,
          pdfUrl: await mediaUrl('', revision),
          openTarget: targetUri.toString(),
        };
        return { descriptor, cacheEntry: { cacheKey, descriptor } };
      }
      const isDrawio = /\.(drawio|dio)\.(svg|png)$/.test(lowerPath);
      // SVG and raster formats render directly. Do not copy their contents into the extension host.
      if (['.drawio','.dio','.xml'].includes(extension)) {
        if (state.useViewer && vscode.workspace.isTrusted && targetUri.scheme === 'file') {
          const fileContent = Buffer.from(await vscode.workspace.fs.readFile(targetUri)).toString('utf8');
          const descriptor: ResourceDescriptor = {
            original, resolved: null, diagramXml: fileContent, revision: ++state.revision,
            exists: true, isDrawio: true, openTarget: targetUri.toString(),
          };
          return { descriptor, cacheEntry: { cacheKey, descriptor } };
        }
        const descriptor = await this.drawioPreviewManager.resolvePreviewResource(
          state,
          original,
          suffix,
          targetUri,
          stat,
        );
        return {
          descriptor,
          cacheEntry: {
            cacheKey,
            descriptor,
          },
        };
      }

      const descriptor: ResourceDescriptor = {
        original,
        resolved: await mediaUrl(suffix, ++state.revision),
        exists: true,
        isDrawio,
        openTarget: isDrawio || targetUri.scheme === 'file' ? targetUri.toString() : null,
        drawioPreviewStatus: isDrawio ? 'ready' : undefined,
      };
      return {
        descriptor,
        cacheEntry: {
          cacheKey,
          descriptor,
        },
      };
    } catch {
      return {
        descriptor: missingResource(original),
        cacheEntry: null,
      };
    }
  }

  private createCacheKey(
    targetUri: vscode.Uri,
    stat: vscode.FileStat,
    suffix: string,
  ): string {
    return [targetUri.toString(), stat.mtime, stat.size, suffix].join(':');
  }
}

function extractHtmlResourceUrls(html: string): string[] {
  const urls: string[] = [];
  const matches = html.matchAll(/<(?:img|source)\b[^>]*\bsrc\s*=\s*(?:(['"])(.*?)\1|([^\s>]+))/gi);

  for (const match of matches) {
    const url = (match[2] ?? match[3])?.trim();
    if (url) {
      urls.push(url);
    }
  }

  return urls;
}

export async function mediaFileExists(state: PanelState, source: string): Promise<boolean> {
  const target = await state.access.target(splitResourceReference(source)[0]);
  if (!target || target.missing) return false;
  try { return Boolean((await vscode.workspace.fs.stat(target.uri)).type & vscode.FileType.File); }
  catch { return false; }
}

function splitResourceReference(raw: string): [string, string] {
  const hashIndex = raw.indexOf('#');
  const queryIndex = raw.indexOf('?');
  const cutIndex = [hashIndex, queryIndex]
    .filter((index) => index >= 0)
    .reduce((min, index) => Math.min(min, index), raw.length);

  return [raw.slice(0, cutIndex), raw.slice(cutIndex)];
}

function missingResource(original: string): ResourceDescriptor {
  return {
    original,
    resolved: null,
    exists: false,
    isDrawio: false,
    openTarget: null,
  };
}

function versionedImage(uri: vscode.Uri, suffix: string, revision: number): string {
  const hash = suffix.indexOf('#');
  const query = hash < 0 ? suffix : suffix.slice(0, hash);
  const fragment = hash < 0 ? '' : suffix.slice(hash);
  return `${uri.toString()}${query}${query ? '&' : '?'}foglio=${revision}${fragment}`;
}
