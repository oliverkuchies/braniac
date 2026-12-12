import * as os from 'os';
import * as path from 'path';
import { readJson } from './bridge';
import type { PluginStatus } from '../shared/protocol';

const PLUGIN_NAME = 'braniac';

type InstallRecord = { scope?: unknown; projectPath?: unknown };
type InstalledPlugins = { plugins?: Record<string, InstallRecord[] | undefined> };
type Settings = { enabledPlugins?: Record<string, unknown> };

function configDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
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

export async function readPluginStatus(folders: string[]): Promise<PluginStatus> {
  const dir = configDir();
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
