import * as vscode from 'vscode';
import type { PageOptions } from '../shared/guidePage';
import { escapeHtml } from '../shared/html';
import { markInlineSqlHtml } from '../shared/sqlInline';

export async function renderMarkdown(text: string): Promise<string> {
  try {
    const html = await vscode.commands.executeCommand<unknown>('markdown.api.render', text);
    if (typeof html === 'string') {
      return markInlineSqlHtml(html);
    }
  } catch {
    return plainText(text);
  }
  return plainText(text);
}

export function pageOptions(webview: vscode.Webview, extensionUri: vscode.Uri): PageOptions {
  return {
    cspSource: webview.cspSource,
    mermaidSrc: webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'mermaid.min.js')).toString(),
    nonce: nonce(),
  };
}

function plainText(text: string): string {
  return `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
}

function nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let i = 0; i < 32; i++) {
    value += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return value;
}
