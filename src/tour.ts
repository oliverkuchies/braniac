import * as path from 'path';
import * as vscode from 'vscode';

import { LearningStore } from '../shared/learningStore';
import {
  bigO,
  COMMANDS,
  CurrentStep,
  Exchange,
  GUIDE_VIEW_ID,
  GuideSection,
  GuideState,
  sectionAt,
  sectionsOf,
  TOUR_ACTIVE_CONTEXT,
} from '../shared/model';
import type { StepCheckState } from '../shared/protocol';
import { QuizSession } from '../shared/quizSession';
import { isStepCheckState } from '../shared/recall';
import type { QuizSettings } from '../shared/topics';
import { quizSettingsOf } from '../shared/topics';
import type { Attached } from '../shared/tourExchanges';
import { TourExchanges } from '../shared/tourExchanges';
import { freshTours, takeFreshTour } from '../shared/tourQueue';
import { refreshTourSteps, sameFile } from '../shared/tourRefresh';
import { LEARNING_FILE } from './braniacPaths';
import {
  Answer,
  historyFile,
  isInWorkspace,
  isSafeId,
  Position,
  Question,
  SavedExchange,
  sessionFile,
  Tour,
  TourStep,
  writeJson,
} from './bridge';
import type { ProfileStore } from './profile';
import { Spot, Spotlight } from './spotlight';
import { Telemetry } from './telemetry';
import { findStepLine, lineLabel, oneBasedLabel, Range, rangeCode, SECTION_ICONS, stepTitle } from './tourUtils';

export { bigO, COMMANDS, GUIDE_VIEW_ID, sectionAt, sectionsOf };
export type { CurrentStep, Exchange, GuideSection, GuideState };

const SELECTION_DEBOUNCE_MS = 200;
const REFRESH_DEBOUNCE_MS = 450;
const REFRESH_MIN_MS = 650;
const DARWIN_KEY = '⌥';
const OTHER_KEY = 'Alt+';
const QUESTION_FILE = 'question.json';
const POSITION_FILE = 'position.json';
const TOUR_FILE = 'tour.json';
const SET_CONTEXT = 'setContext';
const FILE_SCHEME = 'file';
const ANSWER_HINT = '💡 Claude answered';
const QUESTION_HINT = '💬 Your question';
const NO_SESSION_MESSAGE = 'No Claude Code session to ask yet. Start a tour with /braniac:tour in Claude Code first.';
const NO_TARGET_MESSAGE = 'Open a file or start a tour to ask about code.';
const QUESTION_PLACEHOLDER = 'e.g. Why does this need to be async?';
const LINE_BREAK = '\n';
const TOOLTIP_SUFFIX = '. Click to open Tours.';
const TOUR_STARTED_EVENT = 'braniac.tour.started';
const TOUR_ENDED_EVENT = 'braniac.tour.ended';
const QUESTION_ASKED_EVENT = 'braniac.question.asked';

type EditorFocus = Range & { hint: string; markdown: string };
type ActionItem = vscode.QuickPickItem & { command: string };
type JumpItem = vscode.QuickPickItem & { index?: number };
type LensItem = { label: string; command: string };
type RevealRequest = {
  file: string;
  line: number;
  endLine: number | undefined;
  hint: string;
  text: string;
};
type StepLocation = {
  file: string;
  line: number;
  endLine: number;
  label: string;
  where: string;
  title: string;
  section: GuideSection | undefined;
  code: string;
  language: string;
};
type NextLabelState = {
  index: number;
  total: number;
  section: GuideSection | undefined;
  following: GuideSection | undefined;
};

function platformKey(): string {
  if (process.platform === 'darwin') {
    return DARWIN_KEY;
  }
  return OTHER_KEY;
}

const KEY = platformKey();

function askContextText(target: Range | undefined): string {
  if (!target) {
    return NO_TARGET_MESSAGE;
  }
  const file = path.basename(target.file);
  return `Asking about ${file}, ${lineLabel(target.line, target.endLine)}`;
}

function askTitle(target: Range): string {
  const file = path.basename(target.file);
  const location = lineLabel(target.line, target.endLine);
  return `Ask Braniac about ${file}, ${location}`;
}

function findDocument(file: string): vscode.TextDocument | undefined {
  const documents = vscode.workspace.textDocuments;
  return documents.find((candidate) => candidate.uri.fsPath === file);
}

function queueItem(queued: Tour) {
  return {
    id: queued.id,
    sessionId: queued.sessionId,
    title: queued.title,
  };
}

function stepLabel(counter: string, section: GuideSection | undefined, title: string): string {
  if (!section) {
    return `${counter} · ${title}`;
  }
  return `${counter} · ${section.title} · ${title}`;
}

function endLineOf(step: TourStep, line: number, lineCount: number): number {
  let span = 0;
  if (step.endLine !== undefined) {
    span = Math.max(0, step.endLine - step.line);
  }
  return Math.min(line + span, lineCount - 1);
}

function appendComplexity(lines: string[], step: TourStep): void {
  const complexity = bigO(step.complexity);
  if (!complexity) {
    return;
  }
  lines.push('', `**Complexity:** ${complexity}`);
}

function appendNote(lines: string[], step: TourStep): void {
  if (!step.note) {
    return;
  }
  lines.push('', `**Note:** ${step.note}`);
}

function appendWhy(lines: string[], step: TourStep): void {
  if (!step.why) {
    return;
  }
  lines.push('', `**Why:** ${step.why}`);
}

function focusMarkdown(step: TourStep, location: StepLocation): string {
  const lines = [`#### ${location.label}`, `_${location.where}_`, '', step.what];
  appendComplexity(lines, step);
  appendNote(lines, step);
  appendWhy(lines, step);
  return lines.join(LINE_BREAK);
}

function askedStepNumber(tour: Tour | undefined, index: number): number | undefined {
  if (!tour) {
    return undefined;
  }
  return index + 1;
}

function askedSectionTitle(tour: Tour | undefined, sections: GuideSection[], index: number): string | undefined {
  if (!tour) {
    return undefined;
  }
  const section = sectionAt(sections, index);
  return section?.title;
}

function questionCode(document: vscode.TextDocument | undefined, target: Range): string | undefined {
  if (!document) {
    return undefined;
  }
  if (target.line >= document.lineCount) {
    return undefined;
  }
  return rangeCode(document, target.line, target.endLine);
}

function makeLens(range: vscode.Range, label: string, command: string): vscode.CodeLens {
  return new vscode.CodeLens(range, { title: label, command });
}

function sectionLabel(section: GuideSection | undefined, index: number, total: number): string {
  const position = `${index + 1}/${total}`;
  if (!section) {
    return `$(book) Step ${position}`;
  }
  const icon = SECTION_ICONS[section.kind];
  return `$(${icon}) ${section.title} · Step ${position}`;
}

function nextStepLabel(state: NextLabelState): string {
  if (state.index === state.total - 1) {
    return '$(check) Finish';
  }
  if (state.following && state.following !== state.section) {
    return `Next: ${state.following.title} $(arrow-right)`;
  }
  return 'Next $(arrow-right)';
}

function clampStepIndex(index: number, total: number): number {
  const upper = Math.min(index, total - 1);
  return Math.max(0, upper);
}

function clampedLine(line: number, last: number): number {
  const atLeastZero = Math.max(0, line);
  return Math.min(atLeastZero, last);
}

function isValidStep(step: number, total: number): boolean {
  if (!Number.isInteger(step)) {
    return false;
  }
  if (step < 0) {
    return false;
  }
  return step < total;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sectionSuffix(section: GuideSection | undefined): string {
  if (!section) {
    return '';
  }
  return ` · ${section.title}`;
}

function exchangeHint(exchange: Exchange): string {
  if (exchange.answer) {
    return ANSWER_HINT;
  }
  return QUESTION_HINT;
}

function exchangeText(exchange: Exchange): string {
  const answer = exchange.answer;
  if (answer !== undefined) {
    return answer;
  }
  const question = exchange.question;
  if (question !== undefined) {
    return question;
  }
  return '';
}

export class TourController implements vscode.Disposable, vscode.CodeLensProvider, vscode.HoverProvider {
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
  private readonly statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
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
      writeQuestion: (sessionId, question) => {
        const file = sessionFile(sessionId, QUESTION_FILE);
        return writeJson(file, question);
      },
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
    const recall = this.recallState(quiz);
    return {
      tour: this.tourState(tour, quiz),
      exchanges: this.exchanges.all,
      glossary: this.exchanges.glossary(tour?.glossary),
      askContext: askContextText(target),
      canAsk: this.canAsk(target),
      queued: this.queue.map((queued) => queueItem(queued)),
      recall,
      points: this.learning.points(),
      refreshing: this.refreshing,
    };
  }

  private recallState(quiz: QuizSettings) {
    if (!quiz.enabled) {
      return undefined;
    }
    const profile = this.profiles?.profile;
    return this.quiz.state(profile?.focus);
  }

  private tourState(tour: Tour | undefined, quiz: QuizSettings): GuideState['tour'] {
    if (!tour) {
      return undefined;
    }
    const steps = tour.steps;
    return {
      sessionId: tour.sessionId,
      id: tour.id,
      isReplay: this.isReplay,
      createdAt: tour.createdAt,
      title: tour.title,
      overview: tour.overview,
      benefit: tour.benefit,
      question: tour.question,
      index: this.index,
      total: steps.length,
      sections: this.sections,
      steps: this.stepSummaries(tour),
      current: this.currentState(quiz),
    };
  }

  private stepSummaries(tour: Tour) {
    return tour.steps.map((step, stepIndex) => ({
      title: stepTitle(step),
      where: `${path.basename(step.file)} · ${oneBasedLabel(step.line, step.endLine)}`,
      check: this.learning.stepCheck(tour.sessionId, tour.id, stepIndex),
    }));
  }

  private currentState(quiz: QuizSettings) {
    const current = this.current;
    if (!current) {
      return undefined;
    }
    if (!quiz.enabled) {
      return { ...current, quickCheck: undefined };
    }
    const quickCheck = this.quiz.quickCheck(this.index);
    return { ...current, quickCheck };
  }

  private canAsk(target: Range | undefined): boolean {
    const tour = this.tour;
    if (!tour || !target) {
      return false;
    }
    const sessionId = tour.sessionId ?? this.sessionId;
    return sessionId !== undefined;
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
    if (!this.shouldRefresh(document)) {
      return;
    }
    const file = document.uri.fsPath;
    this.pendingEdits.set(file, document);
    this.markRefreshing();
    this.scheduleFlush();
  }

  private shouldRefresh(document: vscode.TextDocument): boolean {
    if (this.isRefreshBlocked()) {
      return false;
    }
    if (document.uri.scheme !== FILE_SCHEME) {
      return false;
    }
    const tour = this.tour;
    if (!tour) {
      return false;
    }
    const file = document.uri.fsPath;
    return tour.steps.some((step) => sameFile(step.file, file));
  }

  private isRefreshBlocked(): boolean {
    if (this.isReplay) {
      return true;
    }
    if (this.quiz.isActive) {
      return true;
    }
    return !this.tour;
  }

  private markRefreshing(): void {
    if (this.refreshing) {
      return;
    }
    this.refreshing = true;
    this.fire(false);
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
      await this.flushPendingBatches();
    } finally {
      this.refreshRunning = false;
    }
    if (this.hasPendingEdits()) {
      this.scheduleFlush();
      return;
    }
    const wait = REFRESH_MIN_MS - (Date.now() - startedAt);
    if (wait > 0) {
      await waitMs(wait);
    }
    this.finishFlush();
  }

  private hasPendingEdits(): boolean {
    return this.pendingEdits.size > 0;
  }

  private async flushPendingBatches(): Promise<void> {
    while (this.hasPendingEdits()) {
      const entries = this.pendingEdits.entries();
      const batch = Array.from(entries);
      this.pendingEdits.clear();
      await this.refreshBatch(batch);
    }
  }

  private async refreshBatch(batch: [string, vscode.TextDocument][]): Promise<void> {
    for (const [file, document] of batch) {
      await this.refreshDocument(file, document);
    }
  }

  private async refreshDocument(file: string, document: vscode.TextDocument): Promise<void> {
    if (document.isClosed) {
      return;
    }
    const text = document.getText();
    await this.refreshFromFile(file, text);
  }

  private finishFlush(): void {
    if (this.hasPendingEdits()) {
      this.scheduleFlush();
      return;
    }
    if (!this.refreshing) {
      return;
    }
    this.refreshing = false;
    this.fire(false);
  }

  private async refreshFromFile(file: string, text: string): Promise<void> {
    const tour = this.tour;
    if (!tour || this.isReplay) {
      return;
    }
    const refreshed = refreshTourSteps(tour.steps, file, text);
    if (!refreshed.changed) {
      return;
    }
    const updated = { ...tour, steps: refreshed.steps };
    this.tour = updated;
    this.resolvedLines.clear();
    await this.persistTour(updated);
    await this.afterRefresh(updated, file);
  }

  private async afterRefresh(tour: Tour, file: string): Promise<void> {
    const current = tour.steps[this.index];
    if (current && sameFile(current.file, file)) {
      await this.goTo(this.index, true);
      return;
    }
    this.fire(false);
  }

  private async persistTour(tour: Tour): Promise<void> {
    if (!isSafeId(tour.sessionId) || !isSafeId(tour.id)) {
      return;
    }
    const tourPath = sessionFile(tour.sessionId, TOUR_FILE);
    const tourWrite = writeJson(tourPath, tour);
    await tourWrite.catch(() => undefined);
    const historyPath = historyFile(tour.sessionId, `${tour.id}.json`);
    const historyWrite = writeJson(historyPath, tour);
    await historyWrite.catch(() => undefined);
  }

  async start(tour: Tour): Promise<void> {
    if (!this.isStartable(tour)) {
      return;
    }
    const active = this.tour;
    if (active) {
      if (this.isKnownTour(tour)) {
        return;
      }
      if (!this.continuesTour(active, tour)) {
        this.queueTour(tour);
        return;
      }
    }
    await this.begin(tour, [], false);
  }

  private isStartable(tour: Tour): boolean {
    if (tour.steps.length === 0) {
      return false;
    }
    if (!this.isForThisWindow(tour)) {
      return false;
    }
    return !this.endedTours.has(tour.id);
  }

  private isKnownTour(tour: Tour): boolean {
    const active = this.tour;
    if (active && tour.id === active.id) {
      return true;
    }
    return this.queue.some((queued) => queued.id === tour.id);
  }

  private continuesTour(active: Tour, tour: Tour): boolean {
    if (tour.continues === true) {
      return true;
    }
    if (tour.continues !== undefined) {
      return false;
    }
    return tour.sessionId === active.sessionId;
  }

  private queueTour(tour: Tour): void {
    const fresh = freshTours(this.queue);
    const kept = fresh.filter((queued) => !this.supersedes(queued, tour));
    this.queue.splice(0, this.queue.length, ...kept, tour);
    this.queue.sort((a, b) => a.createdAt - b.createdAt);
    this.exchanges.remember(tour.sessionId, tour.id);
    this.fire(false);
  }

  private supersedes(queued: Tour, tour: Tour): boolean {
    return tour.continues !== false && queued.sessionId === tour.sessionId;
  }

  private pruneQueue(): void {
    const fresh = freshTours(this.queue);
    this.queue.splice(0, this.queue.length, ...fresh);
  }

  async replay(tour: Tour, saved: SavedExchange[]): Promise<void> {
    if (tour.steps.length === 0) {
      return;
    }
    this.endedTours.delete(tour.id);
    const exchanges = saved.map((item) => this.replayedExchange(item));
    await this.begin(tour, exchanges, true);
  }

  private replayedExchange(saved: SavedExchange): Exchange {
    return {
      id: saved.id,
      question: saved.question,
      answer: saved.answer,
      file: saved.file,
      line: saved.line,
      endLine: saved.endLine,
      glossary: saved.glossary,
      isPending: false,
      isStale: saved.answer === undefined,
    };
  }

  private async begin(tour: Tour, exchanges: Exchange[], isReplay: boolean): Promise<void> {
    const previous = this.tour;
    if (previous && previous.sessionId !== tour.sessionId) {
      await this.closePreviousTour(previous);
    }
    this.applyTour(tour, exchanges, isReplay);
    this.telemetry.send(
      TOUR_STARTED_EVENT,
      { replay: String(isReplay) },
      { steps: tour.steps.length, sections: this.sections.length },
    );
    await this.activateTour();
  }

  private async closePreviousTour(previous: Tour): Promise<void> {
    this.telemetry.send(
      TOUR_ENDED_EVENT,
      { completed: 'false', replay: String(this.isReplay) },
      { step: this.index + 1, total: previous.steps.length },
    );
    const positionPath = sessionFile(previous.sessionId, POSITION_FILE);
    const position = {
      tourId: previous.id,
      ended: true,
      updatedAt: Date.now(),
    };
    const write = writeJson(positionPath, position);
    await write.catch(() => undefined);
  }

  private applyTour(tour: Tour, exchanges: Exchange[], isReplay: boolean): void {
    this.tour = tour;
    this.sections = sectionsOf(tour);
    this.sessionId = tour.sessionId;
    this.isReplay = isReplay;
    this.index = 0;
    this.quiz.reset(tour);
    this.exchanges.select(tour.sessionId, tour.id);
    this.exchanges.replace(exchanges);
    this.resolvedLines.clear();
  }

  private async activateTour(): Promise<void> {
    await vscode.commands.executeCommand(SET_CONTEXT, TOUR_ACTIVE_CONTEXT, true);
    await this.showGuide();
    await this.goTo(0);
  }

  async goTo(index: number, preserveEditorFocus = false): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    this.quiz.hide();
    this.index = clampStepIndex(index, tour.steps.length);
    const step = tour.steps[this.index];
    const editor = await this.open(step.file, false);
    if (!editor || this.tour !== tour) {
      return;
    }
    const location = this.locateStep(editor.document, step, tour);
    this.current = this.currentStep(tour, step, location);
    this.focus = this.focusFor(step, location);
    this.applyFocus(editor, location.line, preserveEditorFocus);
    this.fire(true);
    const position = this.positionFor(tour, step, location);
    await this.writePosition(position);
  }

  private locateStep(document: vscode.TextDocument, step: TourStep, tour: Tour): StepLocation {
    const line = this.resolveLine(document, this.index, step);
    const endLine = endLineOf(step, line, document.lineCount);
    const counter = `Step ${this.index + 1}/${tour.steps.length}`;
    const where = `${path.basename(step.file)} · ${lineLabel(line, endLine)}`;
    const title = stepTitle(step);
    const section = sectionAt(this.sections, this.index);
    const label = stepLabel(counter, section, title);
    const code = rangeCode(document, line, endLine);
    return {
      file: document.uri.fsPath,
      line,
      endLine,
      label,
      where,
      title,
      section,
      code,
      language: document.languageId,
    };
  }

  private currentStep(tour: Tour, step: TourStep, location: StepLocation): CurrentStep {
    if (!step.source) {
      step.source = location.code;
    }
    return {
      title: location.title,
      where: location.where,
      what: step.what,
      explain: step.explain,
      complexity: step.complexity,
      note: step.note,
      why: step.why,
      take: step.take,
      learn: step.learn,
      watch: step.watch,
      code: location.code,
      diff: step.diff,
      remember: step.remember,
      check: this.learning.stepCheck(tour.sessionId, tour.id, this.index),
      language: location.language,
    };
  }

  private focusFor(step: TourStep, location: StepLocation): EditorFocus {
    return {
      file: location.file,
      line: location.line,
      endLine: location.endLine,
      hint: location.label,
      markdown: focusMarkdown(step, location),
    };
  }

  private applyFocus(editor: vscode.TextEditor, line: number, preserveEditorFocus: boolean): void {
    if (preserveEditorFocus) {
      this.render();
      return;
    }
    this.present(editor, line);
  }

  private positionFor(tour: Tour, step: TourStep, location: StepLocation): Position {
    let sectionTitle: string | undefined;
    if (location.section) {
      sectionTitle = location.section.title;
    }
    return {
      tourId: tour.id,
      step: this.index + 1,
      total: tour.steps.length,
      file: location.file,
      line: location.line + 1,
      endLine: location.endLine + 1,
      code: location.code,
      title: step.title,
      section: sectionTitle,
      updatedAt: Date.now(),
    };
  }

  async ask(text?: string): Promise<void> {
    const tour = this.tour;
    const sessionId = this.activeSessionId();
    if (!sessionId) {
      void vscode.window.showWarningMessage(NO_SESSION_MESSAGE);
      return;
    }
    const target = this.askTarget();
    if (!target) {
      void vscode.window.showWarningMessage(NO_TARGET_MESSAGE);
      return;
    }
    const question = await this.promptQuestion(text, target);
    if (!question) {
      return;
    }
    const asked = this.buildQuestion(tour, target, question);
    const questionPath = sessionFile(sessionId, QUESTION_FILE);
    await writeJson(questionPath, asked);
    this.telemetry.send(QUESTION_ASKED_EVENT, { duringTour: String(tour !== undefined) });
    const exchange = this.askExchange(asked);
    this.exchanges.add(exchange);
    void this.saveExchanges();
    await this.afterAsk(text);
  }

  private activeSessionId(): string | undefined {
    return this.tour?.sessionId;
  }

  private async afterAsk(text: string | undefined): Promise<void> {
    if (text === undefined) {
      await this.showGuide();
    }
    this.fire(false);
  }

  private async promptQuestion(text: string | undefined, target: Range): Promise<string | undefined> {
    if (text !== undefined) {
      return text.trim();
    }
    const title = askTitle(target);
    const input = await vscode.window.showInputBox({
      title,
      placeHolder: QUESTION_PLACEHOLDER,
      ignoreFocusOut: true,
    });
    return input?.trim();
  }

  private buildQuestion(tour: Tour | undefined, target: Range, question: string): Question {
    const document = findDocument(target.file);
    const step = tour?.steps[this.index];
    const stepNumber = askedStepNumber(tour, this.index);
    const section = askedSectionTitle(tour, this.sections, this.index);
    const total = tour?.steps.length;
    const code = questionCode(document, target);
    const title = step?.title;
    return {
      id: `question-${Date.now()}`,
      tourId: tour?.id,
      question,
      file: target.file,
      line: target.line + 1,
      endLine: target.endLine + 1,
      step: stepNumber,
      total,
      code,
      stepTitle: title,
      section,
      askedAt: Date.now(),
    };
  }

  private askExchange(asked: Question): Exchange {
    const tour = this.tour;
    let step: number | undefined;
    if (tour) {
      step = this.index;
    }
    return {
      id: asked.id,
      question: asked.question,
      file: asked.file,
      line: asked.line,
      endLine: asked.endLine,
      step,
      isPending: true,
      isStale: false,
    };
  }

  async showAnswer(sessionId: string, answer: Answer): Promise<void> {
    if (await this.quiz.onAnswer(sessionId, answer)) {
      return;
    }
    const active = this.tour?.sessionId === sessionId;
    const attached = this.attachAnswer(active, sessionId, answer);
    if (active) {
      await this.handleActiveAnswer(sessionId, answer, attached);
    } else {
      await this.saveExchangesFor(attached.sessionId, attached.tourId);
    }
    this.fire(false);
  }

  private attachAnswer(active: boolean, sessionId: string, answer: Answer): Attached {
    const focus = this.focus;
    const context = { file: focus?.file };
    if (active) {
      return this.exchanges.answer(answer, context);
    }
    return this.exchanges.answer(answer, context, sessionId);
  }

  private async handleActiveAnswer(sessionId: string, answer: Answer, attached: Attached): Promise<void> {
    this.sessionId = sessionId;
    void this.saveExchanges();
    const exchange = attached.exchange;
    const file = exchange.file;
    if (!file) {
      return;
    }
    const line = exchange.line;
    if (line === undefined) {
      return;
    }
    await this.revealRange({
      file,
      line,
      endLine: exchange.endLine,
      hint: ANSWER_HINT,
      text: answer.text,
    });
  }

  private async saveExchanges(): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    if (!this.canSaveTour(tour)) {
      return;
    }
    const all = this.exchanges.all;
    if (all.length === 0) {
      return;
    }
    const saved = this.exchanges.saved();
    const file = historyFile(tour.sessionId, `${tour.id}.qa.json`);
    await this.writeExchangesFile(file, saved);
  }

  private canSaveTour(tour: Tour): boolean {
    if (!isSafeId(tour.id)) {
      return false;
    }
    return isSafeId(tour.sessionId);
  }

  private async saveExchangesFor(sessionId: string, tourId: string): Promise<void> {
    if (!isSafeId(sessionId)) {
      return;
    }
    if (!isSafeId(tourId)) {
      return;
    }
    const saved = this.exchanges.savedFor(sessionId, tourId);
    if (saved.length === 0) {
      return;
    }
    const file = historyFile(sessionId, `${tourId}.qa.json`);
    await this.writeExchangesFile(file, saved);
  }

  private async writeExchangesFile(file: string, saved: SavedExchange[]): Promise<void> {
    try {
      await writeJson(file, saved);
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
    if (!tour) {
      return;
    }
    if (!isValidStep(step, tour.steps.length)) {
      return;
    }
    const target = tour.steps[step];
    const editor = await this.open(target.file, true);
    if (!editor) {
      return;
    }
    const document = editor.document;
    const line = this.resolveLine(document, step, target);
    const end = endLineOf(target, line, document.lineCount);
    const rangeEnd = Math.max(line, end);
    const range = new vscode.Range(line, 0, rangeEnd, 0);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }

  async revealExchange(id: string): Promise<void> {
    const all = this.exchanges.all;
    const exchange = all.find((candidate) => candidate.id === id);
    if (!exchange) {
      return;
    }
    const request = this.exchangeRevealRequest(exchange);
    if (!request) {
      return;
    }
    await this.revealRange(request);
  }

  private exchangeRevealRequest(exchange: Exchange): RevealRequest | undefined {
    const file = exchange.file;
    if (!file) {
      return undefined;
    }
    const line = exchange.line;
    if (line === undefined) {
      return undefined;
    }
    const hint = exchangeHint(exchange);
    const text = exchangeText(exchange);
    return {
      file,
      line,
      endLine: exchange.endLine,
      hint,
      text,
    };
  }

  render(): void {
    const focus = this.focus;
    let spotted = false;
    for (const editor of vscode.window.visibleTextEditors) {
      spotted = this.renderEditor(editor, focus, spotted);
    }
    this.clearSpotIfNeeded(focus);
    this.lensEmitter.fire();
    this.updateStatusBar();
  }

  private renderEditor(editor: vscode.TextEditor, focus: EditorFocus | undefined, spotted: boolean): boolean {
    const document = editor.document;
    if (!focus) {
      editor.setDecorations(this.hintType, []);
      return spotted;
    }
    if (!this.matchesFocus(focus, document)) {
      editor.setDecorations(this.hintType, []);
      return spotted;
    }
    this.decorateEditor(editor, focus);
    if (spotted) {
      return true;
    }
    this.showSpot(document, focus);
    return true;
  }

  private matchesFocus(focus: EditorFocus, document: vscode.TextDocument): boolean {
    if (document.uri.fsPath !== focus.file) {
      return false;
    }
    return focus.line < document.lineCount;
  }

  private decorateEditor(editor: vscode.TextEditor, focus: EditorFocus): void {
    const document = editor.document;
    const range = document.lineAt(focus.line).range;
    editor.setDecorations(this.hintType, [
      {
        range,
        renderOptions: { after: { contentText: focus.hint } },
      },
    ]);
  }

  private showSpot(document: vscode.TextDocument, focus: EditorFocus): void {
    const spanEnd = Math.max(focus.line, focus.endLine);
    const end = Math.min(spanEnd, document.lineCount - 1);
    const uri = document.uri.toString();
    this.spot = { uri, line: focus.line, endLine: end };
    this.spotlight.show(this.spot);
  }

  private clearSpotIfNeeded(focus: EditorFocus | undefined): void {
    const spot = this.spot;
    if (focus) {
      return;
    }
    if (!spot) {
      return;
    }
    this.spotlight.clear(spot);
    this.spot = undefined;
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const focus = this.focus;
    const tour = this.tour;
    if (!focus) {
      return [];
    }
    if (!tour) {
      return [];
    }
    if (!this.matchesFocus(focus, document)) {
      return [];
    }
    const range = new vscode.Range(focus.line, 0, focus.line, 0);
    const total = tour.steps.length;
    const section = sectionAt(this.sections, this.index);
    const following = sectionAt(this.sections, this.index + 1);
    const guideLabel = sectionLabel(section, this.index, total);
    const nextLabel = nextStepLabel({ index: this.index, total, section, following });
    const items: LensItem[] = [{ label: guideLabel, command: COMMANDS.guide }];
    items.push({ label: '$(list-tree) Steps', command: COMMANDS.jump });
    if (this.index > 0) {
      items.push({ label: '$(arrow-left) Back', command: COMMANDS.prev });
    }
    items.push({ label: nextLabel, command: COMMANDS.next });
    items.push({ label: '$(comment-discussion) Ask', command: COMMANDS.ask });
    items.push({ label: '$(close) End tour', command: COMMANDS.end });
    return items.map((item) => makeLens(range, item.label, item.command));
  }

  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const focus = this.focus;
    if (!focus || document.uri.fsPath !== focus.file || position.line < focus.line || position.line > focus.endLine) {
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
    const tour = this.tour;
    if (!tour) {
      return;
    }
    const steps = tour.steps;
    if (this.index >= steps.length - 1) {
      const quiz = quizSettingsOf(this.profiles?.profile);
      const started = await this.quiz.startQuiz(quiz);
      if (started) {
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
    if (!tour) {
      return;
    }
    if (!isValidStep(step, tour.steps.length)) {
      return;
    }
    await this.learning.setStepCheck(tour.sessionId, tour.id, step, state);
    this.applyStepCheck(step, state);
    this.fire(false);
  }

  private applyStepCheck(step: number, state: StepCheckState): void {
    if (!this.current) {
      return;
    }
    if (this.index !== step) {
      return;
    }
    this.current.check = state;
  }

  async recordActivity(id: string, answer: string, rating: unknown): Promise<void> {
    await this.quiz.rate(id, answer, rating);
  }

  async checkActivity(id: string, answer: string): Promise<void> {
    await this.quiz.check(id, answer);
  }

  async requestRecallFeedback(items: unknown): Promise<void> {
    const context = this.recallFeedbackContext();
    await this.quiz.requestCoach(items, context);
  }

  private recallFeedbackContext() {
    const focus = this.focus;
    if (!focus) {
      return undefined;
    }
    const tour = this.tour;
    const step = tour?.steps[this.index];
    const stepNumber = askedStepNumber(tour, this.index);
    const section = askedSectionTitle(tour, this.sections, this.index);
    const total = tour?.steps.length;
    const title = step?.title;
    return {
      file: focus.file,
      line: focus.line + 1,
      endLine: focus.endLine + 1,
      step: stepNumber,
      total,
      stepTitle: title,
      section,
    };
  }

  private async prev(): Promise<void> {
    if (this.tour) {
      await this.goTo(this.index - 1);
    }
  }

  private async end(isComplete: boolean): Promise<void> {
    const tour = this.tour;
    if (await this.confirmLeaveQuiz()) {
      return;
    }
    if (tour) {
      this.endedTours.add(tour.id);
      this.telemetry.send(
        TOUR_ENDED_EVENT,
        { completed: String(isComplete), replay: String(this.isReplay) },
        { step: this.index + 1, total: tour.steps.length },
      );
    }
    const quiz = quizSettingsOf(this.profiles?.profile);
    const wasActive = this.isQuizActive(isComplete);
    await this.quiz.seedOnEnd(quiz, wasActive);
    this.resetTourState();
    this.render();
    this.fire(true);
    await vscode.commands.executeCommand(SET_CONTEXT, TOUR_ACTIVE_CONTEXT, false);
    if (tour) {
      await this.afterTourEnd(tour, isComplete);
    }
    this.lastSessionId = this.rememberedSessionId(tour);
    this.sessionId = undefined;
    await this.startNextQueued();
  }

  private isQuizActive(isComplete: boolean): boolean {
    return this.quiz.isActive || isComplete;
  }

  private rememberedSessionId(tour: Tour | undefined): string | undefined {
    return tour?.sessionId ?? this.lastSessionId;
  }

  private async confirmLeaveQuiz(): Promise<boolean> {
    if (!this.quiz.isActive) {
      return false;
    }
    return this.quiz.confirmLeave();
  }

  private resetTourState(): void {
    this.exchanges.clearTimers();
    this.tour = undefined;
    this.quiz.reset();
    this.sections = [];
    this.isReplay = false;
    this.current = undefined;
    this.focus = undefined;
    this.pendingEdits.clear();
    this.clearRefreshTimer();
    this.refreshing = false;
  }

  private clearRefreshTimer(): void {
    if (!this.refreshTimer) {
      return;
    }
    clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
  }

  private async afterTourEnd(tour: Tour, isComplete: boolean): Promise<void> {
    await this.writePosition({ tourId: tour.id, ended: true, updatedAt: Date.now() });
    if (!isComplete) {
      return;
    }
    void vscode.window.showInformationMessage(
      `That's the whole tour of "${tour.title}". Ask Braniac anything else in the terminal.`,
    );
  }

  private async startNextQueued(): Promise<void> {
    const next = takeFreshTour(this.queue);
    if (!next) {
      return;
    }
    await this.begin(next, [], false);
  }

  private async menu(): Promise<void> {
    const items: ActionItem[] = [{ label: '$(book) Open the guide', command: COMMANDS.guide }];
    this.appendTourMenuItems(items);
    items.push({ label: '$(comment-discussion) Ask Braniac a question', command: COMMANDS.ask });
    items.push({ label: '$(history) Past tours in this project', command: COMMANDS.history });
    if (this.tour) {
      items.push({ label: '$(close) End the tour', command: COMMANDS.end });
    }
    const picked = await vscode.window.showQuickPick(items, { title: 'Braniac' });
    if (picked) {
      await vscode.commands.executeCommand(picked.command);
    }
  }

  private appendTourMenuItems(items: ActionItem[]): void {
    if (!this.tour) {
      return;
    }
    items.push({ label: '$(arrow-right) Next step', command: COMMANDS.next });
    items.push({ label: '$(arrow-left) Previous step', command: COMMANDS.prev });
    items.push({ label: '$(list-tree) Go to a step', command: COMMANDS.jump });
  }

  private async jump(): Promise<void> {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    const items: JumpItem[] = [];
    tour.steps.forEach((step, index) => {
      const section = sectionAt(this.sections, index);
      if (section && section.start === index) {
        items.push({ label: section.title, kind: vscode.QuickPickItemKind.Separator });
      }
      const marker = this.stepMarker(index);
      items.push({
        label: `${marker} ${index + 1}. ${stepTitle(step)}`,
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

  private stepMarker(index: number): string {
    if (index === this.index) {
      return '$(arrow-small-right)';
    }
    return '$(blank)';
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
    if (!editor) {
      return undefined;
    }
    const document = editor.document;
    const uri = document.uri;
    if (uri.scheme !== FILE_SCHEME) {
      return undefined;
    }
    const selection = editor.selection;
    const start = selection.start;
    const end = selection.end;
    return {
      file: uri.fsPath,
      line: start.line,
      endLine: end.line,
    };
  }

  private async revealRange(request: RevealRequest): Promise<void> {
    const editor = await this.open(request.file, true);
    if (!editor) {
      return;
    }
    const document = editor.document;
    const last = document.lineCount - 1;
    const start = clampedLine(request.line - 1, last);
    let endSource = request.endLine;
    if (endSource === undefined) {
      endSource = request.line;
    }
    const atLeastStart = Math.max(start, endSource - 1);
    const end = Math.min(atLeastStart, last);
    const file = document.uri.fsPath;
    const fileName = path.basename(request.file);
    const where = lineLabel(start, end);
    const markdown = [`#### ${request.hint}`, `_${fileName} · ${where}_`, '', request.text].join(LINE_BREAK);
    this.focus = {
      file,
      line: start,
      endLine: end,
      hint: request.hint,
      markdown,
    };
    const rangeStart = Math.max(0, start - 2);
    const range = new vscode.Range(rangeStart, 0, start, 0);
    editor.revealRange(range, vscode.TextEditorRevealType.AtTop);
    this.render();
  }

  private isForThisWindow(tour: Tour): boolean {
    return tour.steps.some((step) => isInWorkspace(step.file));
  }

  private async open(file: string, preserveFocus: boolean): Promise<vscode.TextEditor | undefined> {
    try {
      const uri = vscode.Uri.file(file);
      const document = await vscode.workspace.openTextDocument(uri);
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
    const rangeStart = Math.max(0, line - 2);
    const range = new vscode.Range(rangeStart, 0, line, 0);
    editor.revealRange(range, vscode.TextEditorRevealType.AtTop);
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
      const positionPath = sessionFile(this.sessionId, POSITION_FILE);
      await writeJson(positionPath, position);
    } catch {
      return;
    }
  }

  private updateStatusBar(): void {
    const tour = this.tour;
    if (!tour) {
      this.statusBar.hide();
      return;
    }
    const section = sectionAt(this.sections, this.index);
    const total = tour.steps.length;
    const suffix = sectionSuffix(section);
    this.statusBar.text = `$(book) Tour ${this.index + 1}/${total}${suffix}`;
    this.statusBar.tooltip = `${tour.title}${TOOLTIP_SUFFIX}`;
    this.statusBar.show();
  }
}
