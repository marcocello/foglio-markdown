import type { ExportFormat } from '../types';

export function exportControl(run: (format: ExportFormat) => Promise<void>) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'foglio-export';
  button.title = 'Export';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>';
  const menu = document.createElement('div');
  menu.id = 'foglio-export-menu';
  menu.popover = 'auto';
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','Export');
  button.setAttribute('aria-controls',menu.id);
  document.body.append(menu);
  const items = (['pdf','html'] as const).map(format => {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role','menuitem');
    item.setAttribute('aria-label',format.toUpperCase());
    const icon = format === 'pdf'
      ? 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h4'
      : 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16';
    item.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="' + icon + '"/></svg>' + format.toUpperCase();
    const hint = document.createElement('span');
    hint.textContent = format === 'pdf' ? 'A4 · Light' : 'Current theme';
    item.append(hint);
    item.onclick = async () => {
      for (const choice of items) choice.disabled = true;
      button.disabled = true;
      button.title = 'Exporting…';
      try {
        await run(format);
      } catch {
        finish();
        const error = document.createElement('div');
        error.setAttribute('role','alert');
        error.className = 'foglio-export-error';
        error.textContent = 'Export failed. Try again after the previews load.';
        document.body.append(error);
        setTimeout(() => error.remove(), 6500);
      }
    };
    menu.append(item);
    return item;
  });
  function finish() {
    for (const choice of items) choice.disabled = false;
    button.disabled = false;
    button.title = 'Export';
  }
  menu.ontoggle = () => button.setAttribute('aria-expanded', String(menu.matches(':popover-open')));
  menu.onkeydown = event => {
    if (event.key === 'Tab' || event.key === 'Escape') {
      menu.hidePopover();
      button.focus();
    } else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      const last = event.key === 'End' || (event.key !== 'Home' && document.activeElement === items[0]);
      items[Number(last)].focus();
    }
  };
  button.popoverTargetElement = menu;
  menu.onbeforetoggle = event => {
    if (event.newState !== 'open') return;
    const rect = button.getBoundingClientRect();
    menu.style.top = rect.bottom + 5 + 'px';
    menu.style.right = Math.max(6,innerWidth - rect.right) + 'px';
    queueMicrotask(() => items[0].focus());
  };
  window.addEventListener('resize', () => menu.hidePopover());
  return { button, finish };
}
