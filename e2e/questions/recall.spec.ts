import { PROFILE, demoTour, expect, test } from '../support/harness';

test('locks in a tour with recall and records Braniac’s verdict', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        hint: 'Look at the attempt counter.',
        concept: 'retry budget',
        step: 0,
      },
      {
        question: 'Why is the delay exponential?',
        answer: 'It gives the downstream service more room to recover as failures pile up.',
        concept: 'exponential backoff',
        step: 1,
      },
      {
        question: 'What breaks if the final throw is removed?',
        answer: 'The caller cannot tell that retries were exhausted, so the failure is swallowed.',
        concept: 'error propagation',
        step: 2,
      },
    ],
  });
  const frame = await session.startTour('session-demo', tour);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toBeVisible();
  await expect(frame.locator('.recall h2')).toHaveText('What do you remember?');
  await expect(frame.locator('.recall-item')).toHaveCount(3);
  await expect(frame.locator('.recall-q').first()).toContainText('third failed attempt');
  await expect(frame.locator('.recall-item').first()).toHaveAttribute('data-concept', 'retry budget');
  await expect(frame.locator('.recall-concept')).toHaveCount(0);

  const first = frame.locator('.recall-item').first();
  await expect(first.locator('.recall-code pre')).toContainText('maxDelayMs');

  const answerRecall = async (
    item: import('playwright/test').Locator,
    answer: string,
    verdict: 'correct' | 'retry',
    text: string,
  ) => {
    await item.locator('.recall-answer').fill(answer);
    await item.locator('[data-recall-check-ai]').click();
    const question = await files.waitForJson(
      'sessions/session-demo/question.json',
      (value) => value.activity?.kind === 'recall' && value.activity?.response === answer,
    );
    files.json('sessions/session-demo/answer.json', {
      id: `answer-${Date.now()}`,
      text,
      activity: { id: question.activity.id, verdict },
      at: Date.now(),
    });
    return question;
  };

  await answerRecall(first, 'It stops and throws the last error.', 'correct', 'Correct: the retry budget ends there.');
  await expect(first.locator('.activity-feedback')).toContainText('the retry budget ends there');
  await expect(first.locator('.recall-model')).toBeVisible();
  await expect(first.locator('.recall-model')).toContainText('gives up');
  await expect(first).toHaveAttribute('data-rated', 'true');
  await expect(first.locator('.recall-answer')).toBeDisabled();

  const all = frame.locator('.recall-item');
  const second = all.nth(1);
  await answerRecall(second, 'It spaces out the attempts.', 'retry', 'Close: say why the gaps grow.');
  await expect(second.locator('.activity-feedback')).toContainText('say why the gaps grow');
  await expect(second.locator('[data-recall-check-ai]')).toHaveText('Check again');
  await expect(second.locator('.recall-model')).toBeHidden();
  await expect(second.locator('.recall-answer')).toBeEnabled();

  await answerRecall(
    second,
    'It gives the downstream service more room as failures pile up.',
    'correct',
    'That is it.',
  );
  await expect(second).toHaveAttribute('data-rated', 'true');
  await expect(second.locator('.recall-model')).toBeVisible();

  await answerRecall(
    all.nth(2),
    'The caller cannot tell that retries were exhausted.',
    'correct',
    'Correct: the failure would be swallowed.',
  );

  await expect(frame.locator('.recall-summary')).toContainText('2 solid, 1 to revisit');
  await expect(frame.locator('[data-action="showQuizResult"]')).toHaveText('Complete Tour');
  await expect(frame.locator('[data-recall-coach]')).toBeVisible();

  await frame.locator('[data-recall-coach]').click();
  const question = await files.waitForJson('sessions/session-demo/question.json', (value) => Array.isArray(value.recall));
  expect(question.recall).toHaveLength(3);
  expect(question.recall[0]).toMatchObject({ rating: 'got-it' });
  expect(question.recall[1]).toMatchObject({ rating: 'shaky' });
  files.json('sessions/session-demo/answer.json', {
    id: 'answer-review',
    text: 'You had the retry budget right; revisit why the delay doubles.',
    at: Date.now(),
  });
  await expect(frame.locator('.recall-coach')).toContainText('revisit why the delay doubles');

  const learning = await files.waitForJson(
    'learning.json',
    (value) =>
      value.items?.[`session-demo:${tour.id}:0`]?.lastRating === 'got-it' &&
      value.items?.[`session-demo:${tour.id}:1`]?.lastRating === 'shaky',
  );
  expect(learning.items[`session-demo:${tour.id}:0`]).toMatchObject({
    question: 'What happens after the third failed attempt?',
    answer: 'The policy gives up and the last error is thrown.',
    concept: 'retry budget',
    attempts: 1,
    lastRating: 'got-it',
    lastAnswer: 'It stops and throws the last error.',
  });
  expect(learning.items[`session-demo:${tour.id}:0`].attempts).toBe(1);
  expect(learning.items[`session-demo:${tour.id}:1`]).toMatchObject({
    attempts: 1,
    lastRating: 'shaky',
    lastAnswer: 'It gives the downstream service more room as failures pile up.',
  });

  await frame.locator('[data-action="closeRecall"]').click();
  await expect(frame.locator('.recall')).toHaveCount(0);
  await expect(frame.locator('.card.step')).toBeVisible();
});

test('skips the quiz when the profile turns it off', async ({ files, launch }) => {
  files.writeProfile({ ...PROFILE, quiz: { enabled: false, questions: 3 } });
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        step: 0,
      },
    ],
  });

  const session = await launch();
  const frame = await session.startTour('session-demo', tour);
  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall')).toHaveCount(0);
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
});

test('shows steps without the self-check prompt and keeps recall in authored order', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        concept: 'retry budget',
        step: 0,
      },
      {
        question: 'Why is the delay exponential?',
        answer: 'It gives the downstream service more room to recover as failures pile up.',
        concept: 'exponential backoff',
        step: 1,
      },
      {
        question: 'What breaks if the final throw is removed?',
        answer: 'The caller cannot tell that retries were exhausted.',
        concept: 'error propagation',
        step: 2,
      },
    ],
  });
  tour.steps[0] = {
    ...tour.steps[0],
    remember: ['Retries up to the policy limit', 'Throws the last error'],
  };
  const frame = await session.startTour('session-demo', tour);

  await expect(frame.locator('.remember')).toContainText('What to remember');
  await expect(frame.locator('.remember')).toContainText('Retries up to the policy limit');
  await expect(frame.locator('.step-ack')).toHaveCount(0);
  await expect(frame.locator('[data-step-check]')).toHaveCount(0);
  await expect(frame.locator('.step-check')).toHaveCount(0);

  const finish = frame.locator('.nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall-q').first()).toContainText('What happens after the third failed attempt?');
  await expect(frame.locator('.recall-q').nth(1)).toContainText('Why is the delay exponential?');
  await expect(frame.locator('.recall-q').nth(2)).toContainText('What breaks if the final throw is removed?');
});

test('answers a quick check during the tour and carries it into the quiz', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        why: 'Error budgets come up in every resilient API.',
        step: 0,
      },
      {
        question: 'Why is the delay exponential?',
        answer: 'It gives the downstream service more room to recover.',
        step: 1,
      },
    ],
  });
  const frame = await session.startTour('session-demo', tour);

  const quick = frame.locator('.quick-check');
  await expect(quick).toHaveCount(1);
  await expect(quick.locator('summary')).toHaveText('Quick check · try it now or in the quiz');
  await quick.locator('summary').click();
  await expect(quick.locator('.recall-why')).toContainText('Error budgets come up');
  await quick.locator('.recall-answer').fill('It throws the last error.');
  await quick.locator('[data-recall-check-ai]').click();
  const question = await files.waitForJson(
    'sessions/session-demo/question.json',
    (value) => value.activity?.kind === 'recall' && value.activity?.response === 'It throws the last error.',
  );
  files.json('sessions/session-demo/answer.json', {
    id: `answer-${Date.now()}`,
    text: 'Correct: the budget ends there.',
    activity: { id: question.activity.id, verdict: 'correct' },
    at: Date.now(),
  });
  await expect(quick.locator('summary')).toHaveText('Quick check · locked in');
  await expect(quick.locator('.recall-item')).toHaveAttribute('data-rated', 'true');

  const finish = frame.locator('.card.step .nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await expect(frame.locator('.recall-item')).toHaveCount(2);
  const first = frame.locator('.recall-item').first();
  await expect(first.locator('.recall-q')).toContainText('third failed attempt');
  await expect(first).toContainText('Answered during the tour');
  await expect(first).toHaveAttribute('data-rated', 'true');
});

test('skips the quiz at no cost and ends the tour', async ({ files, launch }) => {
  files.writeProfile();
  const session = await launch();
  const tour = demoTour(files.paths.workspace, 'session-demo', {
    recall: [
      {
        question: 'What happens after the third failed attempt?',
        answer: 'The policy gives up and the last error is thrown.',
        step: 0,
      },
    ],
  });
  const frame = await session.startTour('session-demo', tour);
  const finish = frame.locator('.card.step .nav button.primary');
  for (let i = 0; i < tour.steps.length; i++) {
    await finish.click();
  }

  await frame.locator('[data-action="skipQuiz"]').click();
  await expect(frame.locator('.quiz-result.skipped')).toContainText('Quiz skipped');
  await expect(frame.locator('.quiz-result .mc-tear')).toHaveCount(0);
  await frame.locator('.recall .nav [data-command="braniac.tour.end"]').click();
  await expect(frame.locator('.empty h2')).toHaveText('No tour running');
});
