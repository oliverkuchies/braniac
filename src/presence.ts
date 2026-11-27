import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';

import { WINDOWS_ROOT } from './braniacPaths';

const HEARTBEAT_MS = 30_000;

export class WindowPresence implements vscode.Disposable {
  private readonly file = path.join(WINDOWS_ROOT, `${vscode.env.sessionId.replace(/[^\w-]/g, '_')}.json`);
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly subscription: vscode.Disposable;

  constructor() {
    this.timer = setInterval(() => void this.beat(), HEARTBEAT_MS);
    this.subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => void this.beat());
    void this.beat();
  }

  dispose(): void {
    clearInterval(this.timer);
    this.subscription.dispose();
    void fs.rm(this.file, { force: true });
  }

  private async beat(): Promise<void> {
    const folders = (vscode.workspace.workspaceFolders ?? [])
      .filter((folder) => folder.uri.scheme === 'file')
      .map((folder) => folder.uri.fsPath);
    try {
      await fs.mkdir(WINDOWS_ROOT, { recursive: true });
      const temp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(temp, JSON.stringify({ folders, at: Date.now() }));
      await fs.rename(temp, this.file);
    } catch {
      return;
    }
  }
}
