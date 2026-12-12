import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { CliTheme } from '../shared/cli/theme';
import { readCliState } from './cliState';
import { startServer } from './server';

type Options = {
  folders: string[];
  host: string;
  port: number;
  theme?: CliTheme | 'auto';
  open: boolean;
};

type ArgContext = {
  argv: string[];
  index: number;
};

type OptionHandler = (options: Options, context: ArgContext) => void;

const HELP = `Braniac

Usage:
  braniac [folder...] [options]

Shows your Braniac tours in a browser window that sits beside your terminal and
follows the tours the Claude Code plugin writes to ~/.braniac/sessions.

Options:
  --folder <path>     Watch an extra project folder (repeatable)
  --port <number>     Port for the local server (default: any free port)
  --host <address>    Address to bind (default: 127.0.0.1)
  --theme <mode>      dark, light or auto (default: the saved choice, then dark)
  --no-open           Do not open a browser window
  -h, --help          Show this help
  -v, --version       Show the version

The first folder defaults to the current directory.`;

const DEFAULT_HOST = '127.0.0.1';
const BROWSER_ERROR = 'Braniac: could not open a browser. Open';
const FOLDER_FLAG = '--folder';
const PORT_FLAG = '--port';
const HOST_FLAG = '--host';
const THEME_FLAG = '--theme';

function version(): string {
  if (process.env.BRANIAC_VERSION) {
    return process.env.BRANIAC_VERSION;
  }
  try {
    const file = path.resolve(__dirname, '..', '..', 'package.json');
    const text = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(text) as { version?: string };
    return parsed.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function fail(message: string): never {
  console.error(`Braniac: ${message}`);
  console.error('Run "braniac --help" for usage.');
  process.exit(1);
}

function takeValue(context: ArgContext, name: string): string {
  const next = context.argv[context.index];
  context.index += 1;
  if (next === undefined) {
    fail(`${name} needs a value`);
  }
  return next;
}

function showHelp(_options: Options, _context: ArgContext): void {
  console.log(HELP);
  process.exit(0);
}

function showVersion(_options: Options, _context: ArgContext): void {
  const current = version();
  console.log(current);
  process.exit(0);
}

function handleFolder(options: Options, context: ArgContext): void {
  const folder = takeValue(context, FOLDER_FLAG);
  options.folders.push(folder);
}

function handlePort(options: Options, context: ArgContext): void {
  const raw = takeValue(context, PORT_FLAG);
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    fail('--port needs a number between 0 and 65535');
  }
  options.port = port;
}

function handleHost(options: Options, context: ArgContext): void {
  options.host = takeValue(context, HOST_FLAG);
}

function isTheme(value: string): value is CliTheme | 'auto' {
  return value === 'dark' || value === 'light' || value === 'auto';
}

function handleTheme(options: Options, context: ArgContext): void {
  const theme = takeValue(context, THEME_FLAG);
  if (!isTheme(theme)) {
    fail('--theme needs dark, light or auto');
  }
  options.theme = theme;
}

function handleNoOpen(options: Options): void {
  options.open = false;
}

const OPTION_HANDLERS: Record<string, OptionHandler> = {
  '-h': showHelp,
  '--help': showHelp,
  '-v': showVersion,
  '--version': showVersion,
  [FOLDER_FLAG]: handleFolder,
  [PORT_FLAG]: handlePort,
  [HOST_FLAG]: handleHost,
  [THEME_FLAG]: handleTheme,
  '--no-open': handleNoOpen,
};

function parseArg(options: Options, arg: string, context: ArgContext): void {
  const handler = OPTION_HANDLERS[arg];
  if (handler) {
    handler(options, context);
    return;
  }
  if (arg.startsWith('-')) {
    fail(`unknown option ${arg}`);
  }
  options.folders.push(arg);
}

function parseInto(options: Options, argv: string[]): void {
  const context: ArgContext = { argv, index: 0 };
  while (context.index < argv.length) {
    const arg = argv[context.index];
    context.index += 1;
    parseArg(options, arg, context);
  }
}

function expandFolder(folder: string): string {
  if (folder === '~' || folder.startsWith('~/')) {
    const home = os.homedir();
    const suffix = folder.slice(1);
    return path.join(home, suffix);
  }
  return folder;
}

function resolveFolder(folder: string): string {
  const expanded = expandFolder(folder);
  return path.resolve(expanded);
}

function foldersOrDefault(folders: string[]): string[] {
  if (folders.length > 0) {
    return folders;
  }
  return [process.cwd()];
}

function validateFolder(folder: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(folder);
  } catch {
    fail(`no such folder: ${folder}`);
  }
  if (!stat.isDirectory()) {
    fail(`not a folder: ${folder}`);
  }
}

function validateFolders(folders: string[]): void {
  for (const folder of folders) {
    validateFolder(folder);
  }
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    folders: [],
    host: DEFAULT_HOST,
    port: 0,
    open: true,
  };
  parseInto(options, argv);
  const chosen = foldersOrDefault(options.folders);
  const folders = chosen.map(resolveFolder);
  const unique = new Set(folders);
  options.folders = [...unique];
  validateFolders(options.folders);
  return options;
}

function browserCommand(platform: string): string {
  if (platform === 'darwin') {
    return 'open';
  }
  if (platform === 'win32') {
    return 'cmd';
  }
  return 'xdg-open';
}

function browserArgs(platform: string, url: string): string[] {
  if (platform === 'win32') {
    return ['/c', 'start', '', url];
  }
  return [url];
}

function reportBrowserError(url: string): void {
  console.error(`${BROWSER_ERROR} ${url}`);
}

function openBrowser(url: string): void {
  const platform = process.platform;
  const command = browserCommand(platform);
  const args = browserArgs(platform, url);
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => reportBrowserError(url));
    child.unref();
  } catch {
    reportBrowserError(url);
  }
}

function resolveTheme(chosen: CliTheme | 'auto' | undefined, saved: CliTheme | undefined): CliTheme | 'auto' {
  if (chosen) {
    return chosen;
  }
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }
  return 'dark';
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const options = parseArgs(argv);
  const saved = await readCliState();
  const theme = resolveTheme(options.theme, saved.theme);

  const running = await startServer({
    folders: options.folders,
    host: options.host,
    port: options.port,
    theme,
    onLog: (line) => console.log(`Braniac · ${line}`),
  });

  console.log('');
  console.log('Braniac');
  console.log(`  Tours:   ${running.url}`);
  console.log(`  Folders: ${options.folders.join(', ')}`);
  console.log('  Keep this window running beside your CLI; tours appear here automatically.');
  console.log('  Press Ctrl+C to stop the sidebar.');
  console.log('');

  if (options.open) {
    openBrowser(running.url);
  } else {
    console.log(`Open ${running.url} in a browser window beside your terminal.`);
  }

  let isClosing = false;
  const shutdown = async (): Promise<void> => {
    if (isClosing) {
      return;
    }
    isClosing = true;
    console.log('\nBraniac · stopping the CLI sidebar');
    await running.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

void main().catch((error: unknown) => {
  const message = errorMessage(error);
  console.error(`Braniac could not start the CLI sidebar: ${message}`);
  process.exit(1);
});
