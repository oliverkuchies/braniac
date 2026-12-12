import * as vscode from 'vscode';
import { BridgeWatcher } from './bridgeWatcher';
import { ClaudePluginStatus } from './claudePlugin';
import { TourHistory } from './history';
import { COMMANDS, TOUR_ACTIVE_CONTEXT } from '../shared/model';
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

  context.subscriptions.push(
    telemetry,
    new WindowPresence(),
    profiles,
    plugin,
    spotlight,
    history,
    tour,
    guide,
    vscode.window.registerWebviewViewProvider(GuideView.viewId, guide, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    watcher,
    tour.followEdits(),
    ...tour.registerCommands(),
    vscode.commands.registerCommand(COMMANDS.history, () => pickPastTour(tour, history)),
    vscode.commands.registerCommand(COMMANDS.editProfile, () => guide.editProfile()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => history.refreshSoon()),
    vscode.languages.registerCodeLensProvider({ scheme: 'file' }, tour),
    vscode.languages.registerHoverProvider({ scheme: 'file' }, tour),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('editor') || e.affectsConfiguration('braniac')) {
        tour.render();
      }
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => {
      tour.render();
      spotlight.refresh();
    }),
    vscode.window.onDidChangeActiveTextEditor(() => tour.notifySelectionChanged()),
    vscode.window.onDidChangeTextEditorSelection(() => tour.notifySelectionChanged()),
  );

  void vscode.commands.executeCommand('setContext', TOUR_ACTIVE_CONTEXT, false);
  void offerOnboarding(context, profiles, () => guide.editProfile());
}
