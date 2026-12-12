const assert = require('node:assert/strict');
const test = require('node:test');
const { buildGuide, renderGuide } = require('../out/shared/host.js');

const tour = {
  id: 'tour-1',
  sessionId: 'session-1',
  title: 'A tour',
  createdAt: 1,
  glossary: [{ term: 'jitter', definition: 'Randomised delay.' }],
  sections: [{ title: 'Logic', kind: 'logic', summary: 'The loop.' }],
  steps: [
    { file: '/repo/retry.ts', line: 3, endLine: 5, title: 'withRetry', what: 'Loops.', section: 0 },
    { file: '/repo/retry.ts', line: 9, title: 'backoff', what: 'Waits.', section: 0 },
  ],
};

const current = {
  title: 'withRetry',
  where: 'retry.ts · lines 3–5',
  what: 'Loops.',
  code: 'for (;;) {}',
  language: 'typescript',
};

const history = [
  {
    key: 'session-1:/repo',
    sessionId: 'session-1',
    cwd: '/repo',
    folder: '',
    isInProject: true,
    title: 'Session',
    startedAt: 1,
    updatedAt: 1,
    tours: [
      {
        sessionId: 'session-1',
        id: 'tour-1',
        title: 'A tour',
        createdAt: 1,
        stepCount: 2,
        questionCount: 0,
        sections: ['Logic'],
      },
    ],
  },
];

test('builds the guide state from a host payload', () => {
  const model = buildGuide({
    tour,
    index: 1,
    current,
    exchanges: [{ id: 'a1', answer: 'Because.', isPending: false, isStale: false }],
    canAsk: true,
    history,
    historyScope: 'project',
    plugin: 'enabled',
  });

  assert.equal(model.state.tour.index, 1);
  assert.equal(model.state.tour.total, 2);
  assert.deepEqual(model.state.tour.sections.map((section) => section.title), ['Logic']);
  assert.equal(model.state.tour.steps[0].where, 'retry.ts · lines 3–5');
  assert.deepEqual(model.state.glossary, [{ term: 'jitter', definition: 'Randomised delay.' }]);
  assert.equal(model.view.isOnboarding, false);
  assert.equal(model.history.sessions.length, 1);
  assert.equal(model.plugin, 'enabled');
});

test('shows onboarding when no profile, tour or dismissal exists', () => {
  const model = buildGuide({ exchanges: [], history: [], historyScope: 'project' });
  assert.equal(model.view.isOnboarding, true);
  assert.equal(model.view.profile, undefined);
});

test('respects a dismissed onboarding and a saved profile', () => {
  const dismissed = buildGuide({ onboardingDismissed: true, exchanges: [], history: [], historyScope: 'project' });
  assert.equal(dismissed.view.isOnboarding, false);

  const profiled = buildGuide({
    profile: { version: 1, level: 'mid', goals: [{ id: 'types', label: 'Type systems' }], updatedAt: 1 },
    exchanges: [],
    history: [],
    historyScope: 'project',
  });
  assert.equal(profiled.view.profile.level, 'mid');
  assert.equal(profiled.view.isOnboarding, false);
});

test('passes recall state through the host payload', () => {
  const model = buildGuide({
    exchanges: [],
    history: [],
    historyScope: 'project',
    recall: {
      active: true,
      mode: 'tour',
      title: 'A tour',
      items: [{ id: 'a', question: 'What?', answer: 'That.' }],
    },
  });

  assert.equal(model.state.recall.mode, 'tour');
  assert.equal(model.state.recall.items[0].question, 'What?');
});

test('renderGuide returns the rendered HTML and glossary', async () => {
  const markdown = async (text) => `<p>${text}</p>`;
  const rendered = await renderGuide(markdown, { tour, index: 0, current, exchanges: [], history, historyScope: 'project' });
  assert.match(rendered.html, /withRetry/);
  assert.match(rendered.html, /Logic/);
  assert.equal(rendered.glossary.length, 1);
});
