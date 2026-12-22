import * as vscode from 'vscode';

import {
  diagramPageHtml,
  formatWhen,
  guidePageHtml,
  HistoryScope,
  HistoryView,
  historyView,
  plural,
  ProfileView,
  renderState,
} from '../shared/guideHtml';
import { escapeHtml } from '../shared/html';
import { ClaudePluginStatus } from './claudePlugin';
import { HistorySession, HistoryTour, TourHistory } from './history';
import { ONBOARDING_DISMISSED_KEY } from './onboarding';
import { ProfileStore } from './profile';
import { Telemetry } from './telemetry';
import { COMMANDS, GUIDE_VIEW_ID, GuideState, TourController } from './tour';
import { pageOptions, renderMarkdown } from './webview';

const ALLOWED_COMMANDS = new Set<string>([COMMANDS.next, COMMANDS.prev, COMMANDS.end]);
const HISTORY_SCOPE_KEY = 'braniac.historyScope';
const HISTORY_PAGE_KEY = 'braniac.historyPage';
const DETAIL_SEPARATOR = ' · ';

type Message =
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
  | { type: 'openDiagram'; source: string }
  | { type: 'saveProfile'; level: unknown; goals: unknown; focus: unknown; quiz: unknown; telemetry?: unknown }
  | { type: 'skipOnboarding' }
  | { type: 'installPlugin' }
  | { type: 'editProfile' }
  | { type: 'cancelProfile' };

type OpenPastTourInput = {
  tour: TourController;
  history: TourHistory;
  sessionId: string;
  tourId: string;
};

type QuickPickTourItem = vscode.QuickPickItem & { sessionId?: string; tourId?: string };

type RenderPostInput = {
  view: vscode.WebviewView;
  state: GuideState;
  html: string;
  scrollToTop: boolean;
};

type MessageHandlers = {
  [K in Message['type']]: (message: Extract<Message, { type: K }>) => Promise<void>;
};

type AnyMessageHandler = (message: Message) => Promise<void>;

export async function openPastTour(input: OpenPastTourInput): Promise<void> {
  const { tour, history, sessionId, tourId } = input;
  const found = await history.open(sessionId, tourId);
  if (!found) {
    void vscode.window.showWarningMessage('Braniac could not find that tour any more.');
    await history.refresh();
    return;
  }
  await tour.replay(found.tour, found.exchanges);
}

export async function pickPastTour(tour: TourController, history: TourHistory): Promise<void> {
  await history.refresh();
  const sessions = history.sessions.filter((session) => session.isInProject);
  if (sessions.length === 0) {
    void vscode.window.showInformationMessage('No past Braniac tours for the files in this workspace yet.');
    return;
  }
  const items = buildQuickPickItems(sessions);
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Braniac: past tours in this project',
    placeHolder: 'Pick a tour to replay',
    matchOnDescription: true,
  });
  if (picked?.sessionId && picked.tourId) {
    await openPastTour({ tour, history, sessionId: picked.sessionId, tourId: picked.tourId });
  }
}

function buildQuickPickItems(sessions: HistorySession[]): QuickPickTourItem[] {
  const items: QuickPickTourItem[] = [];
  for (const session of sessions) {
    addSessionItems(items, session);
  }
  return items;
}

function addSessionItems(items: QuickPickTourItem[], session: HistorySession): void {
  items.push({
    label: sessionHeaderLabel(session),
    kind: vscode.QuickPickItemKind.Separator,
  });
  for (const past of session.tours) {
    const item = tourPickItem(session.sessionId, past);
    items.push(item);
  }
}

function sessionHeaderLabel(session: HistorySession): string {
  if (!session.folder) {
    return session.title;
  }
  return `${session.title} · ${session.folder}`;
}

function tourPickItem(sessionId: string, past: HistoryTour): QuickPickTourItem {
  const detail = tourDetail(past);
  return {
    label: past.title,
    description: formatWhen(past.createdAt),
    detail,
    sessionId,
    tourId: past.id,
  };
}

function tourDetail(past: HistoryTour): string {
  const sections = sectionDetail(past.sections);
  const steps = plural(past.stepCount, 'step');
  const questions = questionDetail(past.questionCount);
  const parts = [...sections, steps, ...questions];
  return parts.join(DETAIL_SEPARATOR);
}

function sectionDetail(sections: string[]): string[] {
  if (sections.length === 0) {
    return [];
  }
  return [sections.join(DETAIL_SEPARATOR)];
}

function questionDetail(questionCount: number): string[] {
  if (!questionCount) {
    return [];
  }
  const label = plural(questionCount, 'question');
  return [label];
}

function errorReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function toPage(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  return Number(value);
}

function validPage(value: unknown): number | undefined {
  const page = toPage(value);
  if (!Number.isInteger(page)) {
    return undefined;
  }
  if (page < 0) {
    return undefined;
  }
  return page;
}

function ratingAnswer(answer: unknown): string {
  if (typeof answer === 'string') {
    return answer;
  }
  return '';
}

export class GuideView implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly viewId = GUIDE_VIEW_ID;
  private view: vscode.WebviewView | undefined;
  private diagramPanel: vscode.WebviewPanel | undefined;
  private lastHtml: string | undefined;
  private wasRefreshing = false;
  private renderCount = 0;
  private isEditingProfile = false;
  private questionsPage = 0;
  private lastTourId: string | undefined;
  private readonly subscriptions: vscode.Disposable[] = [];
  private readonly messageHandlers: MessageHandlers = {
    ready: async () => {
      this.lastHtml = undefined;
      this.history.refreshSoon();
      await this.update(true);
    },
    command: async (message) => {
      if (ALLOWED_COMMANDS.has(message.command)) {
        await vscode.commands.executeCommand(message.command);
      }
    },
    question: async (message) => {
      if (typeof message.text === 'string' && message.text.trim()) {
        await this.tour.ask(message.text);
      }
    },
    goto: async (message) => {
      if (Number.isInteger(message.index)) {
        await this.tour.goTo(message.index);
      }
    },
    reveal: async () => {
      await this.tour.revealCurrent();
    },
    activityRating: async (message) => {
      if (typeof message.id === 'string') {
        const answer = ratingAnswer(message.answer);
        await this.tour.recordActivity(message.id, answer, message.rating);
      }
    },
    activityCheck: async (message) => {
      if (typeof message.id === 'string' && typeof message.answer === 'string') {
        await this.tour.checkActivity(message.id, message.answer);
      }
    },
    recallFeedback: async (message) => {
      await this.tour.requestRecallFeedback(message.items);
    },
    stepCheck: async (message) => {
      if (typeof message.step === 'number') {
        await this.tour.checkStep(message.step, message.state);
      }
    },
    revealStep: async (message) => {
      if (Number.isInteger(message.step)) {
        await this.tour.revealStep(message.step);
      }
    },
    closeRecall: async () => {
      await this.tour.closeRecall();
    },
    skipQuiz: async () => {
      await this.tour.skipQuiz();
    },
    showQuizResult: async () => {
      await this.tour.showQuizResult();
    },
    revealExchange: async (message) => {
      if (typeof message.id === 'string') {
        await this.tour.revealExchange(message.id);
      }
    },
    replay: async (message) => {
      if (typeof message.sessionId === 'string' && typeof message.tourId === 'string') {
        await openPastTour({
          tour: this.tour,
          history: this.history,
          sessionId: message.sessionId,
          tourId: message.tourId,
        });
      }
    },
    refreshHistory: async () => {
      await this.history.refresh();
      await this.update(false);
    },
    historyScope: async (message) => {
      if (message.id === 'project' || message.id === 'all') {
        await this.memento.update(HISTORY_SCOPE_KEY, message.id);
        await this.memento.update(HISTORY_PAGE_KEY, 0);
        await this.update(false);
      }
    },
    historyPage: async (message) => {
      const page = validPage(message.id);
      if (page === undefined) {
        return;
      }
      await this.memento.update(HISTORY_PAGE_KEY, page);
      await this.update(false);
    },
    questionsPage: async (message) => {
      const page = validPage(message.id);
      if (page === undefined) {
        return;
      }
      this.questionsPage = page;
      await this.update(false);
    },
    openDiagram: async (message) => {
      if (typeof message.source === 'string') {
        this.telemetry.send('braniac.diagram.opened');
        this.openDiagram(message.source);
      }
    },
    saveProfile: async (message) => {
      const firstTime = this.profiles.profile === undefined;
      const profileInput = { level: message.level, goals: message.goals, focus: message.focus, quiz: message.quiz };
      const saved = await this.profiles.save(profileInput).catch(() => undefined);
      if (!saved) {
        void vscode.window.showErrorMessage(
          'Braniac could not save your topics of interest to ~/.braniac/profile.json.',
        );
        return;
      }
      if (typeof message.telemetry === 'boolean') {
        const telemetryConfig = vscode.workspace.getConfiguration('braniac.telemetry');
        await telemetryConfig.update('enabled', message.telemetry, vscode.ConfigurationTarget.Global);
      }
      const hasFocus = Boolean(saved.focus);
      this.telemetry.send(
        'braniac.profile.saved',
        { firstTime: String(firstTime), level: saved.level, hasFocus: String(hasFocus) },
        { topics: saved.goals.length },
      );
      this.isEditingProfile = false;
      await this.update(true);
      void vscode.window.showInformationMessage(
        'Braniac saved your topics of interest. Claude sessions pick them up on the next tour or question.',
      );
    },
    skipOnboarding: async () => {
      this.telemetry.send('braniac.onboarding.skipped');
      await this.memento.update(ONBOARDING_DISMISSED_KEY, true);
      await this.update(true);
    },
    installPlugin: async () => {
      void vscode.window.showInformationMessage(
        'Installing the Braniac plugin for Claude Code from here is coming soon.',
      );
    },
    editProfile: async () => {
      this.isEditingProfile = true;
      await this.update(true);
    },
    cancelProfile: async () => {
      this.isEditingProfile = false;
      await this.update(true);
    },
  };

  constructor(
    private readonly tour: TourController,
    private readonly history: TourHistory,
    private readonly extensionUri: vscode.Uri,
    private readonly profiles: ProfileStore,
    private readonly plugin: ClaudePluginStatus,
    private readonly telemetry: Telemetry,
    private readonly memento: vscode.Memento,
  ) {
    const pluginBadge = plugin.onDidChange(() => this.updateBadge());
    const tourChange = tour.onDidChange(({ isNewStep }) => void this.update(isNewStep));
    const historyChange = history.onDidChange(() => void this.update(false));
    const profileChange = profiles.onDidChange(() => void this.update(false));
    const pluginChange = plugin.onDidChange(() => void this.update(false));
    this.subscriptions.push(pluginBadge, tourChange, historyChange, profileChange, pluginChange);
  }

  async editProfile(): Promise<void> {
    this.isEditingProfile = true;
    await vscode.commands.executeCommand(`${GuideView.viewId}.focus`);
    await this.update(true);
  }

  private updateBadge(): void {
    if (!this.view) {
      return;
    }
    const tooltip = this.badgeTooltip();
    if (tooltip) {
      this.view.badge = { value: 1, tooltip };
      return;
    }
    this.view.badge = undefined;
  }

  private badgeTooltip(): string | undefined {
    if (this.plugin.status === 'disabled') {
      return 'The Braniac plugin is turned off in Claude Code';
    }
    if (this.plugin.status === 'missing') {
      return 'The Braniac plugin is not installed in Claude Code';
    }
    return undefined;
  }

  private historyScope(): HistoryScope {
    if (this.memento.get<HistoryScope>(HISTORY_SCOPE_KEY) === 'all') {
      return 'all';
    }
    return 'project';
  }

  private historyPage(): number {
    const page = this.memento.get<number>(HISTORY_PAGE_KEY);
    if (typeof page !== 'number') {
      return 0;
    }
    if (!Number.isFinite(page) || page <= 0) {
      return 0;
    }
    return Math.floor(page);
  }

  private profileView(state: GuideState): ProfileView {
    const profile = this.profiles.profile;
    const isOnboarding =
      this.profiles.loaded && !profile && !state.tour && !this.memento.get<boolean>(ONBOARDING_DISMISSED_KEY, false);
    return { profile, isOnboarding, isEditing: this.isEditingProfile, offerTelemetry: true };
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
    };
    this.lastHtml = undefined;
    const options = pageOptions(view.webview, this.extensionUri);
    view.webview.html = guidePageHtml(options);
    this.updateBadge();
    const messageSubscription = view.webview.onDidReceiveMessage((message: Message) => void this.onMessage(message));
    const visibilitySubscription = view.onDidChangeVisibility(() => this.handleVisibilityChange(view));
    const disposeSubscription = view.onDidDispose(() => {
      this.view = undefined;
    });
    this.subscriptions.push(messageSubscription, visibilitySubscription, disposeSubscription);
  }

  private handleVisibilityChange(view: vscode.WebviewView): void {
    if (!view.visible) {
      return;
    }
    this.history.refreshSoon();
    void this.plugin.refresh();
    void this.update(false);
  }

  dispose(): void {
    this.diagramPanel?.dispose();
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
  }

  private async update(scrollToTop: boolean): Promise<void> {
    const view = this.view;
    if (!view) {
      return;
    }
    const count = ++this.renderCount;
    const state = this.tour.state();
    this.syncTourState(state);
    const html = await this.renderHtml(state);
    if (count !== this.renderCount || this.view !== view) {
      return;
    }
    this.postRender({ view, state, html, scrollToTop });
  }

  private syncTourState(state: GuideState): void {
    const tourId = state.tour?.id;
    if (tourId !== this.lastTourId) {
      this.lastTourId = tourId;
      this.questionsPage = 0;
    }
    state.questionsPage = this.questionsPage;
  }

  private async renderHtml(state: GuideState): Promise<string> {
    try {
      const viewHistory = this.buildHistoryView();
      const profile = this.profileView(state);
      return await renderState(renderMarkdown, state, viewHistory, profile);
    } catch (error) {
      const reason = errorReason(error);
      const escaped = escapeHtml(reason);
      return `<p class="mermaid-error">Braniac could not draw this diagram: ${escaped}</p>`;
    }
  }

  private buildHistoryView(): HistoryView {
    const scope = this.historyScope();
    const page = this.historyPage();
    return historyView(this.history.sessions, scope, page);
  }

  private postRender(input: RenderPostInput): void {
    const { view, state, html, scrollToTop } = input;
    const isSame = this.isSameHtml(html, scrollToTop, state);
    this.wasRefreshing = state.refreshing === true;
    this.lastHtml = html;
    let postedHtml: string | undefined = html;
    if (isSame) {
      postedHtml = undefined;
    }
    void view.webview.postMessage({
      type: 'render',
      html: postedHtml,
      glossary: state.glossary,
      plugin: this.plugin.status,
      canAsk: state.canAsk && this.plugin.status !== 'disabled',
      askContext: state.askContext,
      points: state.points,
      scrollToTop,
    });
  }

  private isSameHtml(html: string, scrollToTop: boolean, state: GuideState): boolean {
    return html === this.lastHtml && !scrollToTop && !state.refreshing && !this.wasRefreshing;
  }

  private openDiagram(source: string): void {
    const panel = this.diagramPanel ?? this.createDiagramPanel();
    if (!this.diagramPanel) {
      this.diagramPanel = panel;
      panel.onDidDispose(() => {
        this.diagramPanel = undefined;
      });
    }
    const options = pageOptions(panel.webview, this.extensionUri);
    panel.webview.html = diagramPageHtml(options, source);
    panel.reveal(vscode.ViewColumn.Beside);
  }

  private createDiagramPanel(): vscode.WebviewPanel {
    return vscode.window.createWebviewPanel('braniac.diagram', 'Braniac diagram', vscode.ViewColumn.Beside, {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
    });
  }

  private async onMessage(message: Message): Promise<void> {
    const handler = this.messageHandlers[message.type] as AnyMessageHandler | undefined;
    if (!handler) {
      return;
    }
    await handler(message);
  }
}
