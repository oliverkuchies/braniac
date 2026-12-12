import * as path from 'path';
import * as vscode from 'vscode';
import {
  Answer,
  Complexity,
  Position,
  Question,
  SavedExchange,
  Tour,
  TourStep,
  historyFile,
  isInWorkspace,
  isSafeId,
  sessionFile,
  writeJson,
} from './bridge';
import {
  COMMANDS,
  CurrentStep,
  Exchange,
  GUIDE_VIEW_ID,
  GuideSection,
  GuideState,
  TOUR_ACTIVE_CONTEXT,
  bigO,
  sectionAt,
  sectionsOf,
} from '../shared/model';
import { LEARNING_FILE } from './braniacPaths';
import { LearningStore } from '../shared/learningStore';
import { isStepCheckState } from '../shared/recall';
import { QuizSession } from '../shared/quizSession';
import { quizSettingsOf } from '../shared/topics';
import type { ProfileStore } from './profile';
import { Spot, Spotlight } from './spotlight';
import { Telemetry } from './telemetry';
import { TourExchanges } from '../shared/tourExchanges';
import { freshTours, takeFreshTour } from '../shared/tourQueue';
import {
  Range,
  SECTION_ICONS,
  findStepLine,
  lineLabel,
  oneBasedLabel,
  rangeCode,
  stepTitle,
} from './tourUtils';
import { refreshTourSteps, sameFile } from '../shared/tourRefresh';

export { COMMANDS, GUIDE_VIEW_ID, bigO, sectionAt, sectionsOf };
export type { CurrentStep, Exchange, GuideSection, GuideState };

const SELECTION_DEBOUNCE_MS = 200;
const REFRESH_DEBOUNCE_MS = 450;
const REFRESH_MIN_MS = 650;
const KEY = process.platform === 'darwin' ? '⌥' : 'Alt+';

type EditorFocus = Range & { hint: string; markdown: string };

export class TourController
  implements vscode.Disposable, vscode.CodeLensProvider, vscode.HoverProvider
{
  private readonly hintType = vscode.window.createTextEditorDecorationType({
    after: {
      color: new vscode.ThemeColor('editorCodeLens.foreground'),
      fontStyle: 'italic',
      margin: '0 0 0 2.5em',
    },
  });
  private readonly lensEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.lensEmitter.event;
  private readonly changeEmitter = new vscode.EventEmitter<{ isNewStep: boolean }>();
  readonly onDidChange = this.changeEmitter.event;
  private readonly statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    99,
  );
  private tour: Tour | undefined;
  private index = 0;
  private readonly resolvedLines = new Map<number, number>();
  private focus: EditorFocus | undefined;
  private current: CurrentStep | undefined;
  private readonly exchanges = new TourExchanges(() => this.fire(false));
  private selectionTimer: ReturnType<typeof setTimeout> | undefined;
  private sessionId: string | undefined;
  private sections: GuideSection[] = [];
  private spot: Spot | undefined;
  private isReplay = false;
  private readonly queue: Tour[] = [];
  private readonly endedTours = new Set<string>();
  private readonly learning: LearningStore;
  private readonly quiz: QuizSession;
  private lastSessionId: string | undefined;
  private refreshing = false;
  private refreshRunning = false;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly pendingEdits = new Map<string, vscode.TextDocument>();

  constructor(
    private readonly spotlight: Spotlight,
    private readonly telemetry: Telemetry,
    private readonly onExchangesSaved: () => void = () => undefined,
    private readonly profiles?: ProfileStore,
  ) {
    this.statusBar.command = COMMANDS.guide;
    this.learning = new LearningStore(LEARNING_FILE, () => {
      if (!this.quiz?.isActive) {
        this.fire(false);
      }
    });
    this.quiz = new QuizSession({
      learning: this.learning,
      writeQuestion: (sessionId, question) => writeJson(sessionFile(sessionId, 'question.json'), question),
      onChange: (isNewStep) => this.fire(isNewStep),
      exchanges: () => this.exchanges.all,
      graderSession: () => this.tour?.sessionId ?? this.sessionId ?? this.lastSessionId,
    });
  }

  get isActive(): boolean {
    return this.tour !== undefined;
  }

  registerCommands(): vscode.Disposable[] {
    return [
      vscode.commands.registerCommand(COMMANDS.next, () => this.next()),
      vscode.commands.registerCommand(COMMANDS.prev, () => this.prev()),
      vscode.commands.registerCommand(COMMANDS.ask, () => this.ask()),
      vscode.commands.registerCommand(COMMANDS.end, () => this.end(false)),
      vscode.commands.registerCommand(COMMANDS.menu, () => this.menu()),
      vscode.commands.registerCommand(COMMANDS.guide, () => this.showGuide()),
      vscode.commands.registerCommand(COMMANDS.jump, () => this.jump()),
    ];
  }

  state(): GuideState {
    const tour = this.tour;
    const target = this.askTarget();
    this.pruneQueue();
    const quiz = quizSettingsOf(this.profiles?.profile);
    const recall = quiz.enabled ? this.quiz.state(this.profiles?.profile?.focus) : undefined;
    return {
      tour: tour && {
        sessionId: tour.sessionId,
        id: tour.id,
        isReplay: this.isReplay,
        createdAt: tour.createdAt,
        title: tour.title,
        overview: tour.overview,
        benefit: tour.benefit,
        question: tour.question,
        index: this.index,
        total: tour.steps.length,
        sections: this.sections,
        steps: tour.steps.map((step, stepIndex) => ({
          title: stepTitle(step),
          where: `${path.basename(step.file)} · ${oneBasedLabel(step.line, step.endLine)}`,
          check: this.learning.stepCheck(tour.sessionId, tour.id, stepIndex),
        })),
        current: this.current && {
          ...this.current,
          quickCheck: quiz.enabled ? this.quiz.quickCheck(this.index) : undefined,
        },
      },
      exchanges: this.exchanges.all,
      glossary: this.exchanges.glossary(tour?.glossary),
      askContext: target
        ? `Asking about ${path.basename(target.file)}, ${lineLabel(target.line, target.endLine)}`
        : 'Open a file or start a tour to ask about code',
      canAsk: this.tour !== undefined && target !== undefined && (this.tour?.sessionId ?? this.sessionId) !== undefined,
      queued: this.queue.map((queued) => ({
        id: queued.id,
        sessionId: queued.sessionId,
        title: queued.title,
      })),
      recall,
      points: this.learning.points(),
      refreshing: this.refreshing,
    };
  }

  notifySelectionChanged(): void {
    if (this.focus) {
      return;
    }
    if (this.selectionTimer) {
      clearTimeout(this.selectionTimer);
    }
    this.selectionTimer = setTimeout(() => this.fire(false), SELECTION_DEBOUNCE_MS);
  }

  followEdits(): vscode.Disposable {
    return vscode.workspace.onDidChangeTextDocument((event) => this.queueRefresh(event.document));
  }

  private queueRefresh(document: vscode.TextDocument): void {
    const tour = this.tour;
    if (!tour || this.isReplay || this.quiz.isActive || document.uri.scheme !== 'file') {
      return;
    }
    const file = document.uri.fsPath;
    if (!tour.steps.some((step) => sameFile(step.file, file))) {
      return;
    }
    this.pendingEdits.set(file, document);
    if (!this.refreshing) {
      this.refreshing = true;
      this.fire(false);
    }
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.flushEdits();
    }, REFRESH_DEBOUNCE_MS);
  }

  private async flushEdits(): Promise<void> {
    if (this.refreshRunning) {
      return;
    }
    this.refreshRunning = true;
    const startedAt = Date.now();
    try {
      while (this.pendingEdits.size > 0) {
        const batch = [...this.pendingEdits.entries()];
        this.pendingEdits.clear();
        for (const [file, document] of batch) {
          if (!document.isClosed) {
            await this.refreshFromFile(file, document.getText());
          }
        }
      }
    } finally {
      this.refreshRunning = false;
    }
    if (this.pendingEdits.size > 0) {
      this.scheduleFlush();
      return;
    }
    const wait = REFRESH_MIN_MS - (Date.now() - startedAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    if (this.pendingEdits.size > 0) {
      this.scheduleFlush();
      return;
    }
    if (this.refreshing) {
      this.refreshing = false;
      this.fire(false);
    }
  }

  private async refreshFromFile(file: string, text: string): Promise<void> {
    const tour = this.tour;
    if (!tour || this.isReplay) {
      return;
    }
    const { steps, changed } = refreshTourSteps(tour.steps, file, text);
    if (!changed) {
      return;
    }
    const updated = { ...tour, steps };
    this.tour = updated;
    this.resolvedLines.clear();
    await this.persistTour(updated);
    const current = updated.steps[this.index];
    if (current && sameFile(current.file, file)) {
      await this.goTo(this.index, true);
    } else {
      this.fire(false);
    }
  }

  private async persistTour(tour: Tour): Promise<void> {
    if (!isSafeId(tour.sessionId) || !isSafeId(tour.id)) {
      return;
    }
    await writeJson(sessionFile(tour.sessionId, 'tour.json'), tour).catch(() => undefined);
    await writeJson(historyFile(tour.sessionId, `${tour.id}.json`), tour).catch(() => undefined);
  }

  async start(tour: Tour): Promise<void> {
    if (tour.steps.length === 0 || !this.isForThisWindow(tour) || this.endedTours.has(tour.id)) {
      return;
    }
    if (this.tour) {
      if (tour.id === this.tour.id || this.queue.some((queued) => queued.id === tour.id)) {
        return;
      }
      const continues =
        tour.continues === true || (tour.continues === undefined && tour.sessionId === this.tour.sessionId);
      if (!continues) {
        this.queue.splice(
          0,
          this.queue.length,
          ...freshTours(this.queue).filter((queued) => !this.supersedes(queued, tour)),
          tour,
        );
        this.queue.sort((a, b) => a.createdAt - b.createdAt);
        this.exchanges.remember(tour.sessionId, tour.id);
        this.fire(false);
        return;
      }
    }
    await this.begin(tour, [], false);
  }

  private supersedes(queued: Tour, tour: Tour): boolean {
    return tour.continues !== false && queued.sessionId === tour.sessionId;
  }

  private pruneQueue(): void {
    this.queue.splice(0, this.queue.length, ...freshTours(this.queue));
  }

  async replay(tour: Tour, saved: SavedExchange[]): Promise<void> {
    if (tour.steps.length === 0) {
      return;
    }
    this.endedTours.delete(tour.id);
    const exchanges = saved.map((x) => ({
      id: x.id,
      question: x.question,
      answer: x.answer,
      file: x.file,
      line: x.line,
      endLine: x.endLine,
      glossary: x.glossary,
      isPending: false,
      isStale: x.answer === undefined,
    }));
    await this.begin(tour, exchanges, true);
  }

  private async begin(tour: Tour, exchanges: Exchange[], isReplay: boolean): Promise<void> {
    const previous = this.tour;
    if (previous && previous.sessionId !== tour.sessionId) {
      await writeJson(sessionFile(previous.sessionId, 'position.json'), {
        tourId: previous.id,
        ended: true,
        updatedAt: Date.now(),
      }).catch(() => undefined);
    }
    this.tour = tour;
    this.sections = sectionsOf(tour);
    this.sessionId = tour.sessionId;
    this.isReplay = isReplay;
    this.index = 0;
    this.quiz.reset(tour);
    this.exchanges.select(tour.sessionId, tour.id);
    this.exchanges.replace(exchanges);
    this.resolvedLines.clear();
    await vscode.commands.executeCommand('setContext', TOUR_ACTIVE_CONTEXT, true);
    await this.showGuide();
    await this.goTo(0);
  }

  async goTo(index: number, preserveEditorFocus = false): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }

    this.quiz.hide();
    this.index = Math.max(0, Math.min(index, tour.steps.length - 1));
    const step = tour.steps[this.index];
    const editor = await this.open(step.file, false);
    if (!editor || this.tour !== tour) {
      return;
    }

    const document = editor.document;
    const line = this.resolveLine(document, this.index, step);
    const span = step.endLine !== undefined ? Math.max(0, step.endLine - step.line) : 0;
    const endLine = Math.min(line + span, document.lineCount - 1);
    const counter = `Step ${this.index + 1}/${tour.steps.length}`;
    const where = `${path.basename(step.file)} · ${lineLabel(line, endLine)}`;
    const title = stepTitle(step);
    const section = sectionAt(this.sections, this.index);
    const label = section ? `${counter} · ${section.title} · ${title}` : `${counter} · ${title}`;

    const code = rangeCode(document, line, endLine);
    if (!step.source) {
      step.source = code;
    }
    this.current = {
      title,
      where,
      what: step.what,
      explain: step.explain,
      complexity: step.complexity,
      note: step.note,
      why: step.why,
      take: step.take,
      learn: step.learn,
      watch: step.watch,
      code,
      diff: step.diff,
      remember: step.remember,
      check: this.learning.stepCheck(tour.sessionId, tour.id, this.index),
      language: document.languageId,
    };
    this.focus = {
      file: document.uri.fsPath,
      line,
      endLine,
      hint: label,
      markdown: [
        `#### ${label}`,
        `_${where}_`,
        '',
        step.what,
        ...(bigO(step.complexity) ? ['', `**Complexity:** ${bigO(step.complexity)}`] : []),
        ...(step.note ? ['', `**Note:** ${step.note}`] : []),
        ...(step.why ? ['', `**Why:** ${step.why}`] : []),
      ].join('\n'),
    };
    if (preserveEditorFocus) {
      this.render();
    } else {
      this.present(editor, line);
    }
    this.fire(true);
    await this.writePosition({
      tourId: tour.id,
      step: this.index + 1,
      total: tour.steps.length,
      file: document.uri.fsPath,
      line: line + 1,
      endLine: endLine + 1,
      code: this.current.code,
      title: step.title,
      section: section?.title,
      updatedAt: Date.now(),
    });
  }

  async ask(text?: string): Promise<void> {
    const sessionId = this.tour?.sessionId;
    if (!sessionId) {
      void vscode.window.showWarningMessage(
        'No Claude Code session to ask yet. Start a tour with /braniac:tour in Claude Code first.',
      );
      return;
    }
    const target = this.askTarget();
    if (!target) {
      void vscode.window.showWarningMessage('Open a file or start a tour to ask about code.');
      return;
    }

    const question = (
      text ??
      (await vscode.window.showInputBox({
        title: `Ask Braniac about ${path.basename(target.file)}, ${lineLabel(target.line, target.endLine)}`,
        placeHolder: 'e.g. Why does this need to be async?',
        ignoreFocusOut: true,
      }))
    )?.trim();
    if (!question) {
      return;
    }

    const document = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === target.file);
    const step = this.tour?.steps[this.index];
    const asked: Question = {
      id: `question-${Date.now()}`,
      tourId: this.tour?.id,
      question,
      file: target.file,
      line: target.line + 1,
      endLine: target.endLine + 1,
      step: this.tour ? this.index + 1 : undefined,
      total: this.tour?.steps.length,
      code:
        document && target.line < document.lineCount
          ? rangeCode(document, target.line, target.endLine)
          : undefined,
      stepTitle: step?.title,
      section: this.tour ? sectionAt(this.sections, this.index)?.title : undefined,
      askedAt: Date.now(),
    };
    await writeJson(sessionFile(sessionId, 'question.json'), asked);

    const exchange: Exchange = {
      id: asked.id,
      question,
      file: target.file,
      line: asked.line,
      endLine: asked.endLine,
      step: this.tour ? this.index : undefined,
      isPending: true,
      isStale: false,
    };
    this.exchanges.add(exchange);
    void this.saveExchanges();
    if (text === undefined) {
      await this.showGuide();
    }
    this.fire(false);
  }

  async showAnswer(sessionId: string, answer: Answer): Promise<void> {
    if (await this.quiz.onAnswer(sessionId, answer)) {
      return;
    }
    const active = this.tour?.sessionId === sessionId;
    const attached = active
      ? this.exchanges.answer(answer, { file: this.focus?.file })
      : this.exchanges.answer(answer, { file: this.focus?.file }, sessionId);
    if (active) {
      this.sessionId = sessionId;
      void this.saveExchanges();
      if (attached.exchange.file && attached.exchange.line !== undefined) {
        await this.revealRange(
          attached.exchange.file,
          attached.exchange.line,
          attached.exchange.endLine,
          '💡 Claude answered',
          answer.text,
        );
      }
    } else {
      await this.saveExchangesFor(attached.sessionId, attached.tourId);
    }
    this.fire(false);
  }

  private async saveExchanges(): Promise<void> {
    const tour = this.tour;
    if (!tour || !isSafeId(tour.id) || !isSafeId(tour.sessionId) || this.exchanges.all.length === 0) {
      return;
    }
    try {
      await writeJson(historyFile(tour.sessionId, `${tour.id}.qa.json`), this.exchanges.saved());
      this.onExchangesSaved();
    } catch {
      return;
    }
  }

  private async saveExchangesFor(sessionId: string, tourId: string): Promise<void> {
    if (!isSafeId(sessionId) || !isSafeId(tourId)) {
      return;
    }
    const saved = this.exchanges.savedFor(sessionId, tourId);
    if (saved.length === 0) {
      return;
    }
    try {
      await writeJson(historyFile(sessionId, `${tourId}.qa.json`), saved);
      this.onExchangesSaved();
    } catch {
      return;
    }
  }

  async revealCurrent(): Promise<void> {
    const focus = this.focus;
    if (!focus) {
      return;
    }
    const editor = await this.open(focus.file, false);
    if (editor) {
      this.present(editor, focus.line);
    }
  }

  async revealStep(step: number): Promise<void> {
    const tour = this.tour;
    if (!tour || !Number.isInteger(step) || step < 0 || step >= tour.steps.length) {
      return;
    }
    const target = tour.steps[step];
    const editor = await this.open(target.file, true);
    if (!editor) {
      return;
    }
    const document = editor.document;
    const line = this.resolveLine(document, step, target);
    const last = document.lineCount - 1;
    const end = Math.min(line + (target.endLine !== undefined ? Math.max(0, target.endLine - target.line) : 0), last);
    editor.revealRange(
      new vscode.Range(line, 0, Math.max(line, end), 0),
      vscode.TextEditorRevealType.InCenterIfOutsideViewport,
    );
  }

  async revealExchange(id: string): Promise<void> {
    const exchange = this.exchanges.all.find((candidate) => candidate.id === id);
    if (exchange?.file && exchange.line !== undefined) {
      await this.revealRange(
        exchange.file,
        exchange.line,
        exchange.endLine,
        exchange.answer ? '💡 Claude answered' : '💬 Your question',
        exchange.answer ?? exchange.question ?? '',
      );
    }
  }

  render(): void {
    const focus = this.focus;
    let spotted = false;

    for (const editor of vscode.window.visibleTextEditors) {
      const document = editor.document;
      if (!focus || document.uri.fsPath !== focus.file || focus.line >= document.lineCount) {
        editor.setDecorations(this.hintType, []);
        continue;
      }

      const end = Math.min(Math.max(focus.line, focus.endLine), document.lineCount - 1);
      editor.setDecorations(this.hintType, [
        {
          range: document.lineAt(focus.line).range,
          renderOptions: { after: { contentText: focus.hint } },
        },
      ]);

      if (!spotted) {
        this.spot = { uri: document.uri.toString(), line: focus.line, endLine: end };
        this.spotlight.show(this.spot);
        spotted = true;
      }
    }

    if (!focus && this.spot) {
      this.spotlight.clear(this.spot);
      this.spot = undefined;
    }

    this.lensEmitter.fire();
    this.updateStatusBar();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const focus = this.focus;
    if (!this.tour || !focus || document.uri.fsPath !== focus.file || focus.line >= document.lineCount) {
      return [];
    }

    const range = new vscode.Range(focus.line, 0, focus.line, 0);
    const lens = (title: string, command: string) => new vscode.CodeLens(range, { title, command });
    const total = this.tour.steps.length;
    const isLast = this.index === total - 1;
    const section = sectionAt(this.sections, this.index);
    const following = sectionAt(this.sections, this.index + 1);
    const nextLabel = isLast
      ? '$(check) Finish'
      : following && following !== section
        ? `Next: ${following.title} $(arrow-right)`
        : 'Next $(arrow-right)';
    return [
      lens(
        section
          ? `$(${SECTION_ICONS[section.kind]}) ${section.title} · Step ${this.index + 1}/${total}`
          : `$(book) Step ${this.index + 1}/${total}`,
        COMMANDS.guide,
      ),
      lens('$(list-tree) Steps', COMMANDS.jump),
      ...(this.index > 0 ? [lens('$(arrow-left) Back', COMMANDS.prev)] : []),
      lens(nextLabel, COMMANDS.next),
      lens('$(comment-discussion) Ask', COMMANDS.ask),
      lens('$(close) End tour', COMMANDS.end),
    ];
  }

  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
  ): vscode.Hover | undefined {
    const focus = this.focus;
    if (
      !focus ||
      document.uri.fsPath !== focus.file ||
      position.line < focus.line ||
      position.line > focus.endLine
    ) {
      return undefined;
    }

    const markdown = new vscode.MarkdownString(
      `${focus.markdown}\n\n---\n\n[$(book) Open the guide](command:${COMMANDS.guide}) \`${KEY}.\``,
    );
    markdown.isTrusted = { enabledCommands: [COMMANDS.guide] };
    markdown.supportThemeIcons = true;
    return new vscode.Hover(markdown);
  }

  dispose(): void {
    this.quiz.dispose();
    this.exchanges.dispose();
    this.learning.dispose();
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    if (this.selectionTimer) {
      clearTimeout(this.selectionTimer);
    }
    this.hintType.dispose();
    this.lensEmitter.dispose();
    this.changeEmitter.dispose();
    this.statusBar.dispose();
  }

  private async next(): Promise<void> {
    if (!this.tour) {
      return;
    }
    if (this.index >= this.tour.steps.length - 1) {
      if (await this.quiz.startQuiz(quizSettingsOf(this.profiles?.profile))) {
        return;
      }
      await this.end(true);
      return;
    }
    await this.goTo(this.index + 1);
  }

  async closeRecall(): Promise<void> {
    this.quiz.close();
  }

  async skipQuiz(): Promise<void> {
    await this.quiz.skip();
  }

  async showQuizResult(): Promise<void> {
    this.quiz.showResult();
  }

  async checkStep(step: number, state: unknown): Promise<void> {
    if (!isStepCheckState(state)) {
      return;
    }
    const tour = this.tour;
    if (!tour || !Number.isInteger(step) || step < 0 || step >= tour.steps.length) {
      return;
    }
    await this.learning.setStepCheck(tour.sessionId, tour.id, step, state);
    if (this.current && this.index === step) {
      this.current.check = state;
    }
    this.fire(false);
  }

  async recordActivity(id: string, answer: string, rating: unknown): Promise<void> {
    await this.quiz.rate(id, answer, rating);
  }

  async checkActivity(id: string, answer: string): Promise<void> {
    await this.quiz.check(id, answer);
  }

  async requestRecallFeedback(items: unknown): Promise<void> {
    const focus = this.focus;
    const tour = this.tour;
    const step = tour?.steps[this.index];
    await this.quiz.requestCoach(
      items,
      focus
        ? {
            file: focus.file,
            line: focus.line + 1,
            endLine: focus.endLine + 1,
            step: tour ? this.index + 1 : undefined,
            total: tour?.steps.length,
            stepTitle: step?.title,
            section: tour ? sectionAt(this.sections, this.index)?.title : undefined,
          }
        : undefined,
    );
  }

  private async prev(): Promise<void> {
    if (this.tour) {
      await this.goTo(this.index - 1);
    }
  }

  private async end(isComplete: boolean): Promise<void> {
    const tour = this.tour;
    if (this.quiz.isActive && (await this.quiz.confirmLeave())) {
      return;
    }
    if (tour) {
      this.endedTours.add(tour.id);
    }
    const quiz = quizSettingsOf(this.profiles?.profile);
    await this.quiz.seedOnEnd(quiz, this.quiz.isActive || isComplete);
    this.exchanges.clearTimers();
    this.tour = undefined;
    this.quiz.reset();
    this.sections = [];
    this.isReplay = false;
    this.current = undefined;
    this.focus = undefined;
    this.pendingEdits.clear();
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    this.refreshing = false;
    this.render();
    this.fire(true);
    await vscode.commands.executeCommand('setContext', TOUR_ACTIVE_CONTEXT, false);

    if (tour) {
      await this.writePosition({ tourId: tour.id, ended: true, updatedAt: Date.now() });
      if (isComplete) {
        void vscode.window.showInformationMessage(
          `That's the whole tour of "${tour.title}". Ask Braniac anything else in the terminal.`,
        );
      }
    }
    this.lastSessionId = tour?.sessionId ?? this.lastSessionId;
    this.sessionId = undefined;

    const next = takeFreshTour(this.queue);
    if (next) {
      await this.begin(next, [], false);
    }
  }

  private async menu(): Promise<void> {
    const items: (vscode.QuickPickItem & { command: string })[] = [
      { label: '$(book) Open the guide', command: COMMANDS.guide },
      ...(this.tour ? [{ label: '$(arrow-right) Next step', command: COMMANDS.next }] : []),
      ...(this.tour ? [{ label: '$(arrow-left) Previous step', command: COMMANDS.prev }] : []),
      ...(this.tour ? [{ label: '$(list-tree) Go to a step', command: COMMANDS.jump }] : []),
      { label: '$(comment-discussion) Ask Braniac a question', command: COMMANDS.ask },
      { label: '$(history) Past tours in this project', command: COMMANDS.history },
      ...(this.tour ? [{ label: '$(close) End the tour', command: COMMANDS.end }] : []),
    ];
    const picked = await vscode.window.showQuickPick(items, { title: 'Braniac' });
    if (picked) {
      await vscode.commands.executeCommand(picked.command);
    }
  }

  private async jump(): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    type Item = vscode.QuickPickItem & { index?: number };
    const items: Item[] = [];
    tour.steps.forEach((step, index) => {
      const section = sectionAt(this.sections, index);
      if (section && section.start === index) {
        items.push({ label: section.title, kind: vscode.QuickPickItemKind.Separator });
      }
      items.push({
        label: `${index === this.index ? '$(arrow-small-right)' : '$(blank)'} ${index + 1}. ${stepTitle(step)}`,
        description: `${path.basename(step.file)} · ${oneBasedLabel(step.line, step.endLine)}`,
        index,
      });
    });
    const picked = await vscode.window.showQuickPick(items, {
      title: `Braniac: ${tour.title}`,
      placeHolder: 'Go to a step',
      matchOnDescription: true,
    });
    if (picked?.index !== undefined && this.tour === tour) {
      await this.goTo(picked.index);
    }
  }

  async showGuide(): Promise<void> {
    try {
      await vscode.commands.executeCommand(`${GUIDE_VIEW_ID}.focus`);
    } catch {
      return;
    }
  }

  private askTarget(): Range | undefined {
    if (this.focus) {
      return this.focus;
    }
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.scheme !== 'file') {
      return undefined;
    }
    return {
      file: editor.document.uri.fsPath,
      line: editor.selection.start.line,
      endLine: editor.selection.end.line,
    };
  }

  private async revealRange(
    file: string,
    line: number,
    endLine: number | undefined,
    hint: string,
    text: string,
  ): Promise<void> {
    const editor = await this.open(file, true);
    if (!editor) {
      return;
    }
    const last = editor.document.lineCount - 1;
    const start = Math.min(Math.max(0, line - 1), last);
    const end = Math.min(Math.max(start, (endLine ?? line) - 1), last);
    this.focus = {
      file: editor.document.uri.fsPath,
      line: start,
      endLine: end,
      hint,
      markdown: [`#### ${hint}`, `_${path.basename(file)} · ${lineLabel(start, end)}_`, '', text].join('\n'),
    };
    editor.revealRange(
      new vscode.Range(Math.max(0, start - 2), 0, start, 0),
      vscode.TextEditorRevealType.AtTop,
    );
    this.render();
  }

  private isForThisWindow(tour: Tour): boolean {
    return tour.steps.some((step) => isInWorkspace(step.file));
  }

  private async open(file: string, preserveFocus: boolean): Promise<vscode.TextEditor | undefined> {
    try {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
      return await vscode.window.showTextDocument(document, { preview: false, preserveFocus });
    } catch {
      void vscode.window.showWarningMessage(`Can't open ${file}`);
      return undefined;
    }
  }

  private resolveLine(document: vscode.TextDocument, index: number, step: TourStep): number {
    const cached = this.resolvedLines.get(index);
    if (cached !== undefined && cached < document.lineCount) {
      return cached;
    }
    const found = findStepLine(document, step);
    this.resolvedLines.set(index, found);
    return found;
  }

  private present(editor: vscode.TextEditor, line: number): void {
    editor.selection = new vscode.Selection(line, 0, line, 0);
    editor.revealRange(
      new vscode.Range(Math.max(0, line - 2), 0, line, 0),
      vscode.TextEditorRevealType.AtTop,
    );
    this.render();
  }

  private fire(isNewStep: boolean): void {
    this.changeEmitter.fire({ isNewStep });
  }

  private async writePosition(position: Position): Promise<void> {
    if (!this.sessionId) {
      return;
    }
    try {
      await writeJson(sessionFile(this.sessionId, 'position.json'), position);
    } catch {
      return;
    }
  }

  private updateStatusBar(): void {
    if (!this.tour) {
      this.statusBar.hide();
      return;
    }
    const section = sectionAt(this.sections, this.index);
    this.statusBar.text = `$(book) Tour ${this.index + 1}/${this.tour.steps.length}${section ? ` · ${section.title}` : ''}`;
    this.statusBar.tooltip = `${this.tour.title}. Click to open Tours.`;
    this.statusBar.show();
  }
}
