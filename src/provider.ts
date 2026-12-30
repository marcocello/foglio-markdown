import { isWebviewMessage, normalizeTypography, type Typography } from './types';
import { exportDocument } from './export-document';
import * as vscode from 'vscode';
import { DrawioPreviewManager } from './drawio-preview-manager';
import { getWebviewHtml } from './html';
import { openOriginal, promptForImageInsertion } from './image-insertion';
import { createPanelState, type PanelState } from './panel-state';
import { ResourceResolver, mediaFileExists } from './resource-resolver';
import type {
  ExtensionToWebviewMessage,
} from './types';

const DOCUMENT_SYNC_DEBOUNCE_MS = 90;
type PreviewTheme = 'system' | 'light' | 'dark';

export class RenderedMarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'foglio.editor';

  private readonly drawioPreviewManager: DrawioPreviewManager;
  private readonly resourceResolver: ResourceResolver;

  private typography: Typography;
  private readonly typographyChanged = new vscode.EventEmitter<Typography>();
  private readonly storedWidthChanged = new vscode.EventEmitter<void>();
  private fallbackWidth: boolean | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.typography = normalizeTypography(context.globalState.get<Typography>('typography'));
    context.subscriptions.push(this.typographyChanged, this.storedWidthChanged);
    this.drawioPreviewManager = new DrawioPreviewManager();
    this.resourceResolver = new ResourceResolver(this.drawioPreviewManager);
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    const sizeKey = 'tableSizes:' + document.uri.toString();
    const tableKey = 'manualTables:' + document.uri.toString();
    const viewer = vscode.extensions.getExtension('hediet.vscode-drawio');
    const scripts = viewer && vscode.Uri.joinPath(viewer.extensionUri, 'drawio/src/main/webapp/js');
    const state = createPanelState(this.context, panel, document);
    const localResourceRoots = [
      ...(scripts ? [scripts] : []),
      vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
      state.drawioPreviewRoot,
      vscode.Uri.joinPath(document.uri, '..'),
      ...(vscode.workspace.workspaceFolders?.map((folder) => folder.uri) ?? []),
    ];
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots,
    };
    panel.webview.html = getWebviewHtml(panel.webview, this.context.extensionUri, scripts);

    state.useViewer = !!scripts;

    const documentSubscription = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.uri.toString() !== document.uri.toString()) {
        return;
      }

      if (!event.contentChanges.length) return;
      const origin = state.applyingVersion === document.version ? 'self' : 'external';
      state.applyingVersion = null;
      this.sendText(state, origin);
    });

    const typographySubscription = this.typographyChanged.event(typography => {
      this.postMessage(state, {type: 'typographyChanged', typography});
    });
    const themeSubscription = vscode.window.onDidChangeActiveColorTheme(() => {
      this.postMessage(state, {
        type: 'themeChanged',
        themeKind: this.getThemeKind(vscode.window.activeColorTheme),
      });
    });
    const sendWidth = () => this.postMessage(state, {
      type: 'pageWidthChanged', wide: this.isFullWidth(document.uri),
    });
    const storedWidthSubscription = this.storedWidthChanged.event(sendWidth);
    const sendLinkModifier = () => this.postMessage(state, {
      type: 'linkModifier',
      alt: vscode.workspace.getConfiguration('editor', document).get('multiCursorModifier') === 'ctrlCmd',
    });
    const settingsSubscription = vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('editor.multiCursorModifier', document)) sendLinkModifier();
      if (event.affectsConfiguration('foglio.pageWidth', document.uri)) sendWidth();
      if (event.affectsConfiguration('foglio.previewTheme', document.uri)) {
        this.postMessage(state, {
          type: 'previewThemeChanged',
          previewTheme: this.getConfiguredPreviewTheme(document.uri),
        });
      }
    });

    // Send asset changes separately so a preview refresh cannot reset the selection or pending edits.
    const watch = (uri: vscode.Uri) => {
      const key = uri.toString();
      if (!state.linkedPaths.has(key)) return;
      state.invalidated.add(key);
      this.scheduleResources(state, 40);
    };
    const recheck = () => {
      // Messages sent to a hidden webview can be discarded. Replay when the tab becomes visible.
      state.lastSent.clear();
      state.references = undefined;
      this.scheduleResources(state, 10);
    };
    const saved = vscode.workspace.onDidSaveTextDocument(doc => {
      if (doc === document) this.postMessage(state, {type:'documentSaved',version:doc.version});
      watch(doc.uri);
    });
    const visible = panel.onDidChangeViewState(() => {
      if (panel.visible) {
        sendWidth();
        recheck();
      }
    });
    const focused = vscode.window.onDidChangeWindowState(window => {
      if (window.focused && panel.visible) recheck();
    });
    const trust = vscode.workspace.onDidGrantWorkspaceTrust(() => {
      state.resourceResolutionCache.clear();
      recheck();
    });
    state.watch = watch;
    panel.onDidDispose(() => {
      for (const watcher of state.watchers.values()) watcher.dispose();
      visible.dispose();
      focused.dispose();
      saved.dispose();
      trust.dispose();
      state.disposed = true;
      if (state.documentSyncTimer) {
        clearTimeout(state.documentSyncTimer);
        state.documentSyncTimer = null;
      }
      this.drawioPreviewManager.dispose(state);
      documentSubscription.dispose();
      themeSubscription.dispose();
      typographySubscription.dispose();
      storedWidthSubscription.dispose();
      settingsSubscription.dispose();
    });

    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (state.disposed || !isWebviewMessage(message)) return;
      switch (message.type) {
        case 'exportDocument':
          try {
            await exportDocument(document.uri, message);
          } catch (error) {
            void vscode.window.showErrorMessage('Foglio · ' + (error instanceof Error ? error.message : 'Export failed.'));
          } finally {
            if (!state.disposed) this.postMessage(state, { type: 'exportFinished' });
          }
          return;
        case 'setTypography': {
          const typography = normalizeTypography(message.typography);
          this.typography = typography;
          this.typographyChanged.fire(typography);
          await this.context.globalState.update('typography', typography);
          return;
        }
        case 'setWidePage':
          try {
            await this.savePageWidth(message.wide);
          } catch (error) {
            console.warn('[Foglio] Could not update page width', error);
            sendWidth();
            void vscode.window.showErrorMessage('Foglio could not save the page width. Check your VS Code settings.');
          }
          return;
        case 'setTableSize': {
          const { index, percent } = message;
          const sizes = { ...this.context.workspaceState.get<Record<string, number>>(sizeKey, {}) };
          if (percent === null) delete sizes[index];
          else sizes[index] = percent;
          try {
            await this.context.workspaceState.update(sizeKey, Object.keys(sizes).length ? sizes : undefined);
          } catch {
            void vscode.window.showErrorMessage('Foglio could not save the table width in this workspace.');
          }
          return;
        }
        case 'setTableMode': {
          const { index, units } = message;
          const modes = { ...this.context.workspaceState.get<Record<string, string>>(tableKey, {}) };
          if (units === null) delete modes[index];
          else modes[index] = units.join(',');
          await this.context.workspaceState.update(tableKey, Object.keys(modes).length ? modes : undefined);
          return;
        }
        case 'viewerUnavailable':
          if (state.useViewer) {
            state.useViewer = false;
            state.resourceResolutionCache.clear();
            recheck();
          }
          return;
        case 'applyMarkdown':
          await this.applyMarkdown(state, message.markdown, message.version);
          return;
        case 'saveDocument':
          if (message.version === document.version && document.isDirty) {
            if (!await document.save()) void vscode.window.showErrorMessage('Foglio could not save the document.');
          }
          return;
        case 'setPreviewTheme':
          await this.setPreference('previewTheme', message.previewTheme);
          return;
        case 'followLink':
          try {
            const href = message.href.trim();
            if (/^(?:https?:|mailto:|tel:)/i.test(href)) {
              await vscode.commands.executeCommand('vscode.open', vscode.Uri.parse(href, true));
              return;
            }
            const [file] = href.split(/[?#]/);
            const target = file && await state.access.linkTarget(file);
            if (!target || target.missing || state.disposed) throw new Error();
            const fragment = href.includes('#') ? decodeURIComponent(href.slice(href.indexOf('#') + 1)) : '';
            await openOriginal(fragment ? target.uri.with({fragment}) : target.uri);
          } catch {
            void vscode.window.showWarningMessage('Foglio could not open this link. Check its address and file permissions.');
          }
          return;
        case 'openImageFile':
        case 'openDrawioFile':
          await this.openResource(state, message.target);
          return;
        case 'mediaSource': {
          const { id, source } = message;
          if (source === undefined) {
            const result = await promptForImageInsertion(document.uri, true, file=>state.access.picked(file));
            this.postMessage(state, { type: 'mediaSourceResult', id, source: result.source, error: result.error });
          } else {
            const valid = typeof source === 'string' && await mediaFileExists(state, source);
            this.postMessage(state, { type: 'mediaSourceResult', id, source,
              error: valid ? undefined : 'File not found. Check the file path.' });
          }
          return;
        }
        case 'requestImageInsertion':
          await this.promptForImageInsertion(state);
          return;
        case 'reportRenderError':
          console.warn(`[markcanvas] ${message.source}: ${message.message}`);
          return;
      }
    });

    // Start editing immediately, even when desktop Draw.io takes time to start.
    this.postMessage(state, {
      type: 'initDocument',
      typography: this.typography,
      widePage: this.isFullWidth(document.uri),
      tableSizes: this.context.workspaceState.get<Record<string, number>>(sizeKey, {}),
      manualTables: this.context.workspaceState.get<Record<string, string>>(tableKey, {}),
      payload: { uri: document.uri.toString(), version: document.version, markdown: document.getText() },
    });
    sendLinkModifier();
    this.scheduleResources(state, 0);
    this.postMessage(state, {
      type: 'themeChanged',
      themeKind: this.getThemeKind(vscode.window.activeColorTheme),
    });
    this.postMessage(state, {
      type: 'previewThemeChanged',
      previewTheme: this.getConfiguredPreviewTheme(document.uri),
    });
  }

  private postMessage(state: PanelState, message: ExtensionToWebviewMessage): void {
    if (state.disposed) {
      return;
    }

    try {
      void state.panel.webview.postMessage(message);
    } catch {
      state.disposed = true;
    }
  }

  private sendText(state: PanelState, origin: 'self' | 'external'): void {
    const { document } = state;
    this.postMessage(state, {
      type: 'replaceDocument', origin,
      payload: { uri: document.uri.toString(), version: document.version, markdown: document.getText() },
    });
    this.scheduleResources(state);
  }

  private scheduleResources(state: PanelState, delay = DOCUMENT_SYNC_DEBOUNCE_MS): void {
    if (state.disposed) return;
    if (state.documentSyncInFlight) {
      state.refreshPending = true;
      return;
    }
    if (state.documentSyncTimer) clearTimeout(state.documentSyncTimer);
    state.documentSyncTimer = setTimeout(async () => {
      state.documentSyncTimer = null;
      state.documentSyncInFlight = true;
      const { version } = state.document;
      try {
        await this.resourceResolver.collectResources(state, state.document.getText(), resources => {
          if (state.document.version !== version) return;
          const same = (r: typeof resources[number]) => state.lastSent.get(r.original) === r;
          if (state.lastSent.size === resources.length && resources.every(same)) return;
          // Do not resend large unchanged XML files when a different diagram changes.
          const payload = resources.map(r => r.diagramXml && same(r) ? { ...r, diagramXml: undefined } : r);
          state.lastSent = new Map(resources.map(r => [r.original, r]));
          this.postMessage(state, { type: 'resourcesChanged', resources: payload });
        });
      } catch (error) {
        console.warn('[Foglio] Cannot update diagram previews', error);
      } finally {
        state.documentSyncInFlight = false;
        if (state.refreshPending) {
          state.refreshPending = false;
          this.scheduleResources(state);
        }
      }
    }, delay);
  }

  private async applyMarkdown(
    state: PanelState,
    markdown: string,
    version: number,
  ): Promise<void> {
    if (version !== state.document.version) {
      this.sendText(state, 'external');
      return;
    }

    if (markdown === state.document.getText()) {
      return;
    }

    const edit = new vscode.WorkspaceEdit();
    const lastLine = Math.max(state.document.lineCount - 1, 0);
    const lastCharacter = state.document.lineCount > 0
      ? state.document.lineAt(lastLine).range.end.character
      : 0;
    edit.replace(
      state.document.uri,
      new vscode.Range(0, 0, lastLine, lastCharacter),
      markdown,
    );

    state.applyingVersion = version + 1;
    if (!await vscode.workspace.applyEdit(edit)) {
      state.applyingVersion = null;
      this.sendText(state, 'external');
    }
  }

  private async openResource(state: PanelState, target: string): Promise<void> {
    try {
      if (!target || ![...state.lastSent.values()].some(resource => resource.openTarget === target)) {
        throw new Error('This reference is no longer in the document.');
      }
      const uri = vscode.Uri.parse(target);
      await openOriginal(uri);
      await this.postOpenResourceResult(state, true, target);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to open resource.';
      await this.postOpenResourceResult(state, false, target, message);
    }
  }

  private async postOpenResourceResult(
    state: PanelState,
    ok: boolean,
    target: string | null,
    error?: string,
  ): Promise<void> {
    this.postMessage(state, {
      type: 'openResourceResult',
      ok,
      target,
      error,
    });
  }

  private async promptForImageInsertion(state: PanelState): Promise<void> {
    const result = await promptForImageInsertion(state.document.uri, false, file=>state.access.picked(file));
    this.postMessage(state, {
      type: 'insertImageResult',
      ...result,
    });
  }

  private getThemeKind(theme: vscode.ColorTheme): 'light' | 'dark' | 'hc' {
    switch (theme.kind) {
      case vscode.ColorThemeKind.Light:
        return 'light';
      case vscode.ColorThemeKind.HighContrast:
      case vscode.ColorThemeKind.HighContrastLight:
        return 'hc';
      default:
        return 'dark';
    }
  }

  private getConfiguredPreviewTheme(resource: vscode.Uri): PreviewTheme {
    const value = vscode.workspace
      .getConfiguration('foglio', resource)
      .get<string>('previewTheme');
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
  }

  private isFullWidth(resource: vscode.Uri): boolean {
    const config = vscode.workspace.getConfiguration('foglio', resource);
    const stored = this.fallbackWidth ?? this.context.globalState.get<boolean>('widePage');
    if (stored !== undefined) {
      const width = config.inspect('pageWidth');
      if (width?.workspaceValue === undefined && width?.globalValue === undefined) return stored;
    }
    return config.get('pageWidth') === 'full';
  }

  private async savePageWidth(wide: boolean): Promise<void> {
    const width = vscode.workspace.getConfiguration('foglio').inspect('pageWidth');
    const hasOverride = width?.workspaceValue !== undefined || width?.globalValue !== undefined;
    if (width?.defaultValue !== undefined || hasOverride) {
      try {
        await this.setPreference('pageWidth', wide ? 'full' : 'standard');
        if (width?.workspaceValue === undefined) {
          this.fallbackWidth = undefined;
          if (this.context.globalState.get('widePage') !== undefined) {
            await this.context.globalState.update('widePage', undefined);
          }
        }
        return;
      } catch (error) {
        // Never silently shadow an explicit user or workspace setting.
        if (hasOverride) throw error;
        console.warn('[Foglio] Using profile storage for page width', error);
      }
    }
    // An updated extension can run before the window knows its new settings.
    await this.context.globalState.update('widePage', wide);
    // VS Code can briefly replay an older profile value while another tab opens.
    this.fallbackWidth = wide;
    this.storedWidthChanged.fire();
  }

  private async setPreference(key: 'previewTheme' | 'pageWidth', value: string): Promise<void> {
    // Both settings have window scope. A single-folder workspace can also
    // report workspaceFolderValue, but VS Code rejects folder writes for them.
    const configuration = vscode.workspace.getConfiguration('foglio');
    const target = configuration.inspect(key)?.workspaceValue === undefined
      ? vscode.ConfigurationTarget.Global
      : vscode.ConfigurationTarget.Workspace;
    await configuration.update(key, value, target);
  }
}
