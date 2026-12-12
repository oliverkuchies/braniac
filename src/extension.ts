import * as vscode from 'vscode';

import { COMMANDS, TOUR_ACTIVE_CONTEXT } from '../shared/model';
import { BridgeWatcher } from './bridgeWatcher';
import { ClaudePluginStatus } from './claudePlugin';
import { TourHistory } from './history';
import { offerOnboarding } from './onboarding';
import { WindowPresence } from './presence';
import { ProfileStore } from './profile';
import { GuideView, pickPastTour } from './sidebar';
import { Spotlight } from './spotlight';
import { Telemetry } from './telemetry';
import { TourController } from './tour';

export function activate(context: vscode.ExtensionContext): void {
  const telemetry = new Telemetry();
  const spotlight = new Spotlight();
  const history = new TourHistory();
  const profiles = new ProfileStore();
  const tour = new TourController(spotlight, telemetry, () => history.refreshSoon(), profiles);
  const plugin = new ClaudePluginStatus();
  const guide = new GuideView(tour, history, context.extensionUri, profiles, plugin, telemetry, context.globalState);
  const watcher = new BridgeWatcher(
    (started) => void tour.start(started),
    (sessionId, answer) => void tour.showAnswer(sessionId, answer),
    () => history.refreshSoon(),
  );
  const presence = new WindowPresence();
  const viewProvider = vscode.window.registerWebviewViewProvider(GuideView.viewId, guide, {
    webviewOptions: { retainContextWhenHidden: true },
  });
  const editSubscriptions = tour.followEdits();
  const commands = tour.registerCommands();
  const historyCommand = vscode.commands.registerCommand(COMMANDS.history, () => pickPastTour(tour, history));
  const editProfileCommand = vscode.commands.registerCommand(COMMANDS.editProfile, () => guide.editProfile());
  const workspaceSubscription = vscode.workspace.onDidChangeWorkspaceFolders(() => history.refreshSoon());
  const codeLensProvider = vscode.languages.registerCodeLensProvider({ scheme: 'file' }, tour);
  const hoverProvider = vscode.languages.registerHoverProvider({ scheme: 'file' }, tour);
  const configSubscription = vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('editor') || e.affectsConfiguration('braniac')) {
      tour.render();
    }
  });
  const visibleEditorsSubscription = vscode.window.onDidChangeVisibleTextEditors(() => {
    tour.render();
    spotlight.refresh();
  });
  const activeEditorSubscription = vscode.window.onDidChangeActiveTextEditor(() => tour.notifySelectionChanged());
  const selectionSubscription = vscode.window.onDidChangeTextEditorSelection(() => tour.notifySelectionChanged());

  context.subscriptions.push(
    telemetry,
    presence,
    profiles,
    plugin,
    spotlight,
    history,
    tour,
    guide,
    viewProvider,
    watcher,
    editSubscriptions,
    ...commands,
    historyCommand,
    editProfileCommand,
    workspaceSubscription,
    codeLensProvider,
    hoverProvider,
    configSubscription,
    visibleEditorsSubscription,
    activeEditorSubscription,
    selectionSubscription,
  );

  void vscode.commands.executeCommand('setContext', TOUR_ACTIVE_CONTEXT, false);
  void offerOnboarding(context, profiles, () => guide.editProfile());
}
