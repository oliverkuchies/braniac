import * as os from 'os';
import * as path from 'path';

const HOME = os.homedir();
const DEFAULT_HOME = path.join(HOME, '.braniac');

export const BRANIAC_HOME = process.env.BRANIAC_HOME ?? DEFAULT_HOME;
export const SESSIONS_ROOT = path.join(BRANIAC_HOME, 'sessions');
export const WINDOWS_ROOT = path.join(BRANIAC_HOME, 'windows');
export const PROFILE_FILE = path.join(BRANIAC_HOME, 'profile.json');
export const LEARNING_FILE = path.join(BRANIAC_HOME, 'learning.json');
export const CLI_STATE_FILE = path.join(BRANIAC_HOME, 'cli.json');

export function sessionFile(sessionId: string, name: string): string {
  return path.join(SESSIONS_ROOT, sessionId, name);
}

export function historyFile(sessionId: string, name: string): string {
  return path.join(SESSIONS_ROOT, sessionId, 'history', name);
}
