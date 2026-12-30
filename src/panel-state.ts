import {MediaAccess} from './media-access';
import { randomUUID } from 'node:crypto';
import * as vscode from 'vscode';
import type { ResourceDescriptor } from './types';

export type ResourceResolutionCacheEntry = {
  cacheKey: string;
  descriptor: ResourceDescriptor;
};

export type PanelState = {
  panel: vscode.WebviewPanel;
  access: MediaAccess;
  references?: string;
  linkedPaths: Set<string>;
  lastSent: Map<string, ResourceDescriptor>;
  useViewer: boolean;
  watch: (uri: vscode.Uri) => void;
  watchers: Map<string, vscode.FileSystemWatcher>;
  invalidated: Set<string>;
  revision: number;
  document: vscode.TextDocument;
  applyingVersion: number | null;
  disposed: boolean;
  drawioPreviewRoot: vscode.Uri;
  drawioPreviewOutputs: Map<string, vscode.Uri>;
  resourceResolutionCache: Map<string, ResourceResolutionCacheEntry>;
  documentSyncTimer: NodeJS.Timeout | null;
  refreshPending: boolean;
  documentSyncInFlight: boolean;
};

export function createPanelState(
  context: vscode.ExtensionContext,
  panel: vscode.WebviewPanel,
  document: vscode.TextDocument,
): PanelState {
  return {
    panel,
    access: new MediaAccess(document.uri),
    linkedPaths: new Set(),
    lastSent: new Map(),
    useViewer: false,
    watch: () => {},
    watchers: new Map(),
    invalidated: new Set(),
    revision: 0,
    document,
    applyingVersion: null,
    disposed: false,
    drawioPreviewRoot: vscode.Uri.joinPath(
      context.globalStorageUri,
      'drawio-preview',
      randomUUID(),
    ),
    drawioPreviewOutputs: new Map(),
    resourceResolutionCache: new Map(),
    documentSyncTimer: null,
    refreshPending: false,
    documentSyncInFlight: false,
  };
}
