export const MIN_TABLE_WIDTH = 40;

export interface ResourceDescriptor {
  original: string;
  pdfUrl?: string;
  pdfError?: boolean;
  previewPending?: boolean;
  diagramXml?: string;
  revision?: number;
  resolved: string | null;
  exists: boolean;
  isDrawio: boolean;
  openTarget: string | null;
  drawioPreviewStatus?: 'ready' | 'unavailable' | 'failed';
  drawioPreviewMessage?: string;
}

export interface Typography {
  family: 'sans' | 'serif' | 'mono';
  size: number;
}

export function normalizeTypography(input?: Typography): Typography {
  const family = input?.family;
  const size = input?.size ?? 16;
  return {
    family: family === 'serif' || family === 'mono' ? family : 'sans',
    size: Number.isInteger(size) ? Math.min(24, Math.max(12, size)) : 16,
  };
}

export interface DocumentPayload {
  uri: string;
  version: number;
  markdown: string;
}

export type ExportFormat = 'html' | 'pdf';
export interface ExportRequest {
  type: 'exportDocument';
  format: ExportFormat;
  html: string;
  missing: string[];
  relativeLinks?: Record<string,string>;
}

export type ExtensionToWebviewMessage =
  | { type: 'documentSaved'; version: number }
  | { type: 'mediaSourceResult'; id: number; source?: string; error?: string }
  | { type: 'exportFinished' }
  | { type: 'linkModifier'; alt: boolean }
  | { type: 'pageWidthChanged'; wide: boolean }
  | { type: 'typographyChanged'; typography: Typography }
  | { type: 'resourcesChanged'; resources: ResourceDescriptor[] }
  | {
      type: 'initDocument' | 'replaceDocument';
      typography?: Typography;
      widePage?: boolean;
      tableSizes?: Record<string, number>;
      manualTables?: Record<string, string>;
      payload: DocumentPayload;
      origin?: 'self' | 'external';
    }
  | {
      type: 'themeChanged';
      themeKind: 'light' | 'dark' | 'hc';
    }
  | {
      type: 'previewThemeChanged';
      previewTheme: 'system' | 'light' | 'dark';
    }
  | {
      type: 'openResourceResult';
      ok: boolean;
      target: string | null;
      error?: string;
    }
  | {
      type: 'insertImageResult';
      ok: boolean;
      cancelled?: boolean;
      markdown?: string;
      error?: string;
    };

export type WebviewToExtensionMessage =
  | ExportRequest
  | { type: 'mediaSource'; id: number; source?: string }
  | { type: 'setTypography'; typography: Typography }
  | { type: 'setWidePage'; wide: boolean }
  | { type: 'setTableSize'; index: number; percent: number | null }
  | { type: 'setTableMode'; index: number; units: number[] | null }
  | { type: 'followLink'; href: string }
  | { type: 'viewerUnavailable' }
  | { type: 'saveDocument'; version: number }
  | {
      type: 'applyMarkdown';
      markdown: string;
      version: number;
    }
  | {
      type: 'setPreviewTheme';
      previewTheme: 'system' | 'light' | 'dark';
    }
  | {
      type: 'openImageFile' | 'openDrawioFile';
      target: string;
    }
  | {
      type: 'requestImageInsertion';
    }
  | {
      type: 'reportRenderError';
      source: 'mermaid' | 'milkdown';
      message: string;
    };

// TypeScript types do not travel over the VS Code message channel.
export function isWebviewMessage(value: unknown): value is WebviewToExtensionMessage {
  if (!value || typeof value !== 'object') return false;
  const m = value as Record<string, unknown>;
  const natural = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  switch (m.type) {
    case 'applyMarkdown': return natural(m.version) && typeof m.markdown === 'string';
    case 'saveDocument': return natural(m.version);
    case 'setPreviewTheme': return m.previewTheme === 'light' || m.previewTheme === 'dark' || m.previewTheme === 'system';
    case 'setWidePage': return typeof m.wide === 'boolean';
    case 'setTypography': {
      const t = m.typography as Partial<Typography> | undefined;
      return !!t && (t.family === 'sans' || t.family === 'serif' || t.family === 'mono') && natural(t.size);
    }
    case 'setTableSize': return natural(m.index) && (m.percent === null ||
      (natural(m.percent) && m.percent >= MIN_TABLE_WIDTH && m.percent <= 100));
    case 'setTableMode': return natural(m.index) && (m.units === null ||
      (Array.isArray(m.units) && m.units.every(n => natural(n) && n > 0)));
    case 'followLink': return typeof m.href === 'string' && !!m.href.trim() && isDocumentLink(m.href);
    case 'openImageFile':
    case 'openDrawioFile': return typeof m.target === 'string';
    case 'mediaSource': return natural(m.id) && (m.source === undefined || typeof m.source === 'string');
    case 'requestImageInsertion':
    case 'viewerUnavailable': return true;
    case 'reportRenderError': return (m.source === 'mermaid' || m.source === 'milkdown') && typeof m.message === 'string';
    case 'exportDocument': return (m.format === 'html' || m.format === 'pdf') && typeof m.html === 'string'
      && (m.relativeLinks === undefined || (m.format === 'pdf' && !!m.relativeLinks && typeof m.relativeLinks === 'object'
        && !Array.isArray(m.relativeLinks) && Object.entries(m.relativeLinks).every(([key,href]) =>
          /^https:\/\/foglio\.invalid\/[0-9a-f-]{36}$/.test(key) && typeof href==='string' && isRelativeLink(href))))
      && Array.isArray(m.missing) && m.missing.every(label => typeof label === 'string');
    default: return false;
  }
}

export function exportPolicy(format: ExportFormat): string {
  return "default-src 'none'; style-src 'unsafe-inline'; img-src data:" +
    (format === 'html' ? ' https:' : '') + "; base-uri 'none'; form-action 'none'";
}

export function isDocumentLink(url: string): boolean {
  const value = url.trim();
  if (/[\u0000-\u001f\u007f]/.test(value) || /^[\\/]{2}/.test(value)) return false;
  return !/^[a-z][a-z0-9+.-]*:/i.test(value) || /^(?:https?:\/\/|mailto:|tel:)/i.test(value);
}

export function isRelativeLink(href: string): boolean {
  return !!href && href === href.trim() && isDocumentLink(href) &&
    !/^(?:[#/]|[a-z][a-z0-9+.-]*:)/i.test(href) && !href.includes('\\');
}
