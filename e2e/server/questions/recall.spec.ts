import { demoTour, expect, PROFILE, test } from '../../support/serverHarness';

const SESSION_DEMO = 'session-demo';
const WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT = 'What happens after the third failed attempt?';
const THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN = 'The policy gives up and the last error is thrown.';
const RETRY_BUDGET = 'retry budget';
const WHY_IS_THE_DELAY_EXPONENTIAL = 'Why is the delay exponential?';
const IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_TO_RECOVER_AS_FAILURES_PILE_UP =
  'It gives the downstream service more room to recover as failures pile up.';
const EXPONENTIAL_BACKOFF = 'exponential backoff';
const WHAT_BREAKS_IF_THE_FINAL_THROW_IS_REMOVED = 'What breaks if the final throw is removed?';
const ERROR_PROPAGATION = 'error propagation';
const NAV_BUTTON_PRIMARY = '.nav button.primary';
const RECALL_ITEM = '.recall-item';
const THIRD_FAILED_ATTEMPT = 'third failed attempt';
const RECALL_ANSWER = '.recall-answer';
const DATA_RECALL_CHECK_AI = '[data-recall-check-ai]';
const SESSIONS_SESSION_DEMO_QUESTION_JSON = 'sessions/session-demo/question.json';
const SESSIONS_SESSION_DEMO_ANSWER_JSON = 'sessions/session-demo/answer.json';
const IT_STOPS_AND_THROWS_THE_LAST_ERROR = 'It stops and throws the last error.';
const ACTIVITY_FEEDBACK = '.activity-feedback';
const RECALL_MODEL = '.recall-model';
const DATA_RATED = 'data-rated';
const IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_AS_FAILURES_PILE_UP =
  'It gives the downstream service more room as failures pile up.';
const THE_CALLER_CANNOT_TELL_THAT_RETRIES_WERE_EXHAUSTED = 'The caller cannot tell that retries were exhausted.';
const DATA_RECALL_COACH = '[data-recall-coach]';
const NO_TOUR_RUNNING = 'No tour running';
const RETRIES_UP_TO_THE_POLICY_LIMIT = 'Retries up to the policy limit';
const IT_THROWS_THE_LAST_ERROR = 'It throws the last error.';
const CARD_STEP_NAV_BUTTON_PRIMARY = '.card.step .nav button.primary';

function recallRating(value: { items?: Record<string, { lastRating?: string }> }, key: string): string | undefined {
  return value?.items?.[key]?.lastRating;
}

test('locks in a tour with recall and records Braniac’s verdict', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    recall: [
      {
        question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
        answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
        hint: 'Look at the attempt counter.',
        concept: RETRY_BUDGET,
        step: 0,
      },
      {
        question: WHY_IS_THE_DELAY_EXPONENTIAL,
        answer: IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_TO_RECOVER_AS_FAILURES_PILE_UP,
        concept: EXPONENTIAL_BACKOFF,
        step: 1,
      },
      {
        question: WHAT_BREAKS_IF_THE_FINAL_THROW_IS_REMOVED,
        answer: 'The caller cannot tell that retries were exhausted, so the failure is swallowed.',
        concept: ERROR_PROPAGATION,
        step: 2,
      },
    ],
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toBeVisible();
  await expect(frame.locator('.recall h2')).toHaveText('What do you remember?');
  await expect(frame.locator(RECALL_ITEM)).toHaveCount(3);
  await expect(frame.locator('.recall-q').first()).toContainText(THIRD_FAILED_ATTEMPT);
  await expect(frame.locator(RECALL_ITEM).first()).toHaveAttribute('data-concept', RETRY_BUDGET);
  await expect(frame.locator('.recall-concept')).toHaveCount(0);

  const first = frame.locator(RECALL_ITEM).first();
  await expect(first.locator('.recall-code pre')).toContainText('maxDelayMs');

  const answerRecall = async (
    item: import('playwright/test').Locator,
    answer: string,
    verdict: 'correct' | 'retry',
    text: string,
  ) => {
    await item.locator(RECALL_ANSWER).fill(answer);
    await item.locator(DATA_RECALL_CHECK_AI).click();
    const question = await files.waitForJson(
      SESSIONS_SESSION_DEMO_QUESTION_JSON,
      (value) => value.activity?.kind === 'recall' && value.activity?.response === answer,
    );
    files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
      id: `answer-${Date.now()}`,
      text,
      activity: { id: question.activity.id, verdict },
      at: Date.now(),
    });
    return question;
  };

  await answerRecall(first, IT_STOPS_AND_THROWS_THE_LAST_ERROR, 'correct', 'Correct: the retry budget ends there.');
  await expect(first.locator(ACTIVITY_FEEDBACK)).toContainText('the retry budget ends there');
  await expect(first.locator(RECALL_MODEL)).toBeVisible();
  await expect(first.locator(RECALL_MODEL)).toContainText('gives up');
  await expect(first).toHaveAttribute(DATA_RATED, 'true');
  await expect(first.locator(RECALL_ANSWER)).toBeDisabled();

  const all = frame.locator(RECALL_ITEM);
  const second = all.nth(1);
  await answerRecall(second, 'It spaces out the attempts.', 'retry', 'Close: say why the gaps grow.');
  await expect(second.locator(ACTIVITY_FEEDBACK)).toContainText('say why the gaps grow');
  await expect(second.locator(DATA_RECALL_CHECK_AI)).toHaveText('Check again');
  await expect(second.locator(RECALL_MODEL)).toBeHidden();
  await expect(second.locator(RECALL_ANSWER)).toBeEnabled();

  await answerRecall(second, IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_AS_FAILURES_PILE_UP, 'correct', 'That is it.');
  await expect(second).toHaveAttribute(DATA_RATED, 'true');
  await expect(second.locator(RECALL_MODEL)).toBeVisible();

  await answerRecall(
    all.nth(2),
    THE_CALLER_CANNOT_TELL_THAT_RETRIES_WERE_EXHAUSTED,
    'correct',
    'Correct: the failure would be swallowed.',
  );

  await expect(frame.locator('.recall-summary')).toContainText('2 solid, 1 to revisit');
  await expect(frame.locator('[data-action="showQuizResult"]')).toHaveText('Complete Tour');
  await expect(frame.locator(DATA_RECALL_COACH)).toBeVisible();

  await frame.locator(DATA_RECALL_COACH).click();
  const question = await files.waitForJson(SESSIONS_SESSION_DEMO_QUESTION_JSON, (value) => Array.isArray(value.recall));
  expect(question.recall).toHaveLength(3);
  expect(question.recall[0]).toMatchObject({ rating: 'got-it' });
  expect(question.recall[1]).toMatchObject({ rating: 'shaky' });
  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: 'answer-review',
    text: 'You had the retry budget right; revisit why the delay doubles.',
    at: Date.now(),
  });
  await expect(frame.locator('.recall-coach')).toContainText('revisit why the delay doubles');

  const learning = await files.waitForJson(
    'learning.json',
    (value) =>
      recallRating(value, `session-demo:${tour.id}:0`) === 'got-it' &&
      recallRating(value, `session-demo:${tour.id}:1`) === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:0`]).toMatchObject({
    question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
    answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
    concept: RETRY_BUDGET,
    attempts: 1,
    lastRating: 'got-it',
    lastAnswer: IT_STOPS_AND_THROWS_THE_LAST_ERROR,
  });
  expect(learning.items[`session-demo:${tour.id}:0`].attempts).toBe(1);
  expect(learning.items[`session-demo:${tour.id}:1`]).toMatchObject({
    attempts: 1,
    lastRating: 'shaky',
    lastAnswer: IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_AS_FAILURES_PILE_UP,
  });

  await frame.locator('[data-action="closeRecall"]').click();
  await expect(frame.locator('.recall')).toHaveCount(0);
  await expect(frame.locator('.card.step')).toBeVisible();
});

test('skips the quiz when the profile turns it off', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: false, questions: 3 } });
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    recall: [
      {
        question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
        answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
        step: 0,
      },
    ],
  });

  const session = await launch();
  const frame = await session.startTour(SESSION_DEMO, tour);
  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toHaveCount(0);
  await expect(frame.locator('.empty h2')).toHaveText(NO_TOUR_RUNNING);
});

test('shows steps without the self-check prompt and keeps recall in authored order', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    recall: [
      {
        question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
        answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
        concept: RETRY_BUDGET,
        step: 0,
      },
      {
        question: WHY_IS_THE_DELAY_EXPONENTIAL,
        answer: IT_GIVES_THE_DOWNSTREAM_SERVICE_MORE_ROOM_TO_RECOVER_AS_FAILURES_PILE_UP,
        concept: EXPONENTIAL_BACKOFF,
        step: 1,
      },
      {
        question: WHAT_BREAKS_IF_THE_FINAL_THROW_IS_REMOVED,
        answer: THE_CALLER_CANNOT_TELL_THAT_RETRIES_WERE_EXHAUSTED,
        concept: ERROR_PROPAGATION,
        step: 2,
      },
    ],
  });
  tour.steps[0] = {
    ...tour.steps[0],
    remember: [RETRIES_UP_TO_THE_POLICY_LIMIT, 'Throws the last error'],
  };
  const frame = await session.startTour(SESSION_DEMO, tour);

  await expect(frame.locator('.remember')).toContainText('What to remember');
  await expect(frame.locator('.remember')).toContainText(RETRIES_UP_TO_THE_POLICY_LIMIT);
  await expect(frame.locator('.step-ack')).toHaveCount(0);
  await expect(frame.locator('[data-step-check]')).toHaveCount(0);
  await expect(frame.locator('.step-check')).toHaveCount(0);

  const finish = frame.locator(NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall-q').first()).toContainText(WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT);
  await expect(frame.locator('.recall-q').nth(1)).toContainText(WHY_IS_THE_DELAY_EXPONENTIAL);
  await expect(frame.locator('.recall-q').nth(2)).toContainText(WHAT_BREAKS_IF_THE_FINAL_THROW_IS_REMOVED);
});

test('answers a quick check during the tour and carries it into the quiz', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    recall: [
      {
        question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
        answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
        why: 'Error budgets come up in every resilient API.',
        step: 0,
      },
      {
        question: WHY_IS_THE_DELAY_EXPONENTIAL,
        answer: 'It gives the downstream service more room to recover.',
        step: 1,
      },
    ],
  });
  const frame = await session.startTour(SESSION_DEMO, tour);

  const quick = frame.locator('.quick-check');
  await expect(quick).toHaveCount(1);
  await expect(quick.locator('summary')).toHaveText('Quick check · try it now or in the quiz');
  await quick.locator('summary').click();
  await expect(quick.locator('.recall-why')).toContainText('Error budgets come up');
  await quick.locator(RECALL_ANSWER).fill(IT_THROWS_THE_LAST_ERROR);
  await quick.locator(DATA_RECALL_CHECK_AI).click();
  const question = await files.waitForJson(
    SESSIONS_SESSION_DEMO_QUESTION_JSON,
    (value) => value.activity?.kind === 'recall' && value.activity?.response === IT_THROWS_THE_LAST_ERROR,
  );
  files.json(SESSIONS_SESSION_DEMO_ANSWER_JSON, {
    id: `answer-${Date.now()}`,
    text: 'Correct: the budget ends there.',
    activity: { id: question.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(quick.locator('summary')).toHaveText('Quick check · locked in');
  await expect(quick.locator(RECALL_ITEM)).toHaveAttribute(DATA_RATED, 'true');

  const finish = frame.locator(CARD_STEP_NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator(RECALL_ITEM)).toHaveCount(2);
  const first = frame.locator(RECALL_ITEM).first();
  await expect(first.locator('.recall-q')).toContainText(THIRD_FAILED_ATTEMPT);
  await expect(first).toContainText('Answered during the tour');
  await expect(first).toHaveAttribute(DATA_RATED, 'true');
});

test('skips the quiz at no cost and ends the tour', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, SESSION_DEMO, {
    recall: [
      {
        question: WHAT_HAPPENS_AFTER_THE_THIRD_FAILED_ATTEMPT,
        answer: THE_POLICY_GIVES_UP_AND_THE_LAST_ERROR_IS_THROWN,
        step: 0,
      },
    ],
  });
  const frame = await session.startTour(SESSION_DEMO, tour);
  const finish = frame.locator(CARD_STEP_NAV_BUTTON_PRIMARY);
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await frame.locator('[data-action="skipQuiz"]').click();
  await expect(frame.locator('.quiz-result.skipped')).toContainText('Quiz skipped');
  await expect(frame.locator('.quiz-result .mc-tear')).toHaveCount(0);
  await frame.locator('.recall .nav [data-command="braniac.tour.end"]').click();
  await expect(frame.locator('.empty h2')).toHaveText(NO_TOUR_RUNNING);
});
