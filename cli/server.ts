import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as http from 'http';
import type { AddressInfo } from 'net';
import * as path from 'path';

import { cliPageHtml } from '../shared/cli/page';
import type { CliTheme } from '../shared/cli/theme';
import { COMMANDS } from '../shared/model';
import { writeJson } from './bridge';
import { WINDOWS_ROOT } from './paths';
import { Player } from './player';
import { readPluginStatus } from './pluginStatus';

const ASSETS = path.join(__dirname, 'client');
const HEARTBEAT_MS = 30_000;
const PLUGIN_POLL_MS = 3_000;
const SSE_PING_MS = 20_000;
const MAX_BODY_BYTES = 1024 * 1024;
const NO_STORE = 'no-store';
const ASSET_GUIDE = 'guide.js';
const ASSET_MERMAID = 'mermaid.min.js';
const ASSET_PREFIX = '/assets/';
const MESSAGE_PATH = '/message';
const EVENT_PATH = '/events';
const INDEX_PATHS = ['/', '/index.html'];
const FAVICON_PATH = '/favicon.ico';

type Client = http.ServerResponse;
type MessageHandler = (message: InMessage) => Promise<void> | void;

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
  private readonly file = path.join(WINDOWS_ROOT, `cli-${process.pid}-${crypto.randomBytes(4).toString('hex')}.json`);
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

function isKnownAsset(name: string): boolean {
  return name === ASSET_GUIDE || name === ASSET_MERMAID;
}

function isIndexPath(pathname: string): boolean {
  return INDEX_PATHS.includes(pathname);
}

function bindingHost(host: string): string {
  if (host === '0.0.0.0' || host === '::') {
    return '127.0.0.1';
  }
  return host;
}

function formatHost(host: string): string {
  if (host.includes(':')) {
    return `[${host}]`;
  }
  return host;
}

function portOf(address: string | AddressInfo | null, fallback: number): number {
  if (typeof address === 'object' && address) {
    return address.port;
  }
  return fallback;
}

function isAllowedOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    return parsed.host === req.headers.host;
  } catch {
    return false;
  }
}

function parseMessage(body: string): InMessage | undefined {
  try {
    return JSON.parse(body) as InMessage;
  } catch {
    return undefined;
  }
}

function toBuffer(chunk: Buffer | string | Uint8Array): Buffer {
  if (Buffer.isBuffer(chunk)) {
    return chunk;
  }
  return Buffer.from(chunk);
}

async function ensureAssets(): Promise<void> {
  for (const name of [ASSET_GUIDE, ASSET_MERMAID]) {
    const file = path.join(ASSETS, name);
    try {
      await fs.access(file);
    } catch {
      throw new Error(`Braniac CLI assets are missing. Run "npm run cli:build" first (looked in ${ASSETS}).`);
    }
  }
}

async function listen(server: http.Server, port: number, host: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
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

  const messageHandlers: Record<string, MessageHandler> = {
    ready: async () => {
      await broadcastState();
    },
    command: async (message) => {
      if (message.type !== 'command') {
        return;
      }
      const command = message.command;
      if (command === COMMANDS.next) {
        await player.next();
        return;
      }
      if (command === COMMANDS.prev) {
        await player.prev();
        return;
      }
      if (command === COMMANDS.end) {
        await player.end();
      }
    },
    question: async (message) => {
      if (message.type !== 'question' || typeof message.text !== 'string') {
        return;
      }
      await player.ask(message.text);
    },
    goto: async (message) => {
      if (message.type !== 'goto' || !Number.isInteger(message.index)) {
        return;
      }
      await player.goTo(message.index);
    },
    reveal: async (message) => {
      if (message.type !== 'reveal') {
        return;
      }
      await player.reveal();
    },
    activityRating: async (message) => {
      if (message.type !== 'activityRating' || typeof message.id !== 'string') {
        return;
      }
      let answer = '';
      if (typeof message.answer === 'string') {
        answer = message.answer;
      }
      await player.recordActivity(message.id, answer, message.rating);
    },
    activityCheck: async (message) => {
      if (message.type !== 'activityCheck' || typeof message.id !== 'string') {
        return;
      }
      if (typeof message.answer !== 'string') {
        return;
      }
      await player.checkActivity(message.id, message.answer);
    },
    recallFeedback: async (message) => {
      if (message.type !== 'recallFeedback') {
        return;
      }
      await player.requestRecallFeedback(message.items);
    },
    stepCheck: async (message) => {
      if (message.type !== 'stepCheck' || typeof message.step !== 'number') {
        return;
      }
      await player.checkStep(message.step, message.state);
    },
    closeRecall: async (message) => {
      if (message.type !== 'closeRecall') {
        return;
      }
      await player.closeRecall();
    },
    skipQuiz: async (message) => {
      if (message.type !== 'skipQuiz') {
        return;
      }
      await player.skipQuiz();
    },
    showQuizResult: async (message) => {
      if (message.type !== 'showQuizResult') {
        return;
      }
      await player.showQuizResult();
    },
    revealStep: async (message) => {
      if (message.type !== 'revealStep' || !Number.isInteger(message.step)) {
        return;
      }
      await player.revealStep(message.step);
    },
    revealExchange: async (message) => {
      if (message.type !== 'revealExchange' || typeof message.id !== 'string') {
        return;
      }
      await player.revealExchange(message.id);
    },
    replay: async (message) => {
      if (message.type !== 'replay') {
        return;
      }
      if (typeof message.sessionId !== 'string' || typeof message.tourId !== 'string') {
        return;
      }
      await player.replay(message.sessionId, message.tourId);
    },
    refreshHistory: async (message) => {
      if (message.type !== 'refreshHistory') {
        return;
      }
      await player.refreshHistory();
    },
    historyScope: async (message) => {
      if (message.type !== 'historyScope') {
        return;
      }
      await player.setHistoryScope(message.id);
    },
    historyPage: async (message) => {
      if (message.type !== 'historyPage') {
        return;
      }
      await player.setHistoryPage(message.id);
    },
    questionsPage: async (message) => {
      if (message.type !== 'questionsPage') {
        return;
      }
      await player.setQuestionsPage(message.id);
    },
    theme: async (message) => {
      if (message.type !== 'theme') {
        return;
      }
      if (message.theme !== 'light' && message.theme !== 'dark') {
        return;
      }
      theme = message.theme;
      await player.setTheme(message.theme);
    },
    openDiagram: async (message) => {
      if (message.type !== 'openDiagram' || typeof message.source !== 'string') {
        return;
      }
      broadcast({ type: 'diagram', source: message.source });
    },
    saveProfile: async (message) => {
      if (message.type !== 'saveProfile') {
        return;
      }
      await player.saveProfile({
        level: message.level,
        goals: message.goals,
        focus: message.focus,
        quiz: message.quiz,
      });
    },
    skipOnboarding: async (message) => {
      if (message.type !== 'skipOnboarding') {
        return;
      }
      await player.skipOnboarding();
    },
    installPlugin: (message) => {
      if (message.type !== 'installPlugin') {
        return;
      }
      player.installPlugin();
    },
    editProfile: (message) => {
      if (message.type !== 'editProfile') {
        return;
      }
      player.editProfile();
    },
    cancelProfile: (message) => {
      if (message.type !== 'cancelProfile') {
        return;
      }
      player.cancelProfile();
    },
  };

  async function handleMessage(message: InMessage | undefined): Promise<void> {
    if (!message || typeof message !== 'object') {
      return;
    }
    const handler = messageHandlers[message.type];
    if (!handler) {
      return;
    }
    await handler(message);
  }

  async function readBody(req: http.IncomingMessage): Promise<string | undefined> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = toBuffer(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        return undefined;
      }
      chunks.push(buffer);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  function requestUrl(req: http.IncomingMessage): URL {
    const raw = req.url ?? '/';
    const host = req.headers.host ?? 'localhost';
    const base = `http://${host}`;
    return new URL(raw, base);
  }

  function sendStatus(res: Client, status: number): void {
    res.writeHead(status).end();
  }

  function serveIndex(res: Client): void {
    const nonce = crypto.randomBytes(16).toString('base64');
    const mermaidSrc = `/assets/${ASSET_MERMAID}`;
    const guideSrc = `/assets/${ASSET_GUIDE}`;
    const html = cliPageHtml({
      nonce,
      theme,
      mermaidSrc,
      guideSrc,
    });
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': NO_STORE,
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
  }

  async function serveEvents(req: http.IncomingMessage, res: Client): Promise<void> {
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
  }

  async function serveMessage(req: http.IncomingMessage, res: Client): Promise<void> {
    if (!isAllowedOrigin(req)) {
      sendStatus(res, 403);
      return;
    }
    const body = await readBody(req);
    if (body === undefined) {
      sendStatus(res, 413);
      return;
    }
    const message = parseMessage(body);
    if (message === undefined) {
      sendStatus(res, 400);
      return;
    }
    try {
      await handleMessage(message);
    } catch {
      sendStatus(res, 400);
      return;
    }
    res.writeHead(204, { 'Cache-Control': NO_STORE }).end();
  }

  async function serveAsset(res: Client, name: string): Promise<void> {
    if (!isKnownAsset(name)) {
      sendStatus(res, 404);
      return;
    }
    try {
      const file = path.join(ASSETS, name);
      const content = await fs.readFile(file);
      res.writeHead(200, {
        'Content-Type': contentType(name),
        'Cache-Control': NO_STORE,
        'Content-Length': content.length,
      });
      res.end(content);
    } catch {
      sendStatus(res, 404);
    }
  }

  async function handleGet(req: http.IncomingMessage, res: Client, url: URL): Promise<void> {
    if (isIndexPath(url.pathname)) {
      serveIndex(res);
      return;
    }
    if (url.pathname === EVENT_PATH) {
      await serveEvents(req, res);
      return;
    }
    if (url.pathname.startsWith(ASSET_PREFIX)) {
      const name = url.pathname.slice(ASSET_PREFIX.length);
      await serveAsset(res, name);
      return;
    }
    if (url.pathname === FAVICON_PATH) {
      sendStatus(res, 204);
      return;
    }
    sendStatus(res, 404);
  }

  async function handlePost(req: http.IncomingMessage, res: Client, url: URL): Promise<void> {
    if (url.pathname !== MESSAGE_PATH) {
      sendStatus(res, 404);
      return;
    }
    await serveMessage(req, res);
  }

  async function handleRequest(req: http.IncomingMessage, res: Client): Promise<void> {
    const url = requestUrl(req);
    if (req.method === 'GET') {
      await handleGet(req, res, url);
      return;
    }
    if (req.method === 'POST') {
      await handlePost(req, res, url);
      return;
    }
    sendStatus(res, 404);
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  await listen(server, options.port, options.host);

  const address = server.address();
  const port = portOf(address, options.port);
  const boundHost = bindingHost(options.host);
  const host = formatHost(boundHost);
  const url = `http://${host}:${port}/`;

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
    const status = await readPluginStatus(options.folders);
    player.setPlugin(status);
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
