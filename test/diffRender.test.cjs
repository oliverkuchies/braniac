const assert = require('node:assert/strict');
const test = require('node:test');
const { renderState } = require('../out/shared/guideHtml.js');

const markdown = async (text) => `<p>${text}</p>`;
const history = { scope: 'project', sessions: [], otherCount: 0 };
const view = { profile: undefined, isOnboarding: false, isEditing: false };

function state(current) {
  return {
    exchanges: [],
    glossary: [],
    canAsk: false,
    tour: {
      sessionId: 'session',
      id: 'tour',
      isReplay: false,
      createdAt: 0,
      title: 'A diff',
      index: 0,
      total: 1,
      sections: [],
      steps: [{ title: 'Changed block', where: 'upload.ts · line 1' }],
      current: {
        title: 'Changed block',
        where: 'upload.ts · line 1',
        what: 'The block that changed.',
        code: 'const retries = 3',
        language: 'typescript',
        ...current,
      },
    },
  };
}

test('renders a step diff with added, removed and context lines', async () => {
  const html = await renderState(
    markdown,
    state({
      diff: [
        { kind: 'context', text: 'const retries = 3' },
        { kind: 'del', text: 'return retries' },
        { kind: 'add', text: 'return retries + 1' },
        { kind: 'gap', text: '' },
      ],
    }),
    history,
    view,
  );

  assert.match(html, /<summary>Changes<\/summary>/);
  assert.match(html, /class="diff-line context"><span class="sign"> <\/span>/);
  assert.match(html, /class="diff-line del"><span class="sign">-<\/span><span class="text">return retries<\/span>/);
  assert.match(html, /class="diff-line add"><span class="sign">\+<\/span><span class="text">return retries \+ 1<\/span>/);
  assert.match(html, /class="diff-line gap"/);
});

test('escapes code shown in a diff', async () => {
  const html = await renderState(
    markdown,
    state({ diff: [{ kind: 'add', text: 'const label = "<b>unsafe</b>"' }] }),
    history,
    view,
  );

  assert.match(html, /&lt;b&gt;unsafe&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>unsafe<\/b>/);
});

test('falls back to the plain code block when a step has no diff', async () => {
  const html = await renderState(markdown, state(), history, view);

  assert.doesNotMatch(html, /diff-view/);
  assert.match(html, /<details class="code" open>/);
  assert.match(html, /<summary>Code<\/summary>/);
});
