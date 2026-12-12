import * as vscode from 'vscode';
import {
  HistoryScope,
  ProfileView,
  diagramPageHtml,
  formatWhen,
  guidePageHtml,
  historyView,
  plural,
  renderState,
} from '../shared/guideHtml';
import { escapeHtml } from '../shared/html';
import { ClaudePluginStatus } from './claudePlugin';
import { TourHistory } from './history';
import { ONBOARDING_DISMISSED_KEY } from './onboarding';
import { ProfileStore } from './profile';
import { Telemetry } from './telemetry';
import { pageOptions, renderMarkdown } from './webview';

import { COMMANDS, GUIDE_VIEW_ID, GuideState, TourController } from './tour';

const ALLOWED_COMMANDS = new Set<string>([COMMANDS.next, COMMANDS.prev, COMMANDS.end]);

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

const HISTORY_SCOPE_KEY = 'braniac.historyScope';
const HISTORY_PAGE_KEY = 'braniac.historyPage';

export async function openPastTour(
  tour: TourController,
  history: TourHistory,
  sessionId: string,
  tourId: string,
): Promise<void> {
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
  type Item = vscode.QuickPickItem & { sessionId?: string; tourId?: string };
  const items: Item[] = [];
  for (const session of sessions) {
    items.push({
      label: session.folder ? `${session.title} · ${session.folder}` : session.title,
      kind: vscode.QuickPickItemKind.Separator,
    });
    for (const past of session.tours) {
      items.push({
        label: past.title,
        description: formatWhen(past.createdAt),
        detail: [
          ...(past.sections.length > 0 ? [past.sections.join(' · ')] : []),
          plural(past.stepCount, 'step'),
          ...(past.questionCount ? [plural(past.questionCount, 'question')] : []),
        ].join(' · '),
        sessionId: session.sessionId,
        tourId: past.id,
      });
    }
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: 'Braniac: past tours in this project',
    placeHolder: 'Pick a tour to replay',
    matchOnDescription: true,
  });
  if (picked?.sessionId && picked.tourId) {
    await openPastTour(tour, history, picked.sessionId, picked.tourId);
  }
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

  constructor(
    private readonly tour: TourController,
    private readonly history: TourHistory,
    private readonly extensionUri: vscode.Uri,
    private readonly profiles: ProfileStore,
    private readonly plugin: ClaudePluginStatus,
    private readonly telemetry: Telemetry,
    private readonly memento: vscode.Memento,
  ) {
    this.subscriptions.push(
      plugin.onDidChange(() => this.updateBadge()),
      tour.onDidChange(({ isNewStep }) => void this.update(isNewStep)),
      history.onDidChange(() => void this.update(false)),
      profiles.onDidChange(() => void this.update(false)),
      plugin.onDidChange(() => void this.update(false)),
    );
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
    const tooltip =
      this.plugin.status === 'disabled'
        ? 'The Braniac plugin is turned off in Claude Code'
        : this.plugin.status === 'missing'
          ? 'The Braniac plugin is not installed in Claude Code'
          : undefined;
    this.view.badge = tooltip ? { value: 1, tooltip } : undefined;
  }

  private historyScope(): HistoryScope {
    return this.memento.get<HistoryScope>(HISTORY_SCOPE_KEY) === 'all' ? 'all' : 'project';
  }

  private historyPage(): number {
    const page = this.memento.get<number>(HISTORY_PAGE_KEY);
    return typeof page === 'number' && Number.isFinite(page) && page > 0 ? Math.floor(page) : 0;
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
    view.webview.html = guidePageHtml(pageOptions(view.webview, this.extensionUri));
    this.updateBadge();
    this.subscriptions.push(
      view.webview.onDidReceiveMessage((message: Message) => void this.onMessage(message)),
      view.onDidChangeVisibility(() => {
        if (view.visible) {
          this.history.refreshSoon();
          void this.plugin.refresh();
          void this.update(false);
        }
      }),
      view.onDidDispose(() => {
        this.view = undefined;
      }),
    );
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
    if (state.tour?.id !== this.lastTourId) {
      this.lastTourId = state.tour?.id;
      this.questionsPage = 0;
    }
    state.questionsPage = this.questionsPage;
    let html: string;
    try {
      html = await renderState(
        renderMarkdown,
        state,
        historyView(this.history.sessions, this.historyScope(), this.historyPage()),
        this.profileView(state),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      html = `<p class="mermaid-error">Braniac could not draw this diagram: ${escapeHtml(reason)}</p>`;
    }
    if (count !== this.renderCount || this.view !== view) {
      return;
    }
    const isSame = html === this.lastHtml && !scrollToTop && !state.refreshing && !this.wasRefreshing;
    this.wasRefreshing = state.refreshing === true;
    this.lastHtml = html;
    void view.webview.postMessage({
      type: 'render',
      html: isSame ? undefined : html,
      glossary: state.glossary,
      plugin: this.plugin.status,
      canAsk: state.canAsk && this.plugin.status !== 'disabled',
      askContext: state.askContext,
      points: state.points,
      scrollToTop,
    });
  }

  private openDiagram(source: string): void {
    const panel =
      this.diagramPanel ??
      vscode.window.createWebviewPanel('braniac.diagram', 'Braniac diagram', vscode.ViewColumn.Beside, {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')],
      });
    if (!this.diagramPanel) {
      this.diagramPanel = panel;
      panel.onDidDispose(() => {
        this.diagramPanel = undefined;
      });
    }
    panel.webview.html = diagramPageHtml(pageOptions(panel.webview, this.extensionUri), source);
    panel.reveal(vscode.ViewColumn.Beside);
  }

  private async onMessage(message: Message): Promise<void> {
    switch (message.type) {
      case 'ready':
        this.lastHtml = undefined;
        this.history.refreshSoon();
        await this.update(true);
        return;
      case 'historyScope':
        if (message.id === 'project' || message.id === 'all') {
          await this.memento.update(HISTORY_SCOPE_KEY, message.id);
          await this.memento.update(HISTORY_PAGE_KEY, 0);
          await this.update(false);
        }
        return;
      case 'historyPage': {
        const page = typeof message.id === 'number' ? message.id : Number(message.id);
        if (Number.isInteger(page) && page >= 0) {
          await this.memento.update(HISTORY_PAGE_KEY, page);
          await this.update(false);
        }
        return;
      }
      case 'questionsPage': {
        const page = typeof message.id === 'number' ? message.id : Number(message.id);
        if (Number.isInteger(page) && page >= 0) {
          this.questionsPage = page;
          await this.update(false);
        }
        return;
      }
      case 'refreshHistory':
        await this.history.refresh();
        await this.update(false);
        return;
      case 'replay':
        if (typeof message.sessionId === 'string' && typeof message.tourId === 'string') {
          await openPastTour(this.tour, this.history, message.sessionId, message.tourId);
        }
        return;
      case 'openDiagram':
        if (typeof message.source === 'string') {
          this.openDiagram(message.source);
        }
        return;
      case 'command':
        if (ALLOWED_COMMANDS.has(message.command)) {
          await vscode.commands.executeCommand(message.command);
        }
        return;
      case 'question':
        if (typeof message.text === 'string' && message.text.trim()) {
          await this.tour.ask(message.text);
        }
        return;
      case 'activityRating':
        if (typeof message.id === 'string') {
          await this.tour.recordActivity(message.id, typeof message.answer === 'string' ? message.answer : '', message.rating);
        }
        return;
      case 'activityCheck':
        if (typeof message.id === 'string' && typeof message.answer === 'string') {
          await this.tour.checkActivity(message.id, message.answer);
        }
        return;
      case 'recallFeedback':
        await this.tour.requestRecallFeedback(message.items);
        return;
      case 'stepCheck':
        if (typeof message.step === 'number') {
          await this.tour.checkStep(message.step, message.state);
        }
        return;
      case 'closeRecall':
        await this.tour.closeRecall();
        return;
      case 'skipQuiz':
        await this.tour.skipQuiz();
        return;
      case 'showQuizResult':
        await this.tour.showQuizResult();
        return;
      case 'revealStep':
        if (Number.isInteger(message.step)) {
          await this.tour.revealStep(message.step);
        }
        return;
      case 'goto':
        if (Number.isInteger(message.index)) {
          await this.tour.goTo(message.index);
        }
        return;
      case 'reveal':
        await this.tour.revealCurrent();
        return;
      case 'saveProfile': {
        const saved = await this.profiles
          .save({ level: message.level, goals: message.goals, focus: message.focus, quiz: message.quiz })
          .catch(() => undefined);
        if (!saved) {
          void vscode.window.showErrorMessage('Braniac could not save your topics of interest to ~/.braniac/profile.json.');
          return;
        }
        await vscode.workspace
          .getConfiguration('braniac.telemetry')
          .update('enabled', message.telemetry === true, vscode.ConfigurationTarget.Global);
        this.isEditingProfile = false;
        await this.update(true);
        void vscode.window.showInformationMessage(
          'Braniac saved your topics of interest. Claude sessions pick them up on the next tour or question.',
        );
        return;
      }
      case 'installPlugin':
        void vscode.window.showInformationMessage('Installing the Braniac plugin for Claude Code from here is coming soon.');
        return;
      case 'skipOnboarding':
        await this.memento.update(ONBOARDING_DISMISSED_KEY, true);
        await this.update(true);
        return;
      case 'editProfile':
        this.isEditingProfile = true;
        await this.update(true);
        return;
      case 'cancelProfile':
        this.isEditingProfile = false;
        await this.update(true);
        return;
      case 'revealExchange':
        if (typeof message.id === 'string') {
          await this.tour.revealExchange(message.id);
        }
        return;
    }
  }
}
