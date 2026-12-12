import * as os from 'os';
import * as path from 'path';

import type { PluginStatus } from '../shared/protocol';
import { readJson } from './bridge';

const PLUGIN_NAME = 'braniac';
const CLAUDE_DIR = '.claude';
const SETTINGS_FILE = 'settings.json';
const INSTALLED_PLUGINS_FILE = 'installed_plugins.json';

type InstallRecord = { scope?: unknown; projectPath?: unknown };
type InstalledPlugins = { plugins?: Record<string, InstallRecord[] | undefined> };
type Settings = { enabledPlugins?: Record<string, unknown> };

function configDir(): string {
  const home = os.homedir();
  const fallback = path.join(home, CLAUDE_DIR);
  return process.env.CLAUDE_CONFIG_DIR || fallback;
}

function isOurs(key: string): boolean {
  return key.split('@')[0] === PLUGIN_NAME;
}

function appliesHere(record: InstallRecord, folders: string[]): boolean {
  if (record.scope === 'user' || record.scope === undefined) {
    return true;
  }
  if (typeof record.projectPath !== 'string') {
    return false;
  }
  const projectPath = record.projectPath;
  return folders.some((folder) => path.resolve(folder) === path.resolve(projectPath));
}

function isAppliesRecord(key: string, records: InstallRecord[] | undefined, folders: string[]): boolean {
  if (!isOurs(key) || !Array.isArray(records)) {
    return false;
  }
  return records.some((record) => appliesHere(record, folders));
}

function settingsFilesFor(dir: string, folders: string[]): string[] {
  const files = [path.join(dir, SETTINGS_FILE)];
  const folderFiles = folders.flatMap((folder) => [
    path.join(folder, CLAUDE_DIR, SETTINGS_FILE),
    path.join(folder, CLAUDE_DIR, 'settings.local.json'),
  ]);
  return [...files, ...folderFiles];
}

function isEnabledFor(key: string, layers: (Settings | undefined)[]): boolean {
  let value: unknown;
  for (const layer of layers) {
    const next = layer?.enabledPlugins?.[key];
    if (typeof next === 'boolean') {
      value = next;
    }
  }
  return value !== false;
}

export async function readPluginStatus(folders: string[]): Promise<PluginStatus> {
  const dir = configDir();
  const installedPath = path.join(dir, 'plugins', INSTALLED_PLUGINS_FILE);
  const installed = await readJson<InstalledPlugins>(installedPath);
  const plugins = installed?.plugins ?? {};
  const keys = Object.entries(plugins)
    .filter(([key, records]) => isAppliesRecord(key, records, folders))
    .map(([key]) => key);
  if (keys.length === 0) {
    return 'missing';
  }
  const settingsFiles = settingsFilesFor(dir, folders);
  const pendingLayers = settingsFiles.map((file) => readJson<Settings>(file));
  const layers = await Promise.all(pendingLayers);
  const isEnabled = keys.some((key) => isEnabledFor(key, layers));
  if (isEnabled) {
    return 'enabled';
  }
  return 'disabled';
}
