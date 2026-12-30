import * as vscode from 'vscode';
import { RenderedMarkdownEditorProvider } from './provider';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Keep the profile value until VS Code has registered the setting.
  const storedWidth = context.globalState.get<boolean>('widePage');
  const config = vscode.workspace.getConfiguration('foglio');
  const width = config.inspect('pageWidth');
  if (storedWidth !== undefined && width?.defaultValue !== undefined) {
    try {
      if (width.globalValue === undefined) {
        await config.update('pageWidth', storedWidth ? 'full' : 'standard', vscode.ConfigurationTarget.Global);
      }
      await context.globalState.update('widePage', undefined);
    } catch (error) {
      console.warn('[Foglio] Could not migrate the page width preference', error);
    }
  }

  const provider = new RenderedMarkdownEditorProvider(context);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(RenderedMarkdownEditorProvider.viewType, provider, {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
      supportsMultipleEditorsPerDocument: true,
    }),
    vscode.commands.registerCommand('foglio.openEditor', async (resource?: vscode.Uri) => {
      const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
      const target = resource ?? vscode.window.activeTextEditor?.document.uri
        ?? (input instanceof vscode.TabInputCustom ? input.uri : undefined);
      if (!target) {
        return;
      }

      await vscode.commands.executeCommand(
        'vscode.openWith',
        target,
        RenderedMarkdownEditorProvider.viewType,
      );
    }),
    vscode.commands.registerCommand('foglio.openDrawioFile', async (resource?: vscode.Uri) => {
      if (!resource) {
        return;
      }

      await vscode.commands.executeCommand('vscode.open', resource);
    }),
  );
}

export function deactivate(): void {}
