import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { readJson } from './bridge';
import type { PluginStatus } from '../shared/protocol';

export type { PluginStatus };

const PLUGIN_NAME = 'braniac';
const POLL_MS = 3000;

type InstallRecord = { scope?: unknown; projectPath?: unknown };
type InstalledPlugins = { plugins?: Record<string, InstallRecord[] | undefined> };
type Settings = { enabledPlugins?: Record<string, unknown> };

function configDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

function workspacePaths(): string[] {
  return (vscode.workspace.workspaceFolders ?? [])
    .filter((folder) => folder.uri.scheme === 'file')
    .map((folder) => folder.uri.fsPath);
}

function isOurs(key: string): boolean {
  return key.split('@')[0] === PLUGIN_NAME;
}

function appliesHere(record: InstallRecord, folders: string[]): boolean {
  if (record.scope === 'user' || record.scope === undefined) {
    return true;
  }
  return typeof record.projectPath === 'string' && folders.some((folder) => path.resolve(folder) === path.resolve(record.projectPath as string));
}

export async function readPluginStatus(): Promise<PluginStatus> {
  const dir = configDir();
  const folders = workspacePaths();
  const installed = await readJson<InstalledPlugins>(path.join(dir, 'plugins', 'installed_plugins.json'));
  const keys = Object.entries(installed?.plugins ?? {})
    .filter(([key, records]) => isOurs(key) && Array.isArray(records) && records.some((record) => appliesHere(record, folders)))
    .map(([key]) => key);
  if (keys.length === 0) {
    return 'missing';
  }
  const settingsFiles = [
    path.join(dir, 'settings.json'),
    ...folders.flatMap((folder) => [
      path.join(folder, '.claude', 'settings.json'),
      path.join(folder, '.claude', 'settings.local.json'),
    ]),
  ];
  const layers = await Promise.all(settingsFiles.map((file) => readJson<Settings>(file)));
  const isEnabled = keys.some((key) => {
    let value: unknown;
    for (const layer of layers) {
      const next = layer?.enabledPlugins?.[key];
      if (typeof next === 'boolean') {
        value = next;
      }
    }
    return value !== false;
  });
  return isEnabled ? 'enabled' : 'disabled';
}

export class ClaudePluginStatus implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private current: PluginStatus | undefined;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly subscription: vscode.Disposable;

  constructor() {
    this.timer = setInterval(() => void this.refresh(), POLL_MS);
    this.subscription = vscode.workspace.onDidChangeWorkspaceFolders(() => void this.refresh());
    void this.refresh();
  }

  get status(): PluginStatus | undefined {
    return this.current;
  }

  dispose(): void {
    clearInterval(this.timer);
    this.subscription.dispose();
    this.emitter.dispose();
  }

  async refresh(): Promise<void> {
    const next = await readPluginStatus().catch(() => undefined);
    if (next === undefined || next === this.current) {
      return;
    }
    this.current = next;
    this.emitter.fire();
  }
}
