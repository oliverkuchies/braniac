import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as http from 'http';
import * as path from 'path';
import { readPluginStatus } from './pluginStatus';
import { Player } from './player';
import { writeJson } from './bridge';
import { WINDOWS_ROOT } from './paths';
import { cliPageHtml } from '../shared/cli/page';
import type { CliTheme } from '../shared/cli/theme';
import { COMMANDS } from '../shared/model';

const ASSETS = path.join(__dirname, 'client');
const HEARTBEAT_MS = 30_000;
const PLUGIN_POLL_MS = 3_000;
const SSE_PING_MS = 20_000;
const MAX_BODY_BYTES = 1024 * 1024;

type Client = http.ServerResponse;

export type ServerOptions = {
  folders: string[];
  host: string;
  port: number;
  theme: CliTheme | 'auto';
  onLog?: (line: string) => void;
};

type InMessage =
  | { type: 'ready' }
  | { type: 'command'; command: string }
  | { type: 'question'; text: string }
  | { type: 'goto'; index: number }
  | { type: 'reveal' }
  | { type: 'activityRating'; id: string; rating: unknown; answer?: unknown }
  | { type: 'activityCheck'; id: string; answer?: unknown }
  | { type: 'recallFeedback'; items: unknown }
  | { type: 'stepCheck'; step: unknown; state: unknown }
  | { type: 'revealStep'; step: number }
  | { type: 'closeRecall' }
  | { type: 'skipQuiz' }
  | { type: 'showQuizResult' }
  | { type: 'revealExchange'; id: string }
  | { type: 'replay'; sessionId: string; tourId: string }
  | { type: 'refreshHistory' }
  | { type: 'historyScope'; id: unknown }
  | { type: 'historyPage'; id: unknown }
  | { type: 'questionsPage'; id: unknown }
  | { type: 'theme'; theme: unknown }
  | { type: 'openDiagram'; source: string }
  | { type: 'saveProfile'; level: unknown; goals: unknown; focus: unknown; quiz: unknown; telemetry?: unknown }
  | { type: 'skipOnboarding' }
  | { type: 'installPlugin' }
  | { type: 'editProfile' }
  | { type: 'cancelProfile' };

class WindowPresence {
  private readonly file = path.join(
    WINDOWS_ROOT,
    `cli-${process.pid}-${crypto.randomBytes(4).toString('hex')}.json`,
  );
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(private readonly folders: string[]) {
    this.timer = setInterval(() => void this.beat(), HEARTBEAT_MS);
    void this.beat();
  }

  async dispose(): Promise<void> {
    clearInterval(this.timer);
    await fs.rm(this.file, { force: true });
  }

  private async beat(): Promise<void> {
    try {
      await writeJson(this.file, { folders: this.folders, at: Date.now() });
    } catch {
      return;
    }
  }
}

function contentType(file: string): string {
  switch (path.extname(file)) {
    case '.js':
      return 'text/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

async function ensureAssets(): Promise<void> {
  for (const name of ['guide.js', 'mermaid.min.js']) {
    try {
      await fs.access(path.join(ASSETS, name));
    } catch {
      throw new Error(`Braniac CLI assets are missing. Run "npm run cli:build" first (looked in ${ASSETS}).`);
    }
  }
}

export type RunningServer = {
  url: string;
  close: () => Promise<void>;
};

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  await ensureAssets();

  const clients = new Set<Client>();
  const log = options.onLog ?? ((line: string) => console.log(line));
  let theme = options.theme;

  const player = new Player({
    folders: options.folders,
    onLog: log,
    onChange: () => void broadcastState(),
  });

  function send(client: Client, message: unknown): void {
    if (client.writableEnded) {
      return;
    }
    client.write(`data: ${JSON.stringify(message)}\n\n`);
  }

  let broadcasting: Promise<void> = Promise.resolve();

  function broadcastState(): Promise<void> {
    broadcasting = broadcasting
      .then(async () => {
        if (clients.size === 0) {
          return;
        }
        const payload = await player.state();
        const data = JSON.stringify({ type: 'state', payload });
        for (const client of clients) {
          if (!client.writableEnded) {
            client.write(`data: ${data}\n\n`);
          }
        }
      })
      .catch(() => undefined);
    return broadcasting;
  }

  function broadcast(message: unknown): void {
    const data = JSON.stringify(message);
    for (const client of clients) {
      if (!client.writableEnded) {
        client.write(`data: ${data}\n\n`);
      }
    }
  }

  async function handleMessage(message: InMessage | undefined): Promise<void> {
    if (!message || typeof message !== 'object') {
      return;
    }
    switch (message.type) {
      case 'ready':
        await broadcastState();
        return;
      case 'command':
        if (message.command === COMMANDS.next) {
          await player.next();
        } else if (message.command === COMMANDS.prev) {
          await player.prev();
        } else if (message.command === COMMANDS.end) {
          await player.end();
        }
        return;
      case 'question':
        if (typeof message.text === 'string') {
          await player.ask(message.text);
        }
        return;
      case 'goto':
        if (Number.isInteger(message.index)) {
          await player.goTo(message.index);
        }
        return;
      case 'activityRating':
        if (typeof message.id === 'string') {
          await player.recordActivity(message.id, typeof message.answer === 'string' ? message.answer : '', message.rating);
        }
        return;
      case 'activityCheck':
        if (typeof message.id === 'string' && typeof message.answer === 'string') {
          await player.checkActivity(message.id, message.answer);
        }
        return;
      case 'recallFeedback':
        await player.requestRecallFeedback(message.items);
        return;
      case 'stepCheck':
        if (typeof message.step === 'number') {
          await player.checkStep(message.step, message.state);
        }
        return;
      case 'closeRecall':
        await player.closeRecall();
        return;
      case 'skipQuiz':
        await player.skipQuiz();
        return;
      case 'showQuizResult':
        await player.showQuizResult();
        return;
      case 'revealStep':
        if (Number.isInteger(message.step)) {
          await player.revealStep(message.step);
        }
        return;
      case 'reveal':
        await player.reveal();
        return;
      case 'revealExchange':
        if (typeof message.id === 'string') {
          await player.revealExchange(message.id);
        }
        return;
      case 'replay':
        if (typeof message.sessionId === 'string' && typeof message.tourId === 'string') {
          await player.replay(message.sessionId, message.tourId);
        }
        return;
      case 'refreshHistory':
        await player.refreshHistory();
        return;
      case 'historyScope':
        await player.setHistoryScope(message.id);
        return;
      case 'historyPage':
        await player.setHistoryPage(message.id);
        return;
      case 'questionsPage':
        await player.setQuestionsPage(message.id);
        return;
      case 'theme':
        if (message.theme === 'light' || message.theme === 'dark') {
          theme = message.theme;
          await player.setTheme(message.theme);
        }
        return;
      case 'openDiagram':
        if (typeof message.source === 'string') {
          broadcast({ type: 'diagram', source: message.source });
        }
        return;
      case 'saveProfile':
        await player.saveProfile(message.level, message.goals, message.focus, message.quiz);
        return;
      case 'skipOnboarding':
        await player.skipOnboarding();
        return;
      case 'installPlugin':
        player.installPlugin();
        return;
      case 'editProfile':
        player.editProfile();
        return;
      case 'cancelProfile':
        player.cancelProfile();
        return;
    }
  }

  async function readBody(req: http.IncomingMessage): Promise<string | undefined> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        return undefined;
      }
      chunks.push(buffer);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const nonce = crypto.randomBytes(16).toString('base64');
      const html = cliPageHtml({
        nonce,
        theme,
        mermaidSrc: '/assets/mermaid.min.js',
        guideSrc: '/assets/guide.js',
      });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': [
          "default-src 'none'",
          "img-src 'self' https: data:",
          "style-src 'self' 'unsafe-inline'",
          `script-src 'nonce-${nonce}'`,
          "font-src 'self'",
          "connect-src 'self'",
          "frame-ancestors 'none'",
        ].join('; '),
      });
      res.end(html);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      res.write(': connected\n\n');
      clients.add(res);
      req.on('close', () => {
        clients.delete(res);
      });
      try {
        const payload = await player.state();
        send(res, { type: 'state', payload });
      } catch {
        return;
      }
      return;
    }

    if (req.method === 'POST' && url.pathname === '/message') {
      const origin = req.headers.origin;
      if (origin) {
        try {
          if (new URL(origin).host !== req.headers.host) {
            res.writeHead(403).end();
            return;
          }
        } catch {
          res.writeHead(403).end();
          return;
        }
      }
      const body = await readBody(req);
      if (body === undefined) {
        res.writeHead(413).end();
        return;
      }
      try {
        await handleMessage(JSON.parse(body) as InMessage);
        res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      } catch {
        res.writeHead(400).end();
      }
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/assets/')) {
      const name = url.pathname.slice('/assets/'.length);
      if (name !== 'guide.js' && name !== 'mermaid.min.js') {
        res.writeHead(404).end();
        return;
      }
      try {
        const content = await fs.readFile(path.join(ASSETS, name));
        res.writeHead(200, {
          'Content-Type': contentType(name),
          'Cache-Control': 'no-store',
          'Content-Length': content.length,
        });
        res.end(content);
      } catch {
        res.writeHead(404).end();
      }
      return;
    }

    if (req.method === 'GET' && url.pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }

    res.writeHead(404).end();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, options.host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;
  const host = options.host === '0.0.0.0' || options.host === '::' ? '127.0.0.1' : options.host;
  const url = `http://${host.includes(':') ? `[${host}]` : host}:${port}/`;

  const presence = new WindowPresence(options.folders);
  const pluginTimer = setInterval(() => {
    void readPluginStatus(options.folders)
      .then((status) => player.setPlugin(status))
      .catch(() => undefined);
  }, PLUGIN_POLL_MS);
  const pingTimer = setInterval(() => {
    for (const client of clients) {
      if (!client.writableEnded) {
        client.write(': ping\n\n');
      }
    }
  }, SSE_PING_MS);

  try {
    player.setPlugin(await readPluginStatus(options.folders));
  } catch {
    player.setPlugin('missing');
  }
  await player.start();

  return {
    url,
    close: async () => {
      clearInterval(pluginTimer);
      clearInterval(pingTimer);
      player.dispose();
      await presence.dispose();
      for (const client of clients) {
        client.end();
      }
      clients.clear();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    },
  };
}
