import { TelemetryReporter } from '@vscode/extension-telemetry';
import * as vscode from 'vscode';

const CONNECTION_STRING = process.env.BRANIAC_TELEMETRY_CONNECTION_STRING ?? '';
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
    if (!this.reporter && this.shouldReport()) {
      this.startReporter();
    }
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
    if (!this.shouldReport()) {
      this.stopReporter();
      return;
    }
    this.startReporter();
  }

  private shouldReport(): boolean {
    const canReport = CONNECTION_STRING.length > 0 && vscode.env.isTelemetryEnabled;
    return canReport && this.enabledByUser();
  }

  private stopReporter(): void {
    void this.reporter?.dispose();
    this.reporter = undefined;
  }

  private startReporter(): void {
    this.reporter ??= new TelemetryReporter(CONNECTION_STRING);
  }

  private enabledByUser(): boolean {
    return vscode.workspace.getConfiguration(SETTING).get<boolean>('enabled', false);
  }
}
