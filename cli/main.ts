import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { readCliState } from './cliState';
import { startServer } from './server';
import type { CliTheme } from '../shared/cli/theme';

type Options = {
  folders: string[];
  host: string;
  port: number;
  theme?: CliTheme | 'auto';
  open: boolean;
};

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

function version(): string {
  if (process.env.BRANIAC_VERSION) {
    return process.env.BRANIAC_VERSION;
  }
  try {
    const file = path.resolve(__dirname, '..', '..', 'package.json');
    return (JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function fail(message: string): never {
  console.error(`Braniac: ${message}`);
  console.error('Run "braniac --help" for usage.');
  process.exit(1);
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    folders: [],
    host: '127.0.0.1',
    port: 0,
    open: true,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = (name: string): string => {
      const next = argv[++i];
      if (next === undefined) {
        fail(`${name} needs a value`);
      }
      return next;
    };
    switch (arg) {
      case '-h':
      case '--help':
        console.log(HELP);
        process.exit(0);
        break;
      case '-v':
      case '--version':
        console.log(version());
        process.exit(0);
        break;
      case '--folder':
        options.folders.push(value('--folder'));
        break;
      case '--port': {
        const port = Number(value('--port'));
        if (!Number.isInteger(port) || port < 0 || port > 65535) {
          fail('--port needs a number between 0 and 65535');
        }
        options.port = port;
        break;
      }
      case '--host':
        options.host = value('--host');
        break;
      case '--theme': {
        const theme = value('--theme');
        if (theme !== 'dark' && theme !== 'light' && theme !== 'auto') {
          fail('--theme needs dark, light or auto');
        }
        options.theme = theme;
        break;
      }
      case '--no-open':
        options.open = false;
        break;
      default:
        if (arg.startsWith('-')) {
          fail(`unknown option ${arg}`);
        }
        options.folders.push(arg);
        break;
    }
  }

  const expand = (folder: string): string =>
    folder === '~' || folder.startsWith('~/') ? path.join(os.homedir(), folder.slice(1)) : folder;
  const folders = (options.folders.length > 0 ? options.folders : [process.cwd()]).map((folder) =>
    path.resolve(expand(folder)),
  );
  options.folders = [...new Set(folders)];
  for (const folder of options.folders) {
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
  return options;
}

function openBrowser(url: string): void {
  const platform = process.platform;
  const command = platform === 'darwin' ? 'open' : platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => console.error(`Braniac: could not open a browser. Open ${url}`));
    child.unref();
  } catch {
    console.error(`Braniac: could not open a browser. Open ${url}`);
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const saved = await readCliState();
  const theme =
    options.theme ?? (saved.theme === 'light' || saved.theme === 'dark' ? saved.theme : 'dark');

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

void main().catch((error: unknown) => {
  console.error(`Braniac could not start the CLI sidebar: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
