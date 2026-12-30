import { fontControl, type ReadingOptions } from './reading-controls';
import { exportControl } from './export-control';
import type { ExportFormat } from '../types';
import type { PreviewTheme } from './view-types';

interface Options extends ReadingOptions {
  onFind: () => void;
  onExport: (format: ExportFormat) => Promise<void>;
  setWidePage: (wide: boolean) => void;
  getPreviewTheme: () => PreviewTheme;
  setPreviewTheme: (theme: PreviewTheme) => void;
}

const moon = '<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>';
const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';

export function createThemeControlsManager(options: Options) {
  const font = fontControl(options);
  const controls = document.createElement('div');
  controls.id = 'foglio-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Document tools');
  const download = exportControl(options.onExport);
  const width = document.createElement('button');
  width.type = 'button';
  width.id = 'foglio-width';
  width.addEventListener('click', () => options.setWidePage(document.body.dataset.widePage !== 'true'));
  const button = document.createElement('button');
  button.id = 'foglio-theme';
  button.type = 'button';
  // A mouse click changes the view without blurring the editor. Tab and
  // keyboard activation still focus and operate the buttons normally.
  const search = document.createElement('button');
  search.type = 'button';
  search.id = 'foglio-find';
  search.onclick = options.onFind;
  showAction(search, 'Find and replace', '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>');
  const buttons = [search, font.button, width, button, download.button];
  controls.append(...buttons);
  for (const control of buttons) {
    control.addEventListener('mousedown', event => {
      if (event.button === 0 && document.activeElement?.closest('.ProseMirror')) {
        event.preventDefault();
      }
    });
  }
  const isDark = () => options.getPreviewTheme() === 'system'
    ? document.body.dataset.theme === 'dark'
    : options.getPreviewTheme() === 'dark';

  function showAction(control: HTMLButtonElement, title: string, icon: string) {
    if (control.title === title) return;
    control.title = title;
    control.setAttribute('aria-label', title);
    control.innerHTML = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">${icon}</svg>`;
  }

  function updateControls() {
    const wide = document.body.dataset.widePage === 'true';
    const arrows = wide ? 'M2 12h6m-3-3 3 3-3 3m17-3h-6m3-3-3 3 3 3M10 5v14M14 5v14'
      : 'M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3m6-6 3 3-3 3';
    showAction(width, wide ? 'Use standard width' : 'Use full width', `<path d="${arrows}"/>`);
    const dark = isDark();
    showAction(button, dark ? 'Switch to light theme' : 'Switch to dark theme', dark ? sun : moon);
  }
  button.addEventListener('click', () => options.setPreviewTheme(isDark() ? 'light' : 'dark'));

  return {
    updateControls,
    applyTypography: font.applyTypography,
    finishExport: download.finish,
    ensureControls() {
      document.body.prepend(controls);
      // Crepe mounts the contextual toolbar on its first tooltip update.
      const app = document.getElementById('app')!;
      const observer = new MutationObserver(labelToolbar);
      observer.observe(app, {childList:true, subtree:true});
      labelToolbar();
      function labelToolbar() {
        const items = app.querySelectorAll<HTMLButtonElement>('.milkdown-toolbar .toolbar-item');
        if (!items.length) return;
        observer.disconnect();
        items.forEach((item, index) => {
          const action = options.actions.selection[index];
          item.title = action.label;
          item.setAttribute('aria-label', action.label);
          // Crepe handles pointerdown. Keyboard activation produces a click only.
          item.onclick = event => {
            if (event.detail === 0) options.withEditor(action.onRun);
          };
        });
      }
      updateControls();
    },
  };
}
