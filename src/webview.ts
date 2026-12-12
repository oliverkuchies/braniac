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
  const mediaUri = vscode.Uri.joinPath(extensionUri, 'media', 'mermaid.min.js');
  const mermaidUri = webview.asWebviewUri(mediaUri);
  return {
    cspSource: webview.cspSource,
    mermaidSrc: mermaidUri.toString(),
    nonce: nonce(),
  };
}

function plainText(text: string): string {
  const escaped = escapeHtml(text);
  return `<p>${escaped.replace(/\n/g, '<br>')}</p>`;
}

function nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let value = '';
  for (let i = 0; i < 32; i++) {
    const index = Math.floor(Math.random() * chars.length);
    value += chars.charAt(index);
  }
  return value;
}
