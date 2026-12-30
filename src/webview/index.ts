import { createFind } from './find';
import { isDocumentLink } from '../types';
import { configureBlockInsert } from './block-insert';
import { buildExport } from './export';
import { editMedia, prepareMedia, resolveMediaSource } from './media';
import { installMediaResize } from './media-resize';
import { localPreviews } from './local-viewer';
import { linkSource } from './link-source';
import { diagramLinks } from './diagram-links';
import '@milkdown/crepe/theme/common/style.css';
import 'katex/dist/katex.min.css';
import './styles.css';
import { LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { languages as defaultCodeBlockLanguages } from '@codemirror/language-data';
import { EditorView as CodeView } from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import type { Editor } from '@milkdown/kit/core';
import { editorViewCtx } from '@milkdown/kit/core';
import { NodeSelection, Plugin } from '@milkdown/kit/prose/state';
import { $prose } from '@milkdown/kit/utils';
import { Crepe } from '@milkdown/crepe';
import type {
  DocumentPayload,
  ExtensionToWebviewMessage,
  ResourceDescriptor,
  WebviewToExtensionMessage,
} from '../types';
import { createDrawioOverlayManager } from './drawio';
import { createEditIntentTracker } from './edit-intent';
import { renderHtmlPreviews } from './html-preview';
import { createMarkdownEditorBridge } from './markdown-editor';
import { createMarkdownSnapshot, type MarkdownSnapshot } from './markdown-reconciler';
import { createMermaidPreviewManager } from './mermaid-preview';
import { createTableWidthManager } from './table-width-plugin';
import { createTableWidthState, type TableWidthState } from './table-widths';
import {
  createThemeControlsManager,
} from './theme-controls';
import { createEditorActions } from './topbar';
import type { HostThemeKind, PreviewTheme } from './view-types';

declare global {
  interface Window {
    acquireVsCodeApi(): {
      postMessage(message: WebviewToExtensionMessage): void;
      getState(): {
        previewTheme?: PreviewTheme;
        viewportScrollX?: number;
        viewportScrollY?: number;
      } | undefined;
      setState(state: {
        viewportScrollX?: number;
        viewportScrollY?: number;
      }): void;
    };
  }
}

const vscode = window.acquireVsCodeApi();
const initialState = vscode.getState();

let payload: DocumentPayload | undefined;
let currentVersion = payload?.version ?? 0;
let previewTheme: PreviewTheme = initialState?.previewTheme ?? 'system';
let hostThemeKind: HostThemeKind = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

let suppressUpdates = false;
let markdownUpdateInFlight: string | null = null;
let saveRequested = false;
let queuedMarkdownUpdate: string | null = null;
let editorInstance: Editor | null = null;
let crepe: Crepe | null = null;
let baselineMarkdownSnapshot: MarkdownSnapshot | null = null;
let tableWidthState: TableWidthState = createTableWidthState(payload?.markdown ?? '');
let tableWidthManager: ReturnType<typeof createTableWidthManager> | null = null;
let viewportStateFrame = 0;
let pendingInitialViewportScroll = initialState
  && Number.isFinite(initialState.viewportScrollX)
  && Number.isFinite(initialState.viewportScrollY)
  ? {
      x: initialState.viewportScrollX ?? 0,
      y: initialState.viewportScrollY ?? 0,
    }
  : null;

const resourceCache = new Map<string, ResourceDescriptor>();
const resolvedResourceCache = new Map<string, ResourceDescriptor>();

const markdownLanguage = defaultCodeBlockLanguages.find((language) => language.name === 'Markdown');
const codeBlockLanguages = [
  ...defaultCodeBlockLanguages,
  // Mermaid blocks are preview-driven here, so a lightweight text-oriented mode is sufficient for editing.
  LanguageDescription.of({
    name: 'mermaid',
    load: () => markdownLanguage?.load() ?? Promise.reject(new Error('Markdown language support is unavailable.')),
  }),
  // Reuse Markdown's mostly text-oriented mode so pseudocode can be selected without custom grammar work.
  LanguageDescription.of({
    name: 'pseudocode',
    alias: ['pseudo', 'psuedocode'],
    load: () => markdownLanguage?.load() ?? Promise.reject(new Error('Markdown language support is unavailable.')),
  }),
];

let finishBlockFile: ((markdown?: string) => void) | undefined;

const actions = createEditorActions({
  onUserEditIntent: () => editIntent.mark(),
});

const themeControls = createThemeControlsManager({
  actions,
  onFind: () => find.open(),
  withEditor: run => editorInstance?.action(run),
  onTypography: typography => postMessage({type: 'setTypography', typography}),
  onLayoutChange() {
    tableWidthManager?.refresh();
    drawioOverlay.scheduleSync();
  },
  async onExport(format) {
    if (!editorInstance) throw new Error('Editor unavailable');
    const view = editorInstance.action(ctx => ctx.get(editorViewCtx));
    const dark = previewTheme === 'system' ? hostThemeKind !== 'light' : previewTheme === 'dark';
    postMessage(await buildExport(view,resourceCache,format,dark,mermaidPreview.exportSvg));
  },
  setWidePage(wide) {
    applyPageWidth(wide);
    postMessage({type: 'setWidePage', wide});
  },
  getPreviewTheme: () => previewTheme,
  setPreviewTheme: (theme) => {
    setPreviewTheme(theme);
  },
});

const mermaidPreview = createMermaidPreviewManager({
  reportError: (message) => {
    postMessage({
      type: 'reportRenderError',
      source: 'mermaid',
      message,
    });
  },
});

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function postMessage(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

function commitEditorChange(source?: string) {
  if (!crepe) return;
  editIntent.clear();
  sendMarkdownUpdate(source ?? markdownEditor.reconstructMarkdownForSave(crepe.getMarkdown()));
  queueMicrotask(refreshEditorDecorations);
}

function showMediaDetails(image: HTMLImageElement, source = image.dataset.foglioOriginal, anchor: HTMLElement = image) {
  if (!source || document.querySelector('dialog.foglio-media[open]')) return;
  editMedia(image, source, anchor, drawioOverlay.scheduleSync, commitEditorChange, postMessage);
}

const links = linkSource(() => payload?.markdown ?? '', commitEditorChange,
  refreshEditorDecorations, postMessage, resourceCache);

const drawioOverlay = createDrawioOverlayManager({ postMessage, prepareMedia, onDetails: showMediaDetails });
const removeMediaResize = installMediaResize(drawioOverlay.scheduleSync, commitEditorChange, image => showMediaDetails(image));

const editIntent = createEditIntentTracker({
  prepareTableOperation: (target) => {
    tableWidthManager?.prepareTableOperation(target);
  },
});

const markdownEditor = createMarkdownEditorBridge({
  // Reading needs only Milkdown's parse. Build the source-preserving snapshot on first edit.
  getBaselineMarkdownSnapshot: () => payload
    ? (baselineMarkdownSnapshot ??= createMarkdownSnapshot(payload.markdown))
    : null,
  getCrepe: () => crepe,
  getEditorInstance: () => editorInstance,
  getTableWidthState: () => tableWidthState,
  setSuppressUpdates: (value) => {
    suppressUpdates = value;
  },
  clearUserEditIntent: () => {
    editIntent.clear();
  },
  sendMarkdownUpdate: (markdown) => {
    sendMarkdownUpdate(markdown);
  },
  refreshEditorDecorations: () => {
    refreshEditorDecorations();
  },
});

const find = createFind({
  view: () => editorInstance?.action(ctx => ctx.get(editorViewCtx)),
  read: () => queuedMarkdownUpdate ?? markdownUpdateInFlight ?? payload?.markdown,
  flush() {
    if (!links.apply()) return false;
    if (editIntent.consume()) commitEditorChange();
    return true;
  },
  restored: commitEditorChange,
  write(markdown) {
    markdownEditor.setEditorMarkdown(markdown, true);
    commitEditorChange(markdown);
  },
});

function persistState(): void {
  vscode.setState({
    viewportScrollX: window.scrollX,
    viewportScrollY: window.scrollY,
  });
}

function scheduleViewportStatePersist(): void {
  if (viewportStateFrame !== 0) {
    return;
  }

  viewportStateFrame = window.requestAnimationFrame(() => {
    viewportStateFrame = 0;
    persistState();
  });
}

function getThemeState(): { hostThemeKind: HostThemeKind; previewTheme: PreviewTheme } {
  return { hostThemeKind, previewTheme };
}

function applyPageWidth(wide: boolean): void {
  if (document.body.dataset.widePage === String(wide)) return;
  document.body.dataset.widePage = String(wide);
  themeControls.updateControls();
  tableWidthManager?.refresh();
  drawioOverlay.scheduleSync();
}

function refreshPreviewTheme(): void {
  document.body.dataset.theme = hostThemeKind;
  document.body.dataset.previewTheme = previewTheme;
  mermaidPreview.syncTheme(getThemeState());
  themeControls.updateControls();
}

function renderFatalError(message: string): void {
  const app = document.getElementById('app');
  if (!app) {
    return;
  }

  app.innerHTML = `
    <div class="fatal-error">
      <h2>Foglio failed to load</h2>
      <pre>${escapeHtml(message)}</pre>
    </div>
  `;
}

function decorateImages(): void {
  renderHtmlPreviews({
    resourceCache,
    resolvedResourceCache,
  });
  drawioOverlay.render({
    resourceCache,
    resolvedResourceCache,
  });
}

function refreshEditorDecorations(): void {
  decorateImages();
  tableWidthManager?.refresh();
}

function sendMarkdownUpdate(markdown: string): void {
  if (!payload) {
    return;
  }

  if (markdownUpdateInFlight !== null) {
    queuedMarkdownUpdate = markdown;
    return;
  }
  if (markdown === payload.markdown) {
    return;
  }

  markdownUpdateInFlight = markdown;
  queuedMarkdownUpdate = null;
  postMessage({
    type: 'applyMarkdown',
    markdown,
    version: currentVersion,
  });
}

function restoreViewportScroll(x: number, y: number): void {
  window.scrollTo(x, y);
}

function restoreInitialViewportScroll(): void {
  if (!pendingInitialViewportScroll) {
    return;
  }

  const { x, y } = pendingInitialViewportScroll;
  pendingInitialViewportScroll = null;
  restoreViewportScroll(x, y);
  requestAnimationFrame(() => {
    restoreViewportScroll(x, y);
    requestAnimationFrame(() => {
      restoreViewportScroll(x, y);
      persistState();
    });
  });
}

const showResources = localPreviews(resources => {
  updateResources(resources);
  refreshEditorDecorations();
}, () => postMessage({type: 'viewerUnavailable'}));

function updateResources(resources: ResourceDescriptor[]) {
  resourceCache.clear();
  resolvedResourceCache.clear();
  for (const resource of resources) {
    resourceCache.set(resource.original, resource);
    resourceCache.set(encodeURI(resource.original), resource);
    if (resource.resolved) resolvedResourceCache.set(resource.resolved, resource);
  }
  editorInstance?.action(ctx => {
    const view = ctx.get(editorViewCtx);
    view.dispatch(view.state.tr.setMeta('foglioResources', true).setMeta('addToHistory', false));
  });
}

function applyPayload(next: DocumentPayload): void {
  payload = next;
  currentVersion = next.version;
  markdownUpdateInFlight = null;
  baselineMarkdownSnapshot = null;
  tableWidthState = createTableWidthState(next.markdown);

  const pendingMarkdown = queuedMarkdownUpdate;
  queuedMarkdownUpdate = null;
  if (pendingMarkdown !== null && pendingMarkdown !== next.markdown) {
    sendMarkdownUpdate(pendingMarkdown);
  }
  saveIfReady();
}

// Milkdown normally waits for a pause in typing. Flush the last edit before an immediate save.
function saveIfReady() {
  if (!saveRequested || markdownUpdateInFlight !== null) return;
  saveRequested = false;
  postMessage({ type: 'saveDocument', version: currentVersion });
}

window.addEventListener('keydown', (event) => {
  if (!crepe || !editorInstance || event.isComposing || event.shiftKey || event.altKey
      || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
  event.preventDefault();
  event.stopPropagation();
  if (!links.apply()) return;
  const form = document.querySelector<HTMLFormElement>('dialog.foglio-media[open] form');
  if (form) {
    if (!form.dataset.save) {
      form.dataset.save = 'true';
      form.addEventListener('mediaApplied', () => { saveRequested = true; saveIfReady(); }, { once: true });
    }
    form.requestSubmit();
    return;
  }
  saveRequested = true;
  if (editIntent.consume()) sendMarkdownUpdate(markdownEditor.reconstructMarkdownForSave(crepe.getMarkdown()));
  saveIfReady();
}, true);

function setPreviewTheme(nextTheme: PreviewTheme): void {
  if (previewTheme === nextTheme) {
    return;
  }

  previewTheme = nextTheme;
  persistState();
  refreshPreviewTheme();
  mermaidPreview.rerender();
  postMessage({
    type: 'setPreviewTheme',
    previewTheme: nextTheme,
  });
}

async function createEditor(initial: DocumentPayload, manualTables: Record<string, string>, tableSizes: Record<string, number>): Promise<void> {
  applyPayload(initial);
  refreshPreviewTheme();

  try {
    crepe = new Crepe({
      root: '#app',
      defaultValue: initial.markdown,
      features: {
        [Crepe.Feature.ImageBlock]: false,
        [Crepe.Feature.Latex]: true,
        [Crepe.Feature.TopBar]: false,
        [Crepe.Feature.Toolbar]: true,
      },
      featureConfigs: {
        // Keep the native caret, including its system blink and composition behavior.
        [Crepe.Feature.Cursor]: { virtual: false },
        [Crepe.Feature.Toolbar]: {
          buildToolbar(builder) {
            const group = builder.clear().addGroup('formatting', 'Formatting');
            for (const item of actions.selection) group.addItem(item.label, item);
          },
        },
        [Crepe.Feature.CodeMirror]: {
          // Crepe merges defaults by index. Replace both One Dark extensions
          // so its syntax colors cannot bleed through in the light theme.
          theme: [
            CodeView.theme({'.cm-scroller': {font: 'inherit'}}),
            syntaxHighlighting(classHighlighter),
          ],
          languages: codeBlockLanguages,
          renderPreview: mermaidPreview.renderPreview,
          previewOnlyByDefault: true,
          previewLabel: 'Preview',
          previewToggleText: (previewOnlyMode: boolean) => (previewOnlyMode ? 'Source' : 'Hide source'),
        },
        [Crepe.Feature.ImageBlock]: {
          proxyDomURL: (originalUrl: string) => resourceCache.get(originalUrl)?.resolved ?? originalUrl,
        },
      },
    });
    crepe.editor.config(configureBlockInsert({
      mark: () => editIntent.mark(),
      pickFile(finish) {
        finishBlockFile = finish;
        postMessage({type:'requestImageInsertion'});
      },
    }));
    crepe.editor.use(diagramLinks(resourceCache, () =>
      crepe ? markdownEditor.reconstructMarkdownForSave(crepe.getMarkdown()) : ''));
    crepe.editor.use(links.plugin);
    // Milkdown defers cell selection until the next frame. An intervening edit
    // invalidates those coordinates. Never discard changes to the document.
    crepe.editor.use($prose(() => new Plugin({
      filterTransaction(tr, state) {
        if (tr.docChanged || !tr.selectionSet || tr.before === state.doc) return true;
        if (!(tr.selection instanceof NodeSelection)) return true;
        const role = tr.selection.$from.parent.type.spec.tableRole;
        return role !== 'cell' && role !== 'header_cell';
      },
    })));
    markdownEditor.configureMarkdownSerialization();
    tableWidthManager = createTableWidthManager({
      manualTables,
      tableSizes,
      onSizeChange: (index, percent) => postMessage({type:'setTableSize', index, percent}),
      onModeChange: (index, units) => postMessage({type: 'setTableMode', index, units}),
      getState: () => tableWidthState,
      dispatchResizeTransaction: () => {
        editorInstance?.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.dispatch(view.state.tr.setMeta('markcanvasTableWidthResize', true));
        });
      },
      onCommit: () => {
        if (!crepe) {
          return;
        }

        editIntent.mark();
        const nextMarkdown = markdownEditor.reconstructMarkdownForSave(crepe.getMarkdown());
        editIntent.clear();
        sendMarkdownUpdate(nextMarkdown);
      },
    });

    crepe.on((api) => {
      api.markdownUpdated((_, markdown) => {
        if (suppressUpdates) {
          return;
        }

        if (!editIntent.consume()) {
          return;
        }

        sendMarkdownUpdate(markdownEditor.reconstructMarkdownForSave(markdown));
        queueMicrotask(() => {
          refreshEditorDecorations();
        });
      });
    });

    editorInstance = await crepe.create();
    editIntent.install(document.getElementById('app'));
    restoreInitialViewportScroll();
    themeControls.ensureControls();
    refreshEditorDecorations();
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown initialization error.';
    postMessage({
      type: 'reportRenderError',
      source: 'milkdown',
      message,
    });
    renderFatalError(message);
  }
}

// Preserve the editable Markdown even when a URL cannot be opened.
document.addEventListener('click', event => {
  const link = event.target instanceof Element && event.target.closest('a[href]');
  if (link && !isDocumentLink(link.getAttribute('href')!)) event.preventDefault();
}, true);

window.addEventListener('scroll', () => {
  scheduleViewportStatePersist();
}, { passive: true });

window.addEventListener('beforeunload', () => {
  if (viewportStateFrame !== 0) {
    window.cancelAnimationFrame(viewportStateFrame);
    viewportStateFrame = 0;
  }
  persistState();
  removeMediaResize();
  drawioOverlay.destroy();
  tableWidthManager?.destroy();
}, { once: true });

function handleMessage(message: ExtensionToWebviewMessage): void {
  switch (message.type) {
    case 'documentSaved':
      if (message.version === currentVersion && payload) links.saved(payload.markdown);
      return;
    case 'mediaSourceResult':
      resolveMediaSource(message);
      return;
    case 'exportFinished':
      themeControls.finishExport();
      return;
    case 'linkModifier':
      links.setModifier(message.alt);
      return;
    case 'pageWidthChanged':
      applyPageWidth(message.wide);
      return;
    case 'typographyChanged':
      themeControls.applyTypography(message.typography);
      return;
    case 'initDocument':
      if (!editorInstance) {
        themeControls.applyTypography(message.typography);
        document.body.dataset.widePage = String(message.widePage === true);
        void createEditor(message.payload, message.manualTables ?? {}, message.tableSizes ?? {});
      }
      return;
    case 'replaceDocument':
      if (message.origin === 'external') {
        // VS Code can finish Undo before the webview receives the matching
        // edit acknowledgement. Save only if both arrived at the same text.
        const pending = queuedMarkdownUpdate ?? markdownUpdateInFlight;
        queuedMarkdownUpdate = null;
        if (message.payload.markdown !== pending) saveRequested = false;
        editIntent.clear();
      }
      applyPayload(message.payload);
      if (message.origin !== 'self') {
        markdownEditor.setEditorMarkdown(message.payload.markdown);
        queueMicrotask(refreshEditorDecorations);
      }
      find.updated();
      return;
    case 'resourcesChanged':
      showResources(message.resources);
      return;
    case 'themeChanged':
      hostThemeKind = message.themeKind;
      refreshPreviewTheme();
      if (previewTheme !== 'light') {
        mermaidPreview.rerender();
      }
      return;
    case 'previewThemeChanged':
      if (previewTheme === message.previewTheme) {
        return;
      }

      previewTheme = message.previewTheme;
      refreshPreviewTheme();
      mermaidPreview.rerender();
      return;
    case 'openResourceResult':
      if (!message.ok && message.error) {
        postMessage({
          type: 'reportRenderError',
          source: 'milkdown',
          message: message.error,
        });
      }
      return;
    case 'insertImageResult':
      if (finishBlockFile) {
        const finish = finishBlockFile;
        finishBlockFile = undefined;
        finish(message.ok ? message.markdown : undefined);
        if (!message.error) return;
      }
      if (message.ok && message.markdown) {
        markdownEditor.insertMarkdownAtSelection(message.markdown);
        return;
      }

      editIntent.clear();
      if (message.error) {
        postMessage({
          type: 'reportRenderError',
          source: 'milkdown',
          message: message.error,
        });
      }
      return;
  }
}

window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
  // A sandboxed diagram frame uses a private MessageChannel, never host commands.
  if (event.origin !== window.origin) return;
  if (event.data && typeof event.data.type === 'string') handleMessage(event.data);
});

window.addEventListener('error', (event) => {
  const message = event.error instanceof Error ? `${event.error.name}: ${event.error.message}` : event.message;
  renderFatalError(message);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? `${event.reason.name}: ${event.reason.message}` : String(event.reason);
  renderFatalError(reason);
});
