import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import type { PluginStatus } from '../shared/protocol';
import { readJson } from './bridge';

export type { PluginStatus };

const PLUGIN_NAME = 'braniac';
const POLL_MS = 3000;
const CLAUDE_DIR = '.claude';
const SETTINGS_FILE = 'settings.json';
const LOCAL_SETTINGS_FILE = 'settings.local.json';

type InstallRecord = { scope?: unknown; projectPath?: unknown };
type InstalledPlugins = { plugins?: Record<string, InstallRecord[] | undefined> };
type Settings = { enabledPlugins?: Record<string, unknown> };

function configDir(): string {
  const home = os.homedir();
  return process.env.CLAUDE_CONFIG_DIR || path.join(home, CLAUDE_DIR);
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
  return (
    typeof record.projectPath === 'string' &&
    folders.some((folder) => path.resolve(folder) === path.resolve(record.projectPath as string))
  );
}

export async function readPluginStatus(): Promise<PluginStatus> {
  const dir = configDir();
  const folders = workspacePaths();
  const installedFile = path.join(dir, 'plugins', 'installed_plugins.json');
  const installed = await readJson<InstalledPlugins>(installedFile);
  const keys = Object.entries(installed?.plugins ?? {})
    .filter(
      ([key, records]) =>
        isOurs(key) && Array.isArray(records) && records.some((record) => appliesHere(record, folders)),
    )
    .map(([key]) => key);
  if (keys.length === 0) {
    return 'missing';
  }
  const settingsFiles = settingsPaths(dir, folders);
  const reads = settingsFiles.map((file) => readJson<Settings>(file));
  const layers = await Promise.all(reads);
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
  if (isEnabled) {
    return 'enabled';
  }
  return 'disabled';
}

function settingsPaths(dir: string, folders: string[]): string[] {
  const folderSettings = folders.flatMap((folder) => [
    path.join(folder, CLAUDE_DIR, SETTINGS_FILE),
    path.join(folder, CLAUDE_DIR, LOCAL_SETTINGS_FILE),
  ]);
  return [path.join(dir, SETTINGS_FILE), ...folderSettings];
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
