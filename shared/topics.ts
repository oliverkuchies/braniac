export const LEVELS = [
  { id: 'new', label: 'New to coding', detail: 'Explain the basics as they come up.' },
  { id: 'junior', label: 'Junior', detail: 'Comfortable with the language, still learning idioms and patterns.' },
  { id: 'mid', label: 'Mid-level', detail: 'Can ship features alone; want to understand the reasons behind a design.' },
  { id: 'senior', label: 'Senior', detail: 'Skip the basics; focus on trade-offs and risks.' },
] as const;

export type Level = (typeof LEVELS)[number]['id'];

export const TOPICS = [
  { id: 'types', label: 'Type systems', detail: 'Generics, narrowing, utility and mapped types' },
  { id: 'async', label: 'Async & concurrency', detail: 'Promises, races, cancellation, queues' },
  { id: 'patterns', label: 'Design patterns', detail: 'Architecture, SOLID, when a pattern pays off' },
  { id: 'testing', label: 'Testing', detail: 'What to test, mocks, test design' },
  { id: 'data', label: 'Databases & queries', detail: 'SQL, ORMs, indexes, N+1, transactions' },
  { id: 'algorithms', label: 'Algorithms & complexity', detail: 'Big-O, data structures, cheaper alternatives' },
  { id: 'ui', label: 'Frontend & UI', detail: 'Components, state, rendering, accessibility' },
  { id: 'api', label: 'APIs & HTTP', detail: 'REST, contracts, validation, status codes' },
  { id: 'errors', label: 'Error handling', detail: 'Failure modes, retries, resilience' },
  { id: 'security', label: 'Security', detail: 'Input handling, auth, secrets, injection' },
  { id: 'performance', label: 'Performance', detail: 'Caching, memory, profiling, batching' },
  { id: 'tooling', label: 'Tooling & CI', detail: 'Builds, linting, pipelines, scripts' },
] as const;

export type TopicId = (typeof TOPICS)[number]['id'];

export const MAX_FOCUS_LENGTH = 300;

export const QUIZ_QUESTIONS = [3, 5] as const;

export type QuizQuestions = (typeof QUIZ_QUESTIONS)[number];

export type QuizSettings = {
  enabled: boolean;
  questions: QuizQuestions;
};

export const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  enabled: true,
  questions: 3,
};

export type Goal = { id: string; label: string };

export type Profile = {
  version: 1;
  level: Level;
  goals: Goal[];
  focus?: string;
  quiz: QuizSettings;
  updatedAt: number;
};

const isLevel = (value: unknown): value is Level => LEVELS.some((level) => level.id === value);

const isQuizQuestions = (value: unknown): value is QuizQuestions =>
  QUIZ_QUESTIONS.some((count) => count === value);

export function toQuizSettings(raw: unknown): QuizSettings {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULT_QUIZ_SETTINGS.enabled,
    questions: isQuizQuestions(value.questions) ? value.questions : DEFAULT_QUIZ_SETTINGS.questions,
  };
}

export function quizSettingsOf(profile: Profile | undefined): QuizSettings {
  return profile?.quiz ?? DEFAULT_QUIZ_SETTINGS;
}

export function toProfile(raw: unknown): Profile | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const value = raw as Record<string, unknown>;
  if (!isLevel(value.level)) {
    return undefined;
  }
  const ids = Array.isArray(value.goals)
    ? value.goals.map((goal) => (typeof goal === 'string' ? goal : (goal as Goal | null)?.id))
    : [];
  const goals: Goal[] = TOPICS.filter((topic) => ids.includes(topic.id)).map((topic) => ({
    id: topic.id,
    label: topic.label,
  }));
  const focus =
    typeof value.focus === 'string' && value.focus.trim() ? value.focus.trim().slice(0, MAX_FOCUS_LENGTH) : undefined;
  if (goals.length === 0 && !focus) {
    return undefined;
  }
  return {
    version: 1,
    level: value.level,
    goals,
    focus,
    quiz: toQuizSettings(value.quiz),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now(),
  };
}

export function levelLabel(level: Level): string {
  return LEVELS.find((l) => l.id === level)?.label ?? level;
}
