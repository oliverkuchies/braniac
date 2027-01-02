/**
 * Provider-neutral contract the Braniac engine runs against.
 *
 * Claude Code and OpenCode each implement this host in their own adapter. The engine never imports a provider SDK,
 * so another assistant can add itself by implementing the same interface.
 */

export type ProviderKind = 'claude-code' | 'opencode';

export type SkillName = 'setup' | 'tour' | 'voice';
export type ToolName = 'start_tour' | 'say' | 'learner_profile' | 'tour_position' | 'setup';

export type ProviderProfile = {
  id: ProviderKind;
  /** Product name used in sentences, e.g. "Claude Code" or "OpenCode". */
  name: string;
  /** Name of the CLI the user is sitting in, e.g. "Claude Code CLI" or "OpenCode CLI". */
  cliName: string;
  /** Terminal the user is sitting in, e.g. "Claude Code terminal" or "OpenCode terminal". */
  terminalName: string;
  /** Description of this plugin host, e.g. "this Claude Code plugin". */
  pluginPhrase: string;
  setupCommand: string;
  tourCommand: string;
  setupOffer(command: string): string;
  skillName(name: SkillName): string;
  toolName(name: ToolName): string;
};

export type HostFileEntry = { name: string };

export type HostSession = {
  id(): Promise<string>;
  cwd(): Promise<string>;
  root(): Promise<string | undefined>;
  messages(): Promise<unknown>;
};

export type HostFs = {
  read(path: string): Promise<string>;
  write(path: string, text: string): Promise<void>;
  list(path: string): Promise<HostFileEntry[]>;
  exists(path: string): Promise<boolean>;
};

export type HostEnv = {
  get(name: string): Promise<string | undefined>;
};

export type HostClock = {
  now(): Promise<number>;
  sleep(ms: number, options?: { signal?: AbortSignal }): Promise<void>;
  every(ms: number, callback: () => void): void | Promise<void>;
};

export type HostProcessResult = {
  exitCode: number;
  stdout: string;
  stderr?: string;
  isStdoutTruncated?: boolean;
};

export type HostProcess = {
  run(argv: string[], options?: { stdin?: string; timeoutMs?: number }): Promise<HostProcessResult>;
};

export type HostUi = {
  toast(text: string, options?: { timeoutMs?: number }): void | Promise<void>;
  log(text: string, options?: { to?: string }): void | Promise<void>;
};

export type HostStore = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
};

export type HostAgentTask = 'tour' | 'question';

export type HostAgentSpawn = {
  prompt: string;
  description: string;
  task: HostAgentTask;
  subagentType: string;
};

export type HostAgent = {
  spawn(input: HostAgentSpawn): Promise<{ agentId?: string }>;
};

export type HostToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  isDeferred?: boolean;
};

export type HostTool = {
  register(definition: HostToolDefinition): Promise<void>;
};

export type HostPrompt = {
  suggest(input: { text: string }): Promise<unknown>;
};

export type EngineHost = {
  provider: ProviderProfile;
  session: HostSession;
  fs: HostFs;
  env: HostEnv;
  clock: HostClock;
  process: HostProcess;
  ui: HostUi;
  store: HostStore;
  agent: HostAgent;
  tool: HostTool;
  prompt: HostPrompt;
};
