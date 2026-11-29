const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function exchange(overrides) {
  return { isPending: false, isStale: false, ...overrides };
}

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
