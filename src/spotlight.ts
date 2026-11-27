import * as vscode from 'vscode';

export type Spot = { uri: string; line: number; endLine: number };

export class Spotlight implements vscode.Disposable {
  private readonly decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('braniac.lineHighlightBackground'),
    borderColor: new vscode.ThemeColor('braniac.lineHighlightBorder'),
    borderStyle: 'solid',
    borderWidth: '0 0 0 3px',
    overviewRulerColor: new vscode.ThemeColor('braniac.lineHighlightBorder'),
    overviewRulerLane: vscode.OverviewRulerLane.Full,
  });
  private spot: Spot | undefined;

  show(spot: Spot): void {
    this.spot = spot;
    this.refresh();
  }

  clear(spot: Spot | undefined): void {
    if (spot !== undefined && spot === this.spot) {
      this.spot = undefined;
      this.refresh();
    }
  }

  refresh(): void {
    const spot = this.spot;
    for (const editor of vscode.window.visibleTextEditors) {
      if (!spot || editor.document.uri.toString() !== spot.uri) {
        editor.setDecorations(this.decoration, []);
        continue;
      }
      const last = editor.document.lineCount - 1;
      const start = Math.min(spot.line, last);
      const end = Math.min(Math.max(start, spot.endLine), last);
      editor.setDecorations(this.decoration, [new vscode.Range(start, 0, end, 0)]);
    }
  }

  dispose(): void {
    this.decoration.dispose();
  }
}
