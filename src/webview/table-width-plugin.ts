import { createTableSizing } from './table-size';
import {
  deleteTableWidthColumn,
  getTableWidthRenderSpec,
  insertTableWidthColumn,
  normalizeColumnUnitsFromWidths,
  setTableWidthSpec,
  type TableWidthState,
} from './table-widths';

type TableWidthManagerOptions = {
  tableSizes: Record<string, number>;
  onSizeChange: (index: number, percent: number | null) => void;
  manualTables: Record<string, string>;
  onModeChange: (index: number, units: number[] | null) => void;
  getState: () => TableWidthState;
  onCommit: () => void;
  dispatchResizeTransaction?: () => void;
};

type DragState = {
  table: HTMLTableElement;
  tableIndex: number;
  boundaryIndex: number;
  startX: number;
  startWidths: number[];
  currentWidths: number[];
};

const MIN_COLUMN_WIDTH_PX = 18;

function getTableColumnCount(table: HTMLTableElement): number {
  return table.querySelector('tr')?.children.length ?? 0;
}

function ensureColgroup(table: HTMLTableElement, columnCount: number): HTMLTableColElement[] {
  let colgroup = table.querySelector(':scope > colgroup');
  if (!colgroup) {
    colgroup = document.createElement('colgroup');
    table.insertBefore(colgroup, table.firstChild);
  }

  while (colgroup.children.length < columnCount) {
    colgroup.appendChild(document.createElement('col'));
  }

  while (colgroup.children.length > columnCount) {
    colgroup.lastElementChild?.remove();
  }

  return Array.from(colgroup.children).filter(
    (child): child is HTMLTableColElement => child instanceof HTMLTableColElement,
  );
}

function applyColumnPercentages(table: HTMLTableElement, percentages: number[]): void {
  const cols = ensureColgroup(table, percentages.length);
  table.style.tableLayout = 'fixed';
  table.style.width = '100%';

  for (const [index, col] of cols.entries()) {
    col.style.width = `${percentages[index] ?? 0}%`;
  }
}

function unitsToPercentages(units: number[]): number[] {
  const total = units.reduce((sum, unit) => sum + unit, 0);
  if (total <= 0) {
    return units.map(() => 0);
  }

  return units.map((unit) => (unit / total) * 100);
}

function getColumnPixelWidths(table: HTMLTableElement, fallbackUnits: number[]): number[] {
  const firstRow = table.querySelector('tr');
  const cells = firstRow ? Array.from(firstRow.children) : [];
  const measuredWidths = cells.map((cell) => cell.getBoundingClientRect().width);

  if (
    measuredWidths.length === fallbackUnits.length
    && measuredWidths.every((width) => Number.isFinite(width) && width > 0)
  ) {
    return measuredWidths;
  }

  return fallbackUnits.map((unit) => Math.max(MIN_COLUMN_WIDTH_PX, unit * 12));
}

function getTableEntries(): Array<{ block: HTMLElement; table: HTMLTableElement }> {
  return Array.from(document.querySelectorAll<HTMLElement>('.milkdown-table-block'))
    .map((block) => {
      const table = block.querySelector<HTMLTableElement>('table.children');
      return table ? { block, table } : null;
    })
    .filter((entry): entry is { block: HTMLElement; table: HTMLTableElement } => entry != null);
}

export function createTableWidthManager(options: TableWidthManagerOptions) {
  const sizing = createTableSizing(options.tableSizes, options.onSizeChange);
  let dragState: DragState | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;
  let refreshQueued = false;

  const getTableIndex = (table: HTMLTableElement): number => (
    getTableEntries().findIndex((entry) => entry.table === table)
  );

  const scheduleRefresh = (): void => {
    if (refreshQueued) {
      return;
    }

    refreshQueued = true;
    queueMicrotask(() => {
      refresh();
      requestAnimationFrame(() => {
        refreshQueued = false;
        refresh();
      });
    });
  };

  const getColumnIndexFromX = (table: HTMLTableElement, clientX: number): number => {
    const firstRow = table.querySelector('tr');
    const cells = firstRow ? Array.from(firstRow.children) : [];

    for (const [index, cell] of cells.entries()) {
      const rect = cell.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return index;
      }
    }

    return Math.max(0, cells.length - 1);
  };

  const getInsertColumnIndexFromX = (table: HTMLTableElement, clientX: number): number => {
    const firstRow = table.querySelector('tr');
    const cells = firstRow ? Array.from(firstRow.children) : [];

    if (cells.length === 0) {
      return 0;
    }

    for (const [index, cell] of cells.entries()) {
      const rect = cell.getBoundingClientRect();
      if (clientX <= rect.left) {
        return index;
      }

      if (clientX <= rect.right) {
        return clientX < rect.left + rect.width / 2 ? index : index + 1;
      }
    }

    return cells.length;
  };

  const getSelectedColumnIndex = (table: HTMLTableElement, fallbackX: number): number => {
    const firstRow = table.querySelector('tr');
    if (firstRow) {
      const cells = Array.from(firstRow.children);
      const selectedIndex = cells.findIndex((cell) => cell.classList.contains('selectedCell'));
      if (selectedIndex >= 0) {
        return selectedIndex;
      }
    }

    return getColumnIndexFromX(table, fallbackX);
  };

  // Read the browser's actual boundaries. In auto layout each one depends on
  // the content of all rows, including loaded images and edits in other cells.
  const updateHandlePositions = (block: HTMLElement, table: HTMLTableElement): void => {
    const layer = block.querySelector<HTMLElement>(':scope > .markcanvas-table-width-layer');
    const cells = table.rows[0]?.cells;
    if (!layer || !cells) return;
    const bounds = layer.getBoundingClientRect();
    if (bounds.width && table.style.tableLayout !== 'fixed') {
      // Retry normal word wrapping after a narrow pane grows or a long token is edited.
      if (table.classList.contains('foglio-break-tokens')) table.classList.remove('foglio-break-tokens');
      if (table.offsetWidth > bounds.width + 1) table.classList.add('foglio-break-tokens');
    }
    const offsets = Array.from(cells, cell => cell.getBoundingClientRect().right - bounds.left);
    Array.from(layer.children).forEach((handle, index) => {
      if (handle instanceof HTMLElement && index < offsets.length) handle.style.left = offsets[index] + 'px';
    });
  };

  const setMode = (index: number, units: number[] | null) => {
    if (units) options.manualTables[index] = units.join(',');
    else delete options.manualTables[index];
    options.onModeChange(index, units);
  };

  const refresh = (): void => {
    sizing.refresh();
    const entries = getTableEntries();

    if (!mutationObserver) {
      mutationObserver = new MutationObserver((mutations) => {
        if (mutations.some((mutation) => (
          mutation.target instanceof Element
          && mutation.target.closest('.milkdown-table-block')
        ))) {
          scheduleRefresh();
        }
      });
      mutationObserver.observe(document.getElementById('app') ?? document.body, {
        childList: true,
        subtree: true,
      });
    }

    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(changes => {
        const blocks = new Set(changes.map(change => change.target.closest<HTMLElement>('.milkdown-table-block')));
        for (const block of blocks) {
          const table = block?.querySelector<HTMLTableElement>('table.children');
          if (block && table) updateHandlePositions(block, table);
        }
      });
    }

    for (const [tableIndex, { block, table }] of entries.entries()) {
      const columnCount = getTableColumnCount(table);
      if (columnCount <= 0) {
        continue;
      }

      const spec = getTableWidthRenderSpec(options.getState(), tableIndex, columnCount);
      if (dragState?.table !== table) {
        // Markdown formatters also add dashes. Only an explicit user drag
        // selects fixed layout, and only while its saved widths still match.
        if (options.manualTables[tableIndex] === spec.columnUnits.join(',')) {
          table.classList.add('foglio-break-tokens');
          applyColumnPercentages(table, unitsToPercentages(spec.columnUnits));
        } else if (table.style.tableLayout === 'fixed') {
          table.querySelector(':scope > colgroup')?.remove();
          table.style.removeProperty('table-layout');
          table.style.removeProperty('width');
          table.classList.remove('foglio-break-tokens');
        }
      }
      for (const cell of Array.from(table.rows[0].cells)) resizeObserver.observe(cell);
      block.classList.add('markcanvas-table-width-enabled');

      let layer = block.querySelector<HTMLElement>(':scope > .markcanvas-table-width-layer');
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'markcanvas-table-width-layer';
        layer.contentEditable = 'false';
        block.appendChild(layer);
        resizeObserver.observe(block);
      }

      while (layer.children.length < Math.max(0, columnCount - 1)) {
        const handle = document.createElement('div');
        handle.className = 'markcanvas-table-width-handle';
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.title = 'Drag to resize · Double-click to fit the table to its contents';
        handle.addEventListener('dblclick', event => {
          event.preventDefault();
          event.stopPropagation();
          setMode(Number(handle.dataset.tableIndex), null);
          refresh();
        });
        layer.appendChild(handle);
      }

      while (layer.children.length > Math.max(0, columnCount - 1)) {
        layer.lastElementChild?.remove();
      }

      for (const [boundaryIndex, handle] of Array.from(layer.children).entries()) {
        if (!(handle instanceof HTMLElement)) {
          continue;
        }

        handle.dataset.tableIndex = String(tableIndex);
        handle.dataset.boundaryIndex = String(boundaryIndex);
      }
    }

    // Finish creating every table's controls before forcing layout to measure columns.
    for (const {block, table} of entries) updateHandlePositions(block, table);
  };

  const finishDrag = (): void => {
    if (!dragState) {
      return;
    }

    const { tableIndex, currentWidths, startWidths, boundaryIndex } = dragState;
    dragState = null;
    if (Math.abs(currentWidths[boundaryIndex] - startWidths[boundaryIndex]) < 2) {
      refresh();
      return;
    }
    const units = normalizeColumnUnitsFromWidths(currentWidths);
    const state = options.getState();
    setTableWidthSpec(state, tableIndex, units);
    setMode(tableIndex, units);
    options.dispatchResizeTransaction?.();
    options.onCommit();
    queueMicrotask(refresh);
  };

  const handlePointerMove = (event: PointerEvent): void => {
    if (!dragState) {
      return;
    }

    const {
      table,
      boundaryIndex,
      startX,
      startWidths,
    } = dragState;
    const delta = event.clientX - startX;
    const leftStart = startWidths[boundaryIndex] ?? MIN_COLUMN_WIDTH_PX;
    const rightStart = startWidths[boundaryIndex + 1] ?? MIN_COLUMN_WIDTH_PX;
    const pairTotal = leftStart + rightStart;
    const leftWidth = Math.max(
      MIN_COLUMN_WIDTH_PX,
      Math.min(pairTotal - MIN_COLUMN_WIDTH_PX, leftStart + delta),
    );
    const rightWidth = pairTotal - leftWidth;
    const nextWidths = [...startWidths];

    nextWidths[boundaryIndex] = leftWidth;
    nextWidths[boundaryIndex + 1] = rightWidth;
    dragState.currentWidths = nextWidths;
    const percentages = unitsToPercentages(nextWidths);
    table.classList.add('foglio-break-tokens');
    applyColumnPercentages(table, percentages);
    updateHandlePositions(table.closest<HTMLElement>('.milkdown-table-block') ?? table, table);
  };

  const handlePointerUp = (): void => {
    window.removeEventListener('pointermove', handlePointerMove, true);
    window.removeEventListener('pointerup', handlePointerUp, true);
    window.removeEventListener('pointercancel', handlePointerUp, true);
    finishDrag();
  };

  const handlePointerDown = (event: PointerEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('markcanvas-table-width-handle')) {
      return;
    }

    if (event.button !== 0) return;
    const tableIndex = Number(target.dataset.tableIndex);
    const boundaryIndex = Number(target.dataset.boundaryIndex);
    const entry = getTableEntries()[tableIndex];
    if (!entry || !Number.isInteger(boundaryIndex)) {
      return;
    }

    const columnCount = getTableColumnCount(entry.table);
    if (columnCount < 2 || boundaryIndex < 0 || boundaryIndex >= columnCount - 1) {
      return;
    }

    const state = options.getState();
    const spec = getTableWidthRenderSpec(state, tableIndex, columnCount);
    const startWidths = getColumnPixelWidths(entry.table, spec.columnUnits);

    event.preventDefault();
    event.stopPropagation();
    target.setPointerCapture?.(event.pointerId);

    dragState = {
      table: entry.table,
      tableIndex,
      boundaryIndex,
      startX: event.clientX,
      startWidths,
      currentWidths: startWidths,
    };

    window.addEventListener('pointermove', handlePointerMove, true);
    window.addEventListener('pointerup', handlePointerUp, true);
    window.addEventListener('pointercancel', handlePointerUp, true);
  };

  const prepareTableOperation = (eventTarget: EventTarget | null): void => {
    if (!(eventTarget instanceof Element)) {
      return;
    }

    const button = eventTarget.closest<HTMLButtonElement>('.milkdown-table-block button');
    const block = button?.closest<HTMLElement>('.milkdown-table-block');
    const table = block?.querySelector<HTMLTableElement>('table.children');
    if (!button || !block || !table) {
      return;
    }

    const tableIndex = getTableIndex(table);
    const columnCount = getTableColumnCount(table);
    if (tableIndex < 0 || columnCount <= 0) {
      scheduleRefresh();
      return;
    }

    const lineHandle = button.closest<HTMLElement>('[data-role="y-line-drag-handle"]');
    if (lineHandle) {
      const rect = lineHandle.getBoundingClientRect();
      const insertIndex = getInsertColumnIndexFromX(table, rect.left + rect.width / 2);
      insertTableWidthColumn(options.getState(), tableIndex, insertIndex, columnCount);
      scheduleRefresh();
      return;
    }

    const columnHandle = button.closest<HTMLElement>('[data-role="col-drag-handle"]');
    const buttonGroup = button.closest<HTMLElement>('.button-group');
    if (columnHandle && buttonGroup) {
      const buttons = Array.from(buttonGroup.querySelectorAll('button'));
      const isDeleteButton = buttons.indexOf(button) === buttons.length - 1;

      if (isDeleteButton) {
        const rect = columnHandle.getBoundingClientRect();
        const deleteIndex = getSelectedColumnIndex(table, rect.left + rect.width / 2);
        deleteTableWidthColumn(options.getState(), tableIndex, deleteIndex, columnCount);
      } else {
        const spec = getTableWidthRenderSpec(options.getState(), tableIndex, columnCount);
        const widths = getColumnPixelWidths(table, spec.columnUnits);
        setTableWidthSpec(
          options.getState(),
          tableIndex,
          normalizeColumnUnitsFromWidths(widths),
          spec.aligns,
        );
      }

      scheduleRefresh();
      return;
    }

    scheduleRefresh();
  };

  document.addEventListener('pointerdown', handlePointerDown, true);

  return {
    refresh,
    prepareTableOperation,
    destroy(): void {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('pointermove', handlePointerMove, true);
      window.removeEventListener('pointerup', handlePointerUp, true);
      window.removeEventListener('pointercancel', handlePointerUp, true);
      sizing.destroy();
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      resizeObserver = null;
      mutationObserver = null;
      dragState = null;
    },
  };
}
