const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function state(activities, items = []) {
  return {
    exchanges: [],
    glossary: [],
    canAsk: false,
    recall: {
      active: true,
      mode: 'tour',
      title: 'Retry logic',
      activities,
      items,
    },
  };
}

test('renders an order puzzle before the recall questions', async () => {
  const html = await renderState(
    markdown,
    state(
      [
        {
          id: 'flow',
          recallId: 'session-1:tour-1:activity:flow',
          kind: 'order-flow',
          prompt: 'Put the retry flow in order.',
          explain: 'Validate runs before the write.',
          step: 0,
          where: 'retry.ts · lines 3–5',
          payload: {
            nodes: [
              { id: 'a', label: 'validate' },
              { id: 'b', label: 'write' },
            ],
            edges: [['a', 'b']],
            answer: ['a', 'b'],
            start: ['b', 'a'],
          },
        },
      ],
      [
        {
          id: 'session-1:tour-1:0',
          question: 'What happens after the third failure?',
          answer: 'It gives up.',
        },
      ],
    ),
    history,
    view,
  );

  assert.match(html, /Lock in what you read/);
  assert.match(html, /data-kind="order-flow"/);
  assert.match(html, /data-recall-id="session-1:tour-1:activity:flow"/);
  assert.match(html, /data-answer="a,b"/);
  assert.match(html, /data-node-id="a"/);
  assert.match(html, /validate/);
  assert.match(html, /data-order-up/);
  assert.match(html, /data-order-down/);
  assert.match(html, /Check order/);
  assert.match(html, /class="activity-explain" hidden/);
  assert.match(html, /What happens after the third failure\?/);
  assert.ok(html.indexOf('data-kind="order-flow"') < html.indexOf('session-1:tour-1:0'));
});

test('renders cloze, cost and what-breaks cards', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'gap',
        recallId: 'session-1:tour-1:activity:gap',
        kind: 'cloze',
        prompt: 'Fill the guard.',
        explain: 'The guard returns early.',
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
      {
        id: 'cost',
        recallId: 'session-1:tour-1:activity:cost',
        kind: 'cost-check',
        prompt: 'Name the cost.',
        explain: 'One pass over the orders.',
        payload: {
          code: 'for (const order of orders) {}',
          answer: { time: 'O(n)', space: 'O(1)' },
          timeOptions: ['O(1)', 'O(n)'],
          spaceOptions: ['O(1)', 'O(n)'],
        },
      },
      {
        id: 'break',
        recallId: 'session-1:tour-1:activity:break',
        kind: 'what-breaks',
        prompt: 'What breaks?',
        explain: 'Without the guard it loops.',
        payload: { code: 'retry();', change: 'Removed the guard.', answer: 'It loops forever.' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /cloze-blank/);
  assert.match(html, /data-answer="!user"/);
  assert.match(html, /data-draft-key="session-1:tour-1:activity:gap"/);
  assert.match(html, /data-activity-check/);
  assert.doesNotMatch(html, /data-activity-reveal/);

  assert.match(html, /data-cost="time"/);
  assert.match(html, /data-cost="space"/);
  assert.match(html, /<option value="O\(n\)">O\(n\)<\/option>/);

  assert.match(html, /class="activity-change md"><p>Removed the guard\.<\/p>/);
  assert.match(html, /data-draft-key="session-1:tour-1:activity:break"/);
  assert.match(html, /data-activity-check-ai/);
  assert.match(html, /Check answer/);
  assert.doesNotMatch(html, /data-activity-rate/);
});

test('renders Claude feedback and a retry button for a what-breaks answer', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'break',
        recallId: 'session-1:tour-1:activity:break',
        kind: 'what-breaks',
        prompt: 'What breaks?',
        explain: 'Without the guard it loops.',
        feedback: { pending: false, text: 'You missed the retry cap.', verdict: 'retry' },
        payload: { code: 'retry();', change: 'Removed the guard.', answer: 'It loops forever.' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /class="activity-feedback"/);
  assert.match(html, /You missed the retry cap\./);
  assert.match(html, /Check again/);
  assert.doesNotMatch(html, /data-activity-rate/);
  assert.doesNotMatch(html, /class="activity-explain">/);
});

test('renders a pending Braniac check', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'break',
        recallId: 'session-1:tour-1:activity:break',
        kind: 'what-breaks',
        prompt: 'What breaks?',
        explain: 'Without the guard it loops.',
        feedback: { pending: true },
        payload: { code: 'retry();', change: 'Removed the guard.', answer: 'It loops forever.' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /Reading your answer\.\.\./);
  assert.match(html, /Checking\.\.\./);
  assert.match(html, /data-activity-check-ai disabled/);
});

test('renders a tour recall item with Check answer and Claude feedback', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [
        {
          id: 'session-1:tour-1:0',
          question: 'What happens after the third failure?',
          answer: 'It gives up and throws the last error.',
          hint: 'Look at the attempt counter.',
          feedback: { pending: false, text: 'Close, but name the last error.', verdict: 'retry' },
          checked: false,
        },
      ],
    ),
    history,
    view,
  );

  assert.match(html, /data-recall-check-ai/);
  assert.match(html, /Check again/);
  assert.match(html, /Close, but name the last error\./);
  assert.doesNotMatch(html, /data-recall-rate/);
  assert.doesNotMatch(html, /data-recall-reveal/);
  assert.match(html, /class="recall-model" hidden/);
});

test('shows the model answer for a checked tour recall item', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [
        {
          id: 'session-1:tour-1:0',
          question: 'What happens after the third failure?',
          answer: 'It gives up and throws the last error.',
          lastRating: 'got-it',
          checked: true,
        },
      ],
    ),
    history,
    view,
  );

  assert.match(html, /data-rated="true"/);
  assert.doesNotMatch(html, /data-recall-check-ai/);
  assert.match(html, /<div class="recall-model">/);
  assert.match(html, /disabled/);
});

test('shows the explanation and rating for an already answered puzzle', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'gap',
        recallId: 'session-1:tour-1:activity:gap',
        kind: 'cloze',
        prompt: 'Fill the guard.',
        explain: 'The guard returns early.',
        lastRating: 'got-it',
        lastAnswer: '!user',
        checked: true,
        attempts: 1,
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /data-rated="true"/);
  assert.match(html, /data-rating="got-it"/);
  assert.match(html, /Last time: Got it/);
  assert.match(html, /<span class="cloze-blank" data-cloze-blank>!user<\/span>/);
  assert.match(html, /class="activity-explain">/);
  assert.doesNotMatch(html, /class="activity-explain" hidden/);
  assert.match(html, /disabled/);
});

test('marks a missed gap answer inside the fill', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'gap',
        recallId: 'session-1:tour-1:activity:gap',
        kind: 'cloze',
        prompt: 'Fill the guard.',
        explain: 'The guard returns early.',
        lastRating: 'missed',
        lastAnswer: 'user.role',
        checked: true,
        attempts: 2,
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /<span class="cloze-blank wrong" data-cloze-blank>user\.role<\/span>/);
  assert.match(html, /The answer is !user\./);
  assert.match(html, /data-rating="missed"/);
});
