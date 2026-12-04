const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function exchange(overrides) {
  return { isPending: false, isStale: false, ...overrides };
}

test('renders quiz choices in onboarding with the saved values', async () => {
  const profile = {
    version: 1,
    level: 'mid',
    goals: [{ id: 'types', label: 'Type systems' }],
    quiz: { enabled: false, questions: 5 },
    updatedAt: 1,
  };
  const html = await renderState(
    markdown,
    { exchanges: [], glossary: [], canAsk: false },
    history,
    { profile, isOnboarding: true, isEditing: false },
  );

  assert.match(html, /data-ob-step="3"/);
  assert.match(html, /data-ob-quiz-toggle="enabled" aria-pressed="false"/);
  assert.match(html, /class="ob-quiz-controls" hidden/);
  assert.match(html, /data-ob-quiz-count="5" aria-pressed="true"/);
  assert.match(html, /data-ob-quiz-count="3" aria-pressed="false"/);
});

test('renders questions and proactive updates in separate sections', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [
        exchange({ id: 'q1', question: 'Is this atomic?', answer: 'Yes.' }),
        exchange({ id: 'u1', answer: 'Correction to the step note.' }),
      ],
      glossary: [],
      canAsk: false,
    },
    history,
    view,
  );

  assert.match(html, /<section class="qa"><h4>Questions<\/h4>/);
  assert.match(html, /<section class="qa updates"><h4>Updates from Claude<\/h4>/);

  const questions = html.slice(html.indexOf('<h4>Questions</h4>'), html.indexOf('<h4>Updates from Claude</h4>'));
  assert.match(questions, /Is this atomic\?/);
  assert.doesNotMatch(questions, /Correction to the step note/);
});

test('omits the Questions heading when there is nothing to answer', async () => {
  const html = await renderState(
    markdown,
    { exchanges: [exchange({ id: 'u1', answer: 'A note.' })], glossary: [], canAsk: false },
    history,
    view,
  );

  assert.doesNotMatch(html, /<h4>Questions<\/h4>/);
  assert.match(html, /<h4>Updates from Claude<\/h4>/);
});

test('shows the empty state when no tour and no exchanges exist', async () => {
  const html = await renderState(markdown, { exchanges: [], glossary: [], canAsk: false }, history, view);

  assert.match(html, /No tour running/);
});

test('renders the end-of-tour recall card with a hidden model answer', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      recall: {
        active: true,
        mode: 'tour',
        title: 'Retry logic',
        items: [
          {
            id: 'session-1:tour-1:0',
            question: 'What happens after the third failure?',
            answer: 'It gives up and throws the last error.',
            hint: 'Look at the attempt counter.',
            concept: 'retry budget',
            where: 'retry.ts · lines 3–5',
            code: 'for (;;) {}',
          },
        ],
      },
    },
    history,
    view,
  );

  assert.match(html, /What do you remember\?/);
  assert.match(html, /data-recall-id="session-1:tour-1:0"/);
  assert.match(html, /What happens after the third failure\?/);
  assert.match(html, /retry budget/);
  assert.match(html, /data-recall-check-ai/);
  assert.match(html, /Check answer/);
  assert.doesNotMatch(html, /Show answer/);
  assert.doesNotMatch(html, /data-recall-rate/);
  assert.match(html, /Model answer/);
  assert.match(html, /data-recall-coach hidden>Ask Braniac about my answers/);
  assert.match(html, /class="recall-summary"/);
  assert.match(html, /Back to the tour/);
});

test('renders Braniac feedback in the recall card', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: true,
      recall: {
        active: true,
        mode: 'tour',
        title: 'Retry logic',
        items: [
          {
            id: 'session-1:tour-1:0',
            question: 'What happens after the third failure?',
            answer: 'It gives up and throws the last error.',
          },
        ],
        feedback: { pending: false, text: 'You had the retry budget right; revisit why the delay doubles.' },
      },
    },
    history,
    view,
  );

  assert.match(html, /class="recall-coach"/);
  assert.match(html, /You had the retry budget right/);
  assert.doesNotMatch(html, /data-recall-coach/);
});

test('renders remember points', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      tour: {
        sessionId: 'session',
        id: 'tour',
        isReplay: false,
        createdAt: 0,
        title: 'A tour',
        index: 0,
        total: 1,
        sections: [],
        steps: [{ title: 'Retry loop', where: 'retry.ts · line 3', check: 'got-it' }],
        current: {
          title: 'Retry loop',
          where: 'retry.ts · line 3',
          what: 'Retries the upload.',
          code: 'for (;;) {}',
          language: 'typescript',
          remember: ['Retries three times', 'Throws the last error'],
          check: 'got-it',
        },
      },
    },
    history,
    view,
  );

  assert.match(html, /What to remember/);
  assert.match(html, /Retries three times/);
  assert.match(html, /Throws the last error/);
  assert.doesNotMatch(html, /Can you explain this without looking\?/);
  assert.doesNotMatch(html, /data-step-check/);
  assert.doesNotMatch(html, /class="step-check/);
});

test('collapses the long parts of a large step', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      tour: {
        sessionId: 'session',
        id: 'tour',
        isReplay: false,
        createdAt: 0,
        title: 'A long tour',
        index: 0,
        total: 1,
        sections: [],
        steps: [{ title: 'Long step', where: 'script.sh · lines 66–76' }],
        current: {
          title: 'Long step',
          where: 'script.sh · lines 66–76',
          what: 'Stamps the version into the app plist.',
          explain: 'x'.repeat(600),
          code: Array.from({ length: 24 }, (_, i) => `line ${i + 1}`).join('\n'),
          diff: Array.from({ length: 24 }, (_, i) => ({ kind: i % 2 ? 'add' : 'context', text: `line ${i + 1}` })),
          language: 'bash',
        },
      },
    },
    history,
    view,
  );

  assert.match(html, /<details class="callout explain">/);
  assert.match(html, /<details class="code diff-view">/);
  assert.match(html, /<details class="code">/);
  assert.doesNotMatch(html, /<details class="callout explain" open>/);
  assert.doesNotMatch(html, /<details class="code diff-view" open>/);
});
