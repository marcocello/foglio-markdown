import type { Ctx } from '@milkdown/kit/ctx';
import { toggleLinkCommand } from '@milkdown/kit/component/link-tooltip';
import { commandsCtx, editorViewCtx } from '@milkdown/kit/core';
import {
  emphasisSchema, inlineCodeSchema, isMarkSelectedCommand, linkSchema,
  strongSchema, toggleEmphasisCommand, toggleInlineCodeCommand, toggleStrongCommand,
} from '@milkdown/kit/preset/commonmark';
import { insert } from '@milkdown/kit/utils';
import { strikethroughSchema, toggleStrikethroughCommand } from '@milkdown/kit/preset/gfm';
import type { MarkType } from '@milkdown/kit/prose/model';
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state';
import { boldIcon, codeIcon, italicIcon, linkIcon, mathIcon, strikethroughIcon } from './icons';

function isMarkActive(ctx: Ctx, markType: MarkType): boolean {
  const commands = ctx.get(commandsCtx);
  const selected = commands.call(isMarkSelectedCommand.key, markType);
  if (selected) {
    return true;
  }

  const state = ctx.get(editorViewCtx).state;
  if (state.storedMarks) {
    return state.storedMarks.some((mark) => mark.type === markType);
  }

  if (state.selection instanceof TextSelection && state.selection.$cursor) {
    return state.selection.$cursor.marks().some((mark) => mark.type === markType);
  }

  return false;
}

function isInlineMathSelected(ctx: Ctx): boolean {
  const { selection } = ctx.get(editorViewCtx).state;
  return selection instanceof NodeSelection && selection.node.type.name === 'math_inline';
}

function toggleInlineMath(ctx: Ctx): void {
  const view = ctx.get(editorViewCtx);
  const { selection, tr } = view.state;

  if (selection instanceof NodeSelection && selection.node.type.name === 'math_inline') {
    const value = String(selection.node.attrs.value ?? '');
    view.dispatch(tr.insertText(value, selection.from, selection.to).scrollIntoView());
    return;
  }

  const selectedText = view.state.doc.textBetween(selection.from, selection.to);
  const value = selectedText.length > 0 ? selectedText : 'x';
  insert(`$${value}$`, true)(ctx);
}

type ActionOptions = {
  onUserEditIntent?: () => void;
};

export function createEditorActions(options: ActionOptions = {}) {
  const runWithUserEditIntent = <T extends unknown[]>(action: (...args: T) => void) => (...args: T) => {
    options.onUserEditIntent?.();
    action(...args);
  };

  const items = {
    'bold': {
      label: 'Bold',
      icon: boldIcon,
      active: (ctx: Ctx) => isMarkActive(ctx, strongSchema.type(ctx)),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        ctx.get(commandsCtx).call(toggleStrongCommand.key);
      }),
    },
    'italic': {
      label: 'Italic',
      icon: italicIcon,
      active: (ctx: Ctx) => isMarkActive(ctx, emphasisSchema.type(ctx)),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        ctx.get(commandsCtx).call(toggleEmphasisCommand.key);
      }),
    },
    'strikethrough': {
      label: 'Strikethrough',
      icon: strikethroughIcon,
      active: (ctx: Ctx) => isMarkActive(ctx, strikethroughSchema.type(ctx)),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        ctx.get(commandsCtx).call(toggleStrikethroughCommand.key);
      }),
    },
    'code': {
      label: 'Inline code',
      icon: codeIcon,
      active: (ctx: Ctx) => isMarkActive(ctx, inlineCodeSchema.type(ctx)),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        const view = ctx.get(editorViewCtx);
        const markType = inlineCodeSchema.type(ctx);
        if (view.state.selection.empty) {
          if (isMarkActive(ctx, markType)) {
            view.dispatch(view.state.tr.removeStoredMark(markType));
          } else {
            view.dispatch(view.state.tr.addStoredMark(markType.create()));
          }
          return;
        }

        ctx.get(commandsCtx).call(toggleInlineCodeCommand.key);
      }),
    },
    'inline-math': {
      label: 'Inline math',
      icon: mathIcon,
      active: (ctx: Ctx) => isInlineMathSelected(ctx),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        toggleInlineMath(ctx);
      }),
    },
    'link': {
      label: 'Link',
      icon: linkIcon,
      active: (ctx: Ctx) => isMarkActive(ctx, linkSchema.type(ctx)),
      onRun: runWithUserEditIntent((ctx: Ctx) => {
        const view = ctx.get(editorViewCtx);
        const markType = linkSchema.type(ctx);
        if (view.state.selection.empty && isMarkActive(ctx, markType)) {
          view.dispatch(view.state.tr.removeStoredMark(markType));
          return;
        }

        ctx.get(commandsCtx).call(toggleLinkCommand.key);
      }),
    },
  };
  return {
    selection: [items.bold, items.italic, items.strikethrough, items.code, items['inline-math'], items.link],
  };
}

export type EditorActions = ReturnType<typeof createEditorActions>;
