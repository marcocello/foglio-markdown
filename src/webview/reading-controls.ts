import type { Ctx } from '@milkdown/kit/ctx';
import { normalizeTypography, type Typography } from '../types';
import type { EditorActions } from './topbar';

export interface ReadingOptions {
  actions: EditorActions;
  withEditor: (action: (ctx: Ctx) => void) => void;
  onTypography: (typography: Typography) => void;
  onLayoutChange: () => void;
}

function popup(id: string, label: string) {
  const button = document.createElement('button');
  button.id = 'foglio-' + id;
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  const panel = document.createElement('div');
  panel.popover = 'auto';
  panel.id = button.id + '-menu';
  panel.className = 'foglio-popup';
  panel.setAttribute('role','group');
  panel.setAttribute('aria-label',label);
  button.popoverTargetElement = panel;
  document.body.append(panel);
  panel.onbeforetoggle = event => {
    if (event.newState !== 'open') return;
    const rect = button.getBoundingClientRect();
    panel.style.top = rect.bottom + 5 + 'px';
    panel.style.right = Math.max(6, Math.min(innerWidth - 238, innerWidth - rect.right)) + 'px';
  };
  // Editing commands put focus back in ProseMirror, which can consume Escape.
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || !panel.matches(':popover-open')) return;
    event.preventDefault();
    event.stopPropagation();
    panel.hidePopover();
  }, true);
  window.addEventListener('resize', () => panel.hidePopover());
  return {button, panel};
}

export function fontControl(options: ReadingOptions) {
  const {button, panel} = popup('font','Font and size');
  button.textContent = 'Aa';
  panel.innerHTML = [
    '<div><label for="foglio-family">Font</label><button id="foglio-reset">Reset</button></div>',
    '<select id="foglio-family"></select>',
    '<div><span>Size</span><button id="foglio-decrease" aria-label="Decrease font size">−</button>',
    '<output aria-live="polite"></output><button id="foglio-increase" aria-label="Increase font size">+</button></div>',
  ].join('');
  const family = panel.querySelector('select')!;
  family.add(new Option('System', 'sans'));
  family.add(new Option('Serif', 'serif'));
  family.add(new Option('Monospace', 'mono'));
  const size = panel.querySelector('output')!;
  const decrease = panel.querySelector<HTMLButtonElement>('#foglio-decrease')!;
  const increase = panel.querySelector<HTMLButtonElement>('#foglio-increase')!;
  const reset = panel.querySelector<HTMLButtonElement>('#foglio-reset')!;
  let current = normalizeTypography();
  function applyTypography(input?: Typography) {
    current = normalizeTypography(input);
    document.body.dataset.font = family.value = current.family;
    size.value = current.size + ' px';
    document.body.style.setProperty('--reading-size', current.size + 'px');
    decrease.disabled = current.size <= 12;
    increase.disabled = current.size >= 24;
    options.onLayoutChange();
  }
  function change(input?: Typography) {
    applyTypography(input);
    options.onTypography(current);
  }
  family.onchange = () => change({...current, family: family.value as Typography['family']});
  decrease.onclick = () => change({...current, size: current.size - 1});
  increase.onclick = () => change({...current, size: current.size + 1});
  reset.onclick = () => change();
  return {button, applyTypography};
}
