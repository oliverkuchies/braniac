const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');
const { pointsService } = require('../out/shared/pointsService.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function activeTour(overrides = {}) {
  return {
    sessionId: 'session-1',
    id: 'tour-1',
    isReplay: false,
    createdAt: 0,
    title: 'A tour',
    index: 0,
    total: 1,
    sections: [],
    steps: [{ title: 'Step', where: 'retry.ts · line 1' }],
    ...overrides,
  };
}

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
  assert.match(html, /class="ob-mascot mascot-motion" data-motion="wave" data-motion-once="onboarding"/);
  assert.match(html, /data-ob-quiz-toggle="enabled" aria-pressed="false"/);
  assert.match(html, /class="ob-quiz-controls" hidden/);
  assert.match(html, /data-ob-quiz-count="5" aria-pressed="true"/);
  assert.match(html, /data-ob-quiz-count="3" aria-pressed="false"/);
});

test('renders questions and proactive updates in separate sections', async () => {
  const html = await renderState(
    markdown,
    {
      tour: activeTour(),
      exchanges: [
        exchange({ id: 'q1', sessionId: 'session-1', question: 'Is this atomic?', answer: 'Yes.' }),
        exchange({ id: 'u1', sessionId: 'session-1', answer: 'Correction to the step note.' }),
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
    {
      tour: activeTour(),
      exchanges: [exchange({ id: 'u1', sessionId: 'session-1', answer: 'A note.' })],
      glossary: [],
      canAsk: false,
    },
    history,
    view,
  );

  assert.doesNotMatch(html, /<h4>Questions<\/h4>/);
  assert.match(html, /<h4>Updates from Claude<\/h4>/);
});

test('hides questions once the session is no longer playing', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [exchange({ id: 'q1', sessionId: 'session-1', question: 'Is this atomic?', answer: 'Yes.' })],
      glossary: [],
      canAsk: false,
    },
    history,
    view,
  );

  assert.doesNotMatch(html, /<h4>Questions<\/h4>/);
  assert.doesNotMatch(html, /Is this atomic\?/);
});

test('only shows questions that belong to the playing session', async () => {
  const html = await renderState(
    markdown,
    {
      tour: activeTour(),
      exchanges: [
        exchange({ id: 'q1', sessionId: 'session-1', question: 'Mine?', answer: 'Yes.' }),
        exchange({ id: 'q2', sessionId: 'session-2', question: 'Someone else?', answer: 'No.' }),
      ],
      glossary: [],
      canAsk: false,
    },
    history,
    view,
  );

  const questions = html.slice(html.indexOf('<h4>Questions</h4>'), html.indexOf('</section>', html.indexOf('<h4>Questions</h4>')));
  assert.match(questions, /Mine\?/);
  assert.doesNotMatch(questions, /Someone else\?/);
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

test('shows a skeleton while the tour refreshes after an edit', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      refreshing: true,
      tour: {
        sessionId: 'session',
        id: 'tour',
        isReplay: false,
        createdAt: 0,
        title: 'A tour',
        index: 0,
        total: 1,
        sections: [],
        steps: [{ title: 'Retry loop', where: 'retry.ts · line 3' }],
        current: {
          title: 'Retry loop',
          where: 'retry.ts · line 3',
          what: 'Retries the upload.',
          code: 'for (;;) {}',
          language: 'typescript',
        },
      },
    },
    history,
    view,
  );

  assert.match(html, /class="card step tour-skeleton" aria-busy="true"/);
  assert.match(html, /Updating the tour to match your edit/);
  assert.doesNotMatch(html, /Retries the upload\./);
  assert.doesNotMatch(html, /<div class="nav">/);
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

test('renders the points card with the tier, milestone, retention and topic', async () => {
  const points = {
    total: 72,
    quizzes: 4,
    badges: ['first-light'],
    week: 6,
    tier: pointsService.tierFor(72),
    retention: { kept: 9, reviewed: 11, ratio: 9 / 11 },
    topic: { label: 'API', kept: 4, reviewed: 5 },
    topics: [
      { label: 'API', kept: 4, reviewed: 5 },
      { label: 'Logic', kept: 3, reviewed: 4 },
    ],
  };

  const html = await renderState(
    markdown,
    { exchanges: [], glossary: [], canAsk: false, points },
    history,
    view,
  );

  assert.match(html, /points-card tier-sharp/);
  assert.match(html, /48 brain cells to Encyclopedic/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /You've kept 82% of what you reviewed · 9 of 11\./);
  assert.match(html, /points-topics/);
  assert.match(html, /API/);
  assert.match(html, /4\/5 kept/);
  assert.match(html, /Logic/);
  assert.match(html, /3\/4 kept/);
});

function quizState(items, extra = {}) {
  return {
    exchanges: [],
    glossary: [],
    canAsk: true,
    recall: { active: true, mode: 'tour', title: 'Upload limits', items, ...extra },
  };
}

const QUESTION = {
  id: 'session-1:tour-1:0',
  question: 'What happens to a file over the limit?',
  answer: 'It is rejected with 413.',
};

test('shows the goal and the why line', async () => {
  const html = await renderState(
    markdown,
    quizState(
      [{ ...QUESTION, why: 'Limits at the edge are the API habit you said you want.' }],
      { goal: 'Getting fluent in API design' },
    ),
    history,
    view,
  );

  assert.match(html, /class="recall-goal">Towards: Getting fluent in API design</);
  assert.match(html, /class="recall-why"><span class="label">Why it matters<\/span>/);
  assert.match(html, /Limits at the edge are the API habit you said you want\./);
});

test('labels a close verdict and offers the model answer once Claude stops replying', async () => {
  const close = await renderState(
    markdown,
    quizState([{ ...QUESTION, tries: 1, feedback: { pending: false, verdict: 'close', text: 'Which status?' } }]),
    history,
    view,
  );
  assert.match(close, /class="activity-feedback close"/);
  assert.match(close, /Nearly there/);
  assert.doesNotMatch(close, /data-reveal-model/);

  const stale = await renderState(
    markdown,
    quizState([{ ...QUESTION, tries: 1, feedback: { pending: false, stale: true, text: 'No reply.' } }]),
    history,
    view,
  );
  assert.match(stale, /class="activity-feedback stale"/);
  assert.match(stale, /No reply yet/);
  assert.match(stale, /data-reveal-model>Show model answer/);
  assert.match(stale, /data-self-rate="shaky">I had it/);
  assert.match(stale, /data-self-rate="missed">Not yet/);
  assert.match(stale, /Check again/);

  const third = await renderState(markdown, quizState([{ ...QUESTION, tries: 3, feedback: { pending: false, verdict: 'retry', text: 'Not yet.' } }]), history, view);
  assert.match(third, /data-reveal-model/);
});

test('animates the brain to match what Braniac is doing with an answer', async () => {
  const render = (feedback) => renderState(markdown, quizState([{ ...QUESTION, tries: 1, feedback }]), history, view);
  assert.match(await render({ pending: true, text: 'Reading your answer...' }), /data-motion="think"[^>]*>[\s\S]*?fx-think/);
  assert.match(await render({ pending: false, stale: true, text: 'No reply.' }), /data-motion="sleepy"[^>]*>[\s\S]*?fx-zzz/);
  assert.match(await render({ pending: false, verdict: 'close', text: 'Which status?' }), /data-motion="nod" data-motion-once="nod:Which status\?"/);
  assert.match(await render({ pending: false, verdict: 'retry', text: 'Not yet.' }), /class="feedback-mascot mascot-motion" data-motion="look"/);
});

test('marks a question already answered during the tour', async () => {
  const html = await renderState(
    markdown,
    quizState([{ ...QUESTION, checked: true, answeredEarly: true, lastRating: 'got-it' }]),
    history,
    view,
  );

  assert.match(html, /Answered during the tour/);
  assert.doesNotMatch(html, /Last time:/);
});

test('offers a collapsed quick check on a step and opens it once answered', async () => {
  const step = {
    title: 'Size check',
    where: 'upload.ts · lines 3–6',
    what: 'Rejects big files.',
    code: 'if (size > max) {}',
    language: 'ts',
  };
  const fresh = await renderState(
    markdown,
    { exchanges: [], glossary: [], canAsk: true, tour: activeTour({ current: { ...step, quickCheck: QUESTION } }) },
    history,
    view,
  );
  assert.match(fresh, /<details class="quick-check" data-key="quick-session-1:tour-1:0">/);
  assert.match(fresh, /Quick check · try it now or in the quiz/);
  assert.match(fresh, /id="recall-answer-quick"/);

  const answered = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: true,
      tour: activeTour({ current: { ...step, quickCheck: { ...QUESTION, checked: true, lastRating: 'got-it' } } }),
    },
    history,
    view,
  );
  assert.match(answered, /<details class="quick-check" data-key="quick-session-1:tour-1:0" open>/);
  assert.match(answered, /Quick check · locked in/);
});
