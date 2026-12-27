const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');
const { guidePageHtml } = require('../out/shared/guidePage.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function state(activities, items = [], reward, result = false) {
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
      reward,
      result,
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

test('renders a clause-by-clause SQL builder with keyword definitions', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'sql',
        recallId: 'session-1:tour-1:activity:sql',
        kind: 'sql-build',
        prompt: 'Find each user name and their most recent order date.',
        explain: 'Joining orders picks out each latest order.',
        payload: {
          answer: 'SELECT u.name FROM users u ORDER BY u.name',
          schema: [{ table: 'users', columns: ['id', 'name'] }],
          clauses: [
            { term: 'SELECT', answer: 'u.name', options: ['u.name', 'u.id'] },
            { term: 'FROM', answer: 'users u', options: ['users u', 'orders o'] },
            { term: 'ORDER BY', answer: 'u.name', options: ['u.name', 'u.id'] },
          ],
        },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /data-kind="sql-build"/);
  assert.match(html, /Build the query/);
  assert.match(html, /Clause by clause/);
  assert.match(html, /Free build/);
  assert.match(html, /<ol class="sql-clauses"><\/ol>/);
  assert.match(html, /<div class="sql-step" data-sql-step="0">/);
  assert.match(html, /<div class="sql-step" data-sql-step="1" hidden>/);
  assert.match(html, /<button type="button" class="secondary sql-keyword-choice term" data-sql-keyword="SELECT"/);
  assert.match(html, /<button type="button" class="secondary sql-keyword-choice term" data-sql-keyword="FROM"/);
  assert.match(html, /data-term="SELECT"/);
  assert.match(html, /data-definition="Chooses the columns or values the query returns\."/);
  assert.match(html, /data-sql-template="0"/);
  assert.match(html, /data-sql-term="SELECT"/);
  assert.match(html, /data-sql-term="ORDER BY"/);
  assert.doesNotMatch(html, /sql-clause-input/);
  assert.doesNotMatch(html, /columns to return/);
  assert.match(html, /data-sql-option="u\.name"/);
  assert.match(html, /data-sql-option="u\.id"/);
  assert.match(html, /data-sql-answer="u\.name"/);
  assert.match(html, /class="sql-clause-status"/);
  assert.match(html, /class="sql-free" hidden/);
  assert.match(html, /class="sql-preview"/);
  assert.match(html, /<summary>Tables<\/summary>/);
  assert.match(html, /class="sql-model" hidden/);
  assert.match(html, /class="secondary sql-check-btn" data-activity-check-ai hidden>/);
});

test('renders keyword-only SQL clauses as fixed rows', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'sql-lock',
        recallId: 'session-1:tour-1:activity:sql-lock',
        kind: 'sql-build',
        prompt: 'Lock the pending jobs.',
        explain: 'FOR UPDATE locks the rows.',
        payload: {
          answer: 'SELECT id FROM jobs FOR UPDATE',
          clauses: [
            { term: 'SELECT', answer: 'id', options: ['id'] },
            { term: 'FROM', answer: 'jobs', options: ['jobs'] },
            { term: 'FOR UPDATE' },
          ],
        },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /data-sql-term="FOR UPDATE"/);
  assert.match(html, /data-sql-index="2"/);
  assert.match(html, /<button type="button" class="secondary sql-keyword-choice term" data-sql-keyword="FOR UPDATE"/);
  assert.match(html, /data-sql-step="2" hidden/);
  assert.doesNotMatch(html, /data-sql-clause="FOR UPDATE"/);
  assert.doesNotMatch(html, /No value needed/);
});

test('renders a checked SQL builder as solved locked rows', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'sql-done',
        recallId: 'session-1:tour-1:activity:sql-done',
        kind: 'sql-build',
        prompt: 'Find each user name.',
        explain: 'Select the name from users.',
        checked: true,
        lastRating: 'got-it',
        payload: {
          answer: 'SELECT name FROM users',
          clauses: [
            { term: 'SELECT', answer: 'name', options: ['name', 'id'] },
            { term: 'FROM', answer: 'users', options: ['users', 'orders'] },
          ],
        },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /<li class="sql-clause solved" data-sql-term="SELECT"[^>]*data-sql-answer="name">/);
  assert.match(html, /class="secondary correct" data-sql-option="name" disabled/);
  assert.doesNotMatch(html, /Correct\. Locked in\./);
  assert.doesNotMatch(html, /data-sql-option="id"/);
  assert.doesNotMatch(html, /data-sql-option="orders"/);
  assert.doesNotMatch(html, /sql-clause-input/);
  assert.doesNotMatch(html, /data-sql-step=/);
  assert.doesNotMatch(html, /data-sql-template=/);
  assert.doesNotMatch(html, /sql-check-btn/);
});

test('keeps Check answer for a free-only SQL editor', async () => {
  const html = await renderState(
    markdown,
    state([
      {
        id: 'sql-free',
        recallId: 'session-1:tour-1:activity:sql-free',
        kind: 'sql-build',
        prompt: 'Find each user name.',
        explain: 'Select the name from users.',
        payload: { answer: 'SELECT name FROM users', clauses: [] },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /class="secondary sql-check-btn" data-activity-check-ai>/);
  assert.match(html, /class="sql-free-input activity-input"/);
  assert.doesNotMatch(html, /data-sql-mode=/);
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

  assert.match(html, /class="activity-feedback retry"/);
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

test('links each quiz item back to the tour step where the answer is explained', async () => {
  const html = await renderState(
    markdown,
    state(
      [
        {
          id: 'gap',
          recallId: 'session-1:tour-1:activity:gap',
          kind: 'cloze',
          prompt: 'Fill the guard.',
          explain: 'The guard returns early.',
          step: 2,
          where: 'retry.ts · lines 9–10',
          payload: { code: 'if (___) { return; }', answer: '!user' },
        },
      ],
      [
        {
          id: 'session-1:tour-1:0',
          question: 'What happens after the third failure?',
          answer: 'It gives up and throws the last error.',
          step: 4,
          where: 'retry.ts · lines 12–14',
        },
      ],
    ),
    history,
    view,
  );

  assert.match(html, /data-action="revealStep" data-reveal-step="2"/);
  assert.match(html, /Back to step 3/);
  assert.match(html, /data-action="revealStep" data-reveal-step="4"/);
  assert.match(html, /Back to step 5/);
});

test('omits the step link when a quiz item has no source step', async () => {
  const html = await renderState(
    markdown,
    state(
      [
        {
          id: 'gap',
          recallId: 'session-1:tour-1:activity:gap',
          kind: 'cloze',
          prompt: 'Fill the guard.',
          explain: 'The guard returns early.',
          payload: { code: 'if (___) { return; }', answer: '!user' },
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

  assert.doesNotMatch(html, /data-reveal-step/);
  assert.doesNotMatch(html, /Back to step/);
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

test('shows a happy brain and positive brain cells for a correct answer', async () => {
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
        reward: { points: 3, mood: 'happy', text: 'Locked in.' },
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /class="answer-reward happy"/);
  assert.match(html, /Locked in\./);
  assert.match(html, /\+3 brain cells/);
  assert.doesNotMatch(html, /mc-tear/);
  assert.match(
    html,
    /class="reward-mascot mascot-motion" data-motion="celebrate" data-motion-once="reward:session-1:tour-1:activity:[^"]+"/,
  );
  assert.match(html, /class="mascot-fx fx-sparkle"/);
});

test('shows a sad brain and a retry note without a negative badge for a wrong answer', async () => {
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
        reward: { points: -1, mood: 'sad', text: 'Not quite. Try again.' },
        payload: { code: 'if (___) { return; }', answer: '!user' },
      },
    ]),
    history,
    view,
  );

  assert.match(html, /class="answer-reward sad"/);
  assert.match(html, /Not quite\. Try again\./);
  assert.doesNotMatch(html, /-1 brain cell/);
  assert.doesNotMatch(html, /class="reward-points/);
  assert.match(html, /mc-tear/);
  assert.match(html, /class="reward-mascot mascot-motion" data-motion="droop"/);
});

test('celebrates a completed quiz with the total and badges', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [],
      {
        total: 8,
        quizzes: 1,
        badges: ['first-light'],
        earned: 8,
        correct: 2,
        answered: 2,
        totalItems: 2,
        completed: true,
        skipped: false,
      },
      true,
    ),
    history,
    view,
  );

  assert.match(html, /class="quiz-result complete"/);
  assert.match(html, /Quiz complete/);
  assert.match(html, /You answered all 2 questions/);
  assert.match(html, /earned \+8 brain cells/);
  assert.match(html, /1 quiz finished/);
  assert.match(html, /First Light/);
  assert.match(html, /8 brain cells total/);
  assert.doesNotMatch(html, /Quiz finished/);
  assert.doesNotMatch(html, /class="recall-summary"/);
});

test('uses gentle copy when a completed quiz earns nothing', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [],
      {
        total: -1,
        quizzes: 1,
        badges: [],
        earned: -1,
        correct: 0,
        answered: 2,
        totalItems: 2,
        completed: true,
        skipped: false,
      },
      true,
    ),
    history,
    view,
  );

  assert.match(html, /class="quiz-result complete"/);
  assert.match(html, /Quiz complete/);
  assert.match(html, /The ones you missed are marked, and the next tour starts fresh\./);
  assert.match(html, /0 brain cells total/);
  assert.doesNotMatch(html, /negative/);
  assert.doesNotMatch(html, /-1 brain cell/);
  assert.doesNotMatch(html, /strong pass/);
});

test('shows a skipped quiz without a sad brain or a penalty', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [],
      {
        total: -5,
        quizzes: 0,
        badges: [],
        earned: -5,
        correct: 0,
        answered: 0,
        totalItems: 2,
        completed: false,
        skipped: true,
      },
      true,
    ),
    history,
    view,
  );

  assert.match(html, /class="quiz-result skipped"/);
  assert.match(html, /Quiz skipped/);
  assert.match(html, /You skipped the 2 questions\. Your next tour starts fresh\./);
  assert.match(html, /0 brain cells total/);
  assert.doesNotMatch(html, /-5 brain cells/);
  assert.doesNotMatch(html, /lose motivation/);
  assert.doesNotMatch(html, /mc-tear/);
  assert.doesNotMatch(html, /class="recall-summary"/);
});

test('reserves a points chip and a settings gear in the brand bar', () => {
  const html = guidePageHtml({ cspSource: 'test', mermaidSrc: 'mermaid.js', nonce: 'n' });

  assert.match(html, /class="brand-points" id="brand-points" hidden/);
  assert.match(html, /class="brand-settings" data-action="editProfile"/);
  assert.match(html, /aria-label="Choose topics of interest"/);
});

test('shows an all-time points card on the empty state', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      points: {
        total: 12,
        quizzes: 3,
        badges: ['first-light', 'clean-sweep'],
        week: 14,
      },
    },
    { scope: 'project', sessions: [], otherCount: 0 },
    view,
  );

  assert.match(html, /class="card points-card tier-fresh-mind"/);
  assert.match(html, /Your brain cells/);
  assert.match(html, /12 brain cells/);
  assert.doesNotMatch(html, /\+12 brain cells/);
  assert.match(html, /3 quizzes finished/);
  assert.match(html, /\+14 brain cells in the last 7 days/);
  assert.match(html, /First Light/);
  assert.match(html, /Clean Sweep/);
  assert.doesNotMatch(html, /Topics of interest/);
  assert.doesNotMatch(html, /class="interests/);
});

test('floors a points card that would otherwise show negative values', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      points: {
        total: -4,
        quizzes: 1,
        badges: [],
        week: -3,
      },
    },
    { scope: 'project', sessions: [], otherCount: 0 },
    view,
  );

  assert.match(html, /0 brain cells/);
  assert.doesNotMatch(html, /-4 brain cells/);
  assert.doesNotMatch(html, /-3 brain cells/);
  assert.doesNotMatch(html, /in the last 7 days/);
});

test('offers to skip the quiz until it is complete', async () => {
  const reward = {
    total: 0,
    quizzes: 0,
    badges: [],
    earned: 0,
    correct: 0,
    answered: 0,
    totalItems: 2,
    completed: false,
    skipped: false,
  };

  const fresh = await renderState(markdown, state([], [], reward), history, view);
  assert.match(fresh, /data-action="closeRecall">Back to the tour</);
  assert.match(fresh, /data-action="skipQuiz">Skip quiz</);
  assert.doesNotMatch(fresh, /data-action="showQuizResult"/);
  assert.doesNotMatch(fresh, /End tour/);

  const started = await renderState(markdown, state([], [], { ...reward, answered: 1 }), history, view);
  assert.match(started, /data-action="skipQuiz">Skip quiz</);

  const done = await renderState(
    markdown,
    state([], [], { ...reward, answered: 2, completed: true, total: 8, earned: 8 }),
    history,
    view,
  );
  assert.match(done, /data-action="showQuizResult">Complete Tour</);
  assert.doesNotMatch(done, /data-action="skipQuiz"/);
  assert.doesNotMatch(done, /End tour/);
});

test('shows the completed result on its own page', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [],
      {
        total: 8,
        quizzes: 1,
        badges: ['first-light'],
        earned: 8,
        correct: 2,
        answered: 2,
        totalItems: 2,
        completed: true,
        skipped: false,
      },
      true,
    ),
    history,
    view,
  );

  assert.match(html, /<h2>Your result<\/h2>/);
  assert.match(html, /class="quiz-result complete"/);
  assert.match(html, /data-command="braniac.tour.end">Complete Tour</);
  assert.match(html, /data-action="closeRecall">Back to the tour</);
  assert.doesNotMatch(html, /data-action="showQuizResult"/);
  assert.doesNotMatch(html, /class="recall-item"/);
  assert.doesNotMatch(html, /End tour/);
});

test('shows the skipped result on its own page with tour actions', async () => {
  const html = await renderState(
    markdown,
    state(
      [],
      [],
      {
        total: 0,
        quizzes: 0,
        badges: [],
        earned: -5,
        correct: 0,
        answered: 0,
        totalItems: 2,
        completed: false,
        skipped: true,
      },
      true,
    ),
    history,
    view,
  );

  assert.match(html, /<h2>Your result<\/h2>/);
  assert.match(html, /class="quiz-result skipped"/);
  assert.match(html, /data-action="closeRecall">Back to the tour</);
  assert.match(html, /data-command="braniac.tour.end">End tour</);
  assert.doesNotMatch(html, /data-action="skipQuiz"/);
});

test('keeps the result card off the questions page', async () => {
  const html = await renderState(
    markdown,
    state([], [], {
      total: 0,
      quizzes: 0,
      badges: [],
      earned: 0,
      correct: 0,
      answered: 0,
      totalItems: 2,
      completed: false,
      skipped: false,
    }),
    history,
    view,
  );

  assert.doesNotMatch(html, /class="quiz-result/);
  assert.match(html, /class="recall-summary"/);
});

test('floors the points card at zero before the first quiz', async () => {
  const html = await renderState(
    markdown,
    {
      exchanges: [],
      glossary: [],
      canAsk: false,
      points: { total: -5, quizzes: 0, badges: [], week: -5 },
    },
    { scope: 'project', sessions: [], otherCount: 0 },
    view,
  );

  assert.match(html, /class="card points-card tier-fresh-mind"/);
  assert.match(html, /0 brain cells/);
  assert.doesNotMatch(html, /-5 brain cells/);
  assert.match(html, /Finish a quiz to start your count\./);
  assert.doesNotMatch(html, /0 quizzes finished/);
});
