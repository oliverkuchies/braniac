import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { HostFileEntry, HostProcessResult } from './host';

/**
 * Host-building helpers for the Braniac adapters.
 *
 * These implement pieces of the `EngineHost` contract against a Node runtime: process
 * execution, filesystem helpers, a cancellable sleep, and reading the shared plugin
 * skills. Adapters whose provider SDK already exposes equivalents (Claude Code) keep
 * delegating to the SDK; the OpenCode adapter imports these to build the same host.
 */

export type RunProcessOptions = { stdin?: string; timeoutMs?: number };

export type SleepOptions = { signal?: AbortSignal };

export type SkillFile = {
  folder: string;
  path: string;
  description: string;
  body: string;
  autoinvoke?: boolean;
};

function abortError(): Error {
  return new Error('aborted');
}

export function sleep(ms: number, options?: SleepOptions): Promise<void> {
  const signal = options?.signal;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = abortError();
      reject(error);
      return;
    }
    const abort = (): void => {
      clearTimeout(timer);
      const error = abortError();
      reject(error);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export function runProcess(argv: string[], options?: RunProcessOptions): Promise<HostProcessResult> {
  return new Promise((resolve, reject) => {
    const [command, ...args] = argv;
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (options?.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
      }, options.timeoutMs);
    }
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (error) => {
      if (timer) {
        clearTimeout(timer);
      }
      reject(error);
    });
    child.on('close', (code) => {
      if (timer) {
        clearTimeout(timer);
      }
      const output = Buffer.concat(stdout).toString('utf8');
      const errors = Buffer.concat(stderr).toString('utf8');
      if (timedOut) {
        resolve({ exitCode: 124, stdout: output, stderr: errors });
        return;
      }
      resolve({ exitCode: code ?? 1, stdout: output, stderr: errors });
    });
    if (options?.stdin !== undefined) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

export async function fileExists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export async function listDir(dir: string): Promise<HostFileEntry[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries.map((entry) => ({ name: entry.name }));
}

type Frontmatter = { header: string; body: string };

type SkillParts = { description: string; body: string; autoinvoke?: boolean };

function frontmatterOf(text: string): Frontmatter | undefined {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) {
    return undefined;
  }
  return { header: match[1], body: match[2] };
}

function frontmatterDescription(header: string): string {
  const match = /^description:\s*(.+)$/m.exec(header);
  if (!match) {
    return '';
  }
  return match[1].trim();
}

function stripFrontmatter(text: string): SkillParts {
  const match = frontmatterOf(text);
  if (!match) {
    return { description: '', body: text };
  }
  const description = frontmatterDescription(match.header);
  const hidden = /^user-invocable:\s*false\s*$/m.test(match.header);
  if (hidden) {
    return { description, body: match.body, autoinvoke: false };
  }
  return { description, body: match.body };
}

export async function loadSkillFiles(root: string, folders: string[]): Promise<SkillFile[]> {
  const skills: SkillFile[] = [];
  for (const folder of folders) {
    const filePath = path.join(root, folder, 'SKILL.md');
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = stripFrontmatter(raw);
    const skill: SkillFile = {
      folder,
      path: filePath,
      description: parsed.description,
      body: parsed.body,
    };
    if (parsed.autoinvoke === false) {
      skill.autoinvoke = false;
    }
    skills.push(skill);
  }
  return skills;
}
