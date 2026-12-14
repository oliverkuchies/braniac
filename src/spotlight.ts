import * as vscode from 'vscode';

const BORDER_COLOR = 'braniac.lineHighlightBorder';

export type Spot = { uri: string; line: number; endLine: number };

export class Spotlight implements vscode.Disposable {
  private readonly decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('braniac.lineHighlightBackground'),
    borderColor: new vscode.ThemeColor(BORDER_COLOR),
    borderStyle: 'solid',
    borderWidth: '0 0 0 3px',
    overviewRulerColor: new vscode.ThemeColor(BORDER_COLOR),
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
      const decorations = this.decorationsFor(editor, spot);
      editor.setDecorations(this.decoration, decorations);
    }
  }

  dispose(): void {
    this.decoration.dispose();
  }

  private decorationsFor(editor: vscode.TextEditor, spot: Spot | undefined): vscode.Range[] {
    if (!spot) {
      return [];
    }
    const document = editor.document;
    const uri = document.uri;
    if (uri.toString() !== spot.uri) {
      return [];
    }
    const last = document.lineCount - 1;
    const start = Math.min(spot.line, last);
    const clampedEnd = Math.max(start, spot.endLine);
    const end = Math.min(clampedEnd, last);
    return [new vscode.Range(start, 0, end, 0)];
  }
}
