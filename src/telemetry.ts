import * as vscode from 'vscode';
import { TelemetryReporter } from '@vscode/extension-telemetry';

const CONNECTION_STRING = '';
const SETTING = 'braniac.telemetry';

export class Telemetry implements vscode.Disposable {
  private reporter: TelemetryReporter | undefined;
  private readonly subscriptions: vscode.Disposable[];

  constructor() {
    this.subscriptions = [
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration(SETTING)) {
          this.reconcile();
        }
      }),
      vscode.env.onDidChangeTelemetryEnabled(() => this.reconcile()),
    ];
    this.reconcile();
  }

  send(event: string, properties?: Record<string, string>, measurements?: Record<string, number>): void {
    this.reporter?.sendTelemetryEvent(event, properties, measurements);
  }

  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    void this.reporter?.dispose();
    this.reporter = undefined;
  }

  private reconcile(): void {
    const enabled = CONNECTION_STRING.length > 0 && vscode.env.isTelemetryEnabled && this.enabledByUser();
    if (!enabled) {
      void this.reporter?.dispose();
      this.reporter = undefined;
      return;
    }
    this.reporter ??= new TelemetryReporter(CONNECTION_STRING);
  }

  private enabledByUser(): boolean {
    return vscode.workspace.getConfiguration(SETTING).get<boolean>('enabled', false);
  }
}
