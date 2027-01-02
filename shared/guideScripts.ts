import { SQL_LANGUAGES, SQL_TERMS } from './sqlTerms';

export const MERMAID_SETUP = `
  const diagramCache = new Map();
  let diagramCount = 0;
  function diagramTheme() {
    const classes = document.body.classList;
    return classes.contains('vscode-light') || classes.contains('vscode-high-contrast-light') ? 'default' : 'dark';
  }
  let isDiagramReady = false;
  let diagramThemeName = null;
  function setUpDiagrams() {
    const theme = diagramTheme();
    if (isDiagramReady && diagramThemeName === theme) {
      return true;
    }
    if (!window.mermaid) {
      return false;
    }
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme,
      fontFamily: getComputedStyle(document.body).fontFamily,
    });
    isDiagramReady = true;
    diagramThemeName = theme;
    return true;
  }
  function resetDiagrams(root) {
    for (const block of root.querySelectorAll('.mermaid-block')) {
      block.querySelector('.mermaid-view')?.remove();
      block.querySelector('.mermaid-error')?.remove();
      block.classList.remove('rendered', 'failed');
      delete block.dataset.done;
    }
  }
  async function renderDiagrams(root) {
    for (const block of root.querySelectorAll('.mermaid-block:not([data-done])')) {
      block.dataset.done = '1';
      const source = block.querySelector('.mermaid-source').textContent;
      const key = diagramTheme() + '\\n' + source;
      const id = 'braniac-diagram-' + ++diagramCount;
      try {
        let svg = diagramCache.get(key);
        if (!svg) {
          if (!setUpDiagrams()) {
            throw new Error('the diagram library did not load');
          }
          svg = (await window.mermaid.render(id, source)).svg;
          diagramCache.set(key, svg);
        }
        const view = document.createElement('div');
        view.className = 'mermaid-view';
        view.title = 'Click to open larger';
        view.innerHTML = svg;
        block.prepend(view);
        block.classList.add('rendered');
      } catch (error) {
        document.getElementById('d' + id)?.remove();
        const note = document.createElement('div');
        note.className = 'mermaid-error';
        note.textContent = 'Could not draw this diagram: ' + String((error && error.message) || error).split('\\n')[0];
        block.append(note);
        block.classList.add('failed');
      }
    }
  }
`;

export const GLOSSARY_SETUP = `
  const tooltip = document.getElementById('term-tooltip');
  let glossary = [];

  function escapeRegex(value) {
    return value.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
  }

  function applyGlossary(root) {
    if (!glossary.length) {
      return;
    }
    const definitions = new Map(glossary.map((entry) => [entry.term.toLowerCase(), entry]));
    const terms = [...definitions.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
    const edge = '[\\p{L}\\p{N}_-]';
    const pattern = new RegExp('(^|(?!' + edge + ').)(' + terms.join('|') + ')((?:e?s)?)(?!' + edge + ')', 'giu');
    const skip = 'code, pre, a, button, summary, h1, h2, h3, h4, .mermaid-block, .term';
    for (const block of root.querySelectorAll('.md, .question')) {
      const seen = new Set();
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => (node.parentElement.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      const nodes = [];
      while (walker.nextNode()) {
        nodes.push(walker.currentNode);
      }
      for (const node of nodes) {
        const text = node.nodeValue;
        const fragment = document.createDocumentFragment();
        let last = 0;
        let isChanged = false;
        pattern.lastIndex = 0;
        let match;
        while ((match = pattern.exec(text))) {
          const key = match[2].toLowerCase();
          if (seen.has(key) || !definitions.has(key)) {
            continue;
          }
          seen.add(key);
          const start = match.index + match[1].length;
          const word = match[2] + match[3];
          fragment.append(text.slice(last, start));
          const term = document.createElement('span');
          term.className = 'term';
          term.tabIndex = 0;
          term.dataset.term = definitions.get(key).term;
          term.dataset.definition = definitions.get(key).definition;
          term.textContent = word;
          fragment.append(term);
          last = start + word.length;
          isChanged = true;
        }
        if (isChanged) {
          fragment.append(text.slice(last));
          node.replaceWith(fragment);
        }
      }
    }
  }

  function showTooltip(term) {
    tooltip.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = term.dataset.term;
    const body = document.createElement('div');
    body.textContent = term.dataset.definition;
    tooltip.append(title, body);
    tooltip.hidden = false;
    const rect = term.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - tooltip.offsetWidth - 8));
    const below = rect.bottom + 6;
    const top = below + tooltip.offsetHeight > window.innerHeight - 8 ? rect.top - tooltip.offsetHeight - 6 : below;
    tooltip.style.left = left + 'px';
    tooltip.style.top = Math.max(8, top) + 'px';
  }

  function hideTooltip() {
    tooltip.hidden = true;
  }

  document.addEventListener('mouseover', (event) => {
    const term = event.target.closest('.term');
    if (term) {
      showTooltip(term);
    }
  });
  document.addEventListener('mouseout', (event) => {
    if (event.target.closest('.term')) {
      hideTooltip();
    }
  });
  document.addEventListener('focusin', (event) => {
    const term = event.target.closest('.term');
    term ? showTooltip(term) : hideTooltip();
  });
  document.addEventListener('focusout', hideTooltip);
  document.addEventListener('scroll', hideTooltip, true);
`;

export const SQL_SETUP = `
  const sqlLanguages = ${JSON.stringify(SQL_LANGUAGES)};
  const sqlTerms = ${JSON.stringify(SQL_TERMS)};
  const sqlByName = new Map(sqlTerms.map((entry) => [entry.term.toLowerCase(), entry]));
  const sqlNotEdge = '[^\\\\p{L}\\\\p{N}_-]';
  const sqlPattern = new RegExp(
    '(^|' + sqlNotEdge + ')(' + sqlTerms.map((entry) => escapeRegex(entry.term)).join('|') + ')(?=' + sqlNotEdge + '|$)',
    'giu',
  );

  function isSqlBlock(code) {
    for (const name of code.classList) {
      if (name.startsWith('language-') && sqlLanguages.includes(name.slice('language-'.length).toLowerCase())) {
        return true;
      }
    }
    return false;
  }

  function findSqlMatches(text) {
    const matches = [];
    const seen = new Set();
    sqlPattern.lastIndex = 0;
    let match;
    while ((match = sqlPattern.exec(text)) !== null) {
      const entry = sqlByName.get(match[2].toLowerCase());
      if (!entry) {
        continue;
      }
      const key = entry.term.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const start = match.index + match[1].length;
      matches.push({ start: start, end: start + match[2].length, text: match[2], entry: entry });
    }
    return matches;
  }

  function annotateSql(element, skipSelector) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const parts = [];
    let text = '';
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      const skip = Boolean(parent && parent.closest(skipSelector));
      parts.push({ node: node, start: text.length, end: text.length + node.nodeValue.length, skip: skip });
      text += node.nodeValue;
    }
    const ranges = [];
    for (const match of findSqlMatches(text)) {
      let blocked = false;
      for (const part of parts) {
        if (part.skip && part.start < match.end && part.end > match.start) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        ranges.push(match);
      }
    }
    ranges.sort((a, b) => b.start - a.start);
    for (const range of ranges) {
      for (const part of parts) {
        if (part.skip) {
          continue;
        }
        const from = Math.max(range.start, part.start);
        const to = Math.min(range.end, part.end);
        if (from >= to) {
          continue;
        }
        const node = part.node;
        const localFrom = from - part.start;
        const localTo = to - part.start;
        if (localTo < node.nodeValue.length) {
          node.splitText(localTo);
        }
        const target = localFrom > 0 ? node.splitText(localFrom) : node;
        if (target.nodeValue.trim() === '') {
          continue;
        }
        const term = document.createElement('span');
        term.className = 'term sql-term';
        term.tabIndex = 0;
        term.dataset.term = range.entry.term;
        term.dataset.definition = range.entry.definition;
        term.textContent = target.nodeValue;
        target.replaceWith(term);
      }
    }
  }

  function applySqlDefinitions(root) {
    for (const block of root.querySelectorAll('pre code')) {
      if (isSqlBlock(block)) {
        annotateSql(block, '.term, .hljs-comment, .hljs-quote, .hljs-string, .hljs-regexp');
      }
    }
    for (const code of root.querySelectorAll(':not(pre) > code.language-sql')) {
      annotateSql(code, '.term');
    }
  }
`;

export const GUIDE_CLIENT_SCRIPT = `
  const vscode = acquireVsCodeApi();
  const content = document.getElementById('content');
  const openState = new Map();
  const ratedRecall = new Map();
  const askBar = document.getElementById('ask-bar');
  const askInput = document.getElementById('ask-input');
  const askSubmit = document.getElementById('ask-submit');

  function setCanAsk(canAsk, context) {
    document.body.classList.toggle('has-ask', canAsk);
    askBar.hidden = !canAsk;
    askInput.disabled = !canAsk;
    askSubmit.disabled = !canAsk;
    if (typeof context === 'string' && context) {
      askInput.title = context;
    }
  }

  askBar.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = askInput.value.trim();
    if (!text) {
      return;
    }
    vscode.postMessage({ type: 'question', text });
    askInput.value = '';
  });

  document.addEventListener('toggle', (event) => {
    const details = event.target;
    if (details instanceof HTMLDetailsElement && details.dataset.key) {
      openState.set(details.dataset.key, details.open);
    }
  }, true);

  document.addEventListener('input', (event) => {
    const field = event.target.closest('[data-draft-key]');
    if (field) {
      saveDraft(field);
    }
  }, true);

  document.addEventListener('change', (event) => {
    const field = event.target.closest('[data-draft-key]');
    if (field) {
      saveDraft(field);
    }
  }, true);

  function restoreOpenState(root) {
    for (const details of root.querySelectorAll('details[data-key]')) {
      if (openState.has(details.dataset.key)) {
        details.open = openState.get(details.dataset.key);
      }
    }
  }

  const draftAnswers = new Map();
  const draftOrder = new Map();
  const activityTries = new Map();
  const sqlProgress = new Map();

  function bumpTries(item) {
    const tries = (activityTries.get(item.dataset.recallId) || 0) + 1;
    activityTries.set(item.dataset.recallId, tries);
    item.dataset.tries = String(tries);
    return tries;
  }

  function saveDraft(el) {
    if (el && el.dataset && el.dataset.draftKey) {
      draftAnswers.set(el.dataset.draftKey, el.value);
      if (el.isConnected === false) {
        for (const current of document.querySelectorAll('[data-draft-key]')) {
          if (current.dataset.draftKey === el.dataset.draftKey) {
            current.value = el.value;
          }
        }
      }
    }
  }

  function normalizeAnswer(value) {
    return String(value || '').trim().toLowerCase()
      .replace(/\u0060/g, '')
      .replace(/n\^2/g, 'n²')
      .replace(/n\^3/g, 'n³')
      .replace(/2\^n/g, '2ⁿ')
      .replace(/\s+/g, ' ');
  }

  function saveOrder(list) {
    if (!list) return;
    const item = list.closest('.activity-item');
    if (!item) return;
    const ids = [...list.querySelectorAll('.order-item')].map((li) => li.dataset.nodeId);
    draftOrder.set(item.dataset.recallId, ids);
  }

  function clearWrong(list) {
    if (!list) return;
    for (const li of list.querySelectorAll('.order-item')) li.classList.remove('wrong');
  }

  function updateOrderButtons(list) {
    if (!list) return;
    const item = list.closest('.activity-item');
    const locked = item && item.dataset.rated === 'true';
    const items = [...list.querySelectorAll('.order-item')];
    items.forEach((li, index) => {
      const up = li.querySelector('[data-order-up]');
      const down = li.querySelector('[data-order-down]');
      if (up) up.disabled = locked || index === 0;
      if (down) down.disabled = locked || index === items.length - 1;
    });
  }

  function restoreOrder(item) {
    const list = item.querySelector('.order-list');
    if (!list) return;
    const saved = draftOrder.get(item.dataset.recallId);
    if (saved) {
      const byId = new Map([...list.querySelectorAll('.order-item')].map((li) => [li.dataset.nodeId, li]));
      for (const id of saved) {
        const li = byId.get(id);
        if (li) list.append(li);
      }
    }
    updateOrderButtons(list);
  }

  function assembleSql(item) {
    const lines = [];
    let hasValue = false;
    for (const row of item.querySelectorAll('.sql-clause')) {
      const term = row.dataset.sqlTerm || '';
      const solved = row.classList.contains('solved');
      const value = solved ? row.dataset.sqlAnswer || '' : row.dataset.sqlValue || '';
      if (!value && !solved) {
        continue;
      }
      hasValue = true;
      if (value) {
        lines.push(term + ' ' + value);
      } else {
        lines.push(term);
      }
    }
    return hasValue ? lines.join('\\n') : '';
  }

  function sqlAnswer(item) {
    const free = item.querySelector('.sql-free');
    if (free && !free.hidden) {
      const input = free.querySelector('.sql-free-input');
      if (input) return input.value.trim();
    }
    return assembleSql(item);
  }

  function activityAnswer(item) {
    if (item.dataset.kind === 'order-flow') {
      return [...item.querySelectorAll('.order-item')].map((li) => li.dataset.nodeId).join(',');
    }
    if (item.dataset.kind === 'cost-check') {
      const time = item.querySelector('[data-cost="time"]');
      const space = item.querySelector('[data-cost="space"]');
      return (time ? time.value : '') + ' / ' + (space ? space.value : '');
    }
    if (item.dataset.kind === 'sql-build') {
      return sqlAnswer(item);
    }
    const field = item.querySelector('.activity-input');
    if (item.dataset.given) return item.dataset.given;
    return field ? field.value : '';
  }

  function lockAnswers(item) {
    for (const el of item.querySelectorAll('button, input, select, textarea')) {
      if (!el.classList.contains('recall-step')) el.disabled = true;
    }
  }

  function sqlRefreshPreview(item) {
    const preview = item.querySelector('.sql-preview');
    if (!preview) {
      return;
    }
    const code = preview.querySelector('code');
    const text = assembleSql(item);
    if (text) {
      preview.classList.remove('sql-empty');
      code.textContent = text;
    } else {
      preview.classList.add('sql-empty');
      code.textContent = 'Your query builds here…';
    }
    applySqlDefinitions(item);
  }

  function sqlClauseCount(item) {
    return item.querySelectorAll('template[data-sql-template]').length;
  }

  function sqlTemplateRow(item, index) {
    const template = item.querySelector('template[data-sql-template="' + index + '"]');
    if (!template) {
      return undefined;
    }
    return template.content.querySelector('.sql-clause');
  }

  function sqlClauseTerm(item, index) {
    const row = sqlTemplateRow(item, index);
    if (!row) {
      return '';
    }
    return row.dataset.sqlTerm || '';
  }

  function sqlStateFor(item) {
    const id = item.dataset.recallId || '';
    let state = sqlProgress.get(id);
    if (!state) {
      state = { step: 0, keyword: '', value: '', mode: 'clauses' };
      sqlProgress.set(id, state);
    }
    return state;
  }

  function sqlSetRowValue(row, value, solved) {
    const answer = row.dataset.sqlAnswer || '';
    row.dataset.sqlValue = solved ? answer : value;
    const status = row.querySelector('.sql-clause-status');
    for (const button of row.querySelectorAll('[data-sql-option]')) {
      const option = button.dataset.sqlOption || '';
      const selected = option === value;
      const correct = solved && option === answer;
      button.classList.toggle('wrong', !solved && selected);
      button.classList.toggle('correct', correct);
      if (solved) {
        button.disabled = true;
        button.hidden = option !== answer;
      }
    }
    row.classList.toggle('solved', solved);
    row.classList.toggle('wrong', !solved && Boolean(value));
    if (!status) {
      return;
    }
    if (solved) {
      status.textContent = '';
      return;
    }
    if (value) {
      status.textContent = 'Not quite. Try another value.';
      return;
    }
    status.textContent = 'Keyword correct. Pick the value.';
  }

  function sqlAppendRow(item, index) {
    const template = item.querySelector('template[data-sql-template="' + index + '"]');
    const list = item.querySelector('.sql-clauses');
    if (!template || !list) {
      return undefined;
    }
    const fragment = template.content.cloneNode(true);
    const row = fragment.querySelector('.sql-clause');
    if (!row) {
      return undefined;
    }
    list.append(row);
    return row;
  }

  function sqlShowStep(item, step) {
    for (const el of item.querySelectorAll('.sql-step')) {
      const active = Number(el.dataset.sqlStep) === step;
      el.hidden = !active;
      const status = el.querySelector('.sql-keyword-status');
      if (status) status.textContent = '';
      for (const button of el.querySelectorAll('[data-sql-keyword]')) {
        button.classList.remove('wrong');
      }
    }
  }

  function sqlBuildProgress(item) {
    const list = item.querySelector('.sql-clauses');
    if (!list) {
      return;
    }
    const total = sqlClauseCount(item);
    const state = sqlStateFor(item);
    const step = Math.min(Math.max(Number(state.step) || 0, 0), total);
    state.step = step;
    list.replaceChildren();
    for (let index = 0; index < step; index += 1) {
      const row = sqlAppendRow(item, index);
      if (row) {
        sqlSetRowValue(row, row.dataset.sqlAnswer || '', true);
      }
    }
    if (step >= total) {
      sqlShowStep(item, -1);
      sqlRefreshPreview(item);
      return;
    }
    if (state.keyword) {
      sqlShowStep(item, -1);
      const activeRow = sqlAppendRow(item, step);
      if (activeRow) {
        sqlSetRowValue(activeRow, state.value || '', false);
      }
    } else {
      sqlShowStep(item, step);
    }
    sqlRefreshPreview(item);
  }

  function sqlApplyMode(item, mode) {
    const builder = item.querySelector('.sql-builder');
    const preview = item.querySelector('.sql-preview');
    const free = item.querySelector('.sql-free');
    for (const button of item.querySelectorAll('.sql-mode-btn')) {
      button.classList.toggle('on', button.dataset.sqlMode === mode);
    }
    const freeMode = mode === 'free';
    if (builder) builder.hidden = freeMode;
    if (preview) preview.hidden = freeMode;
    if (free) free.hidden = !freeMode;
    const check = item.querySelector('.sql-check-btn');
    if (check) check.hidden = !freeMode;
  }

  function sqlToggleMode(item, mode) {
    const state = sqlStateFor(item);
    state.mode = mode;
    sqlApplyMode(item, mode);
    if (mode !== 'free') {
      return;
    }
    const input = item.querySelector('.sql-free-input');
    if (input && !input.value.trim()) {
      input.value = assembleSql(item);
      saveDraft(input);
    }
    if (input) input.focus();
  }

  function sqlAfterProgress(item) {
    const status = item.querySelector('.activity-status');
    if (status) status.textContent = '';
    if (item.dataset.rated === 'true') {
      return;
    }
    const state = sqlStateFor(item);
    if (state.step < sqlClauseCount(item)) {
      return;
    }
    const wrong = activityTries.get(item.dataset.recallId) || 0;
    const rating = wrong === 0 ? 'got-it' : 'shaky';
    const message = wrong === 0 ? 'Locked in.' : 'Correct query. Worth another look at the clauses you missed.';
    finishActivity(item, rating, message);
  }

  function finishActivity(item, rating, message) {
    if (!item || item.dataset.rated === 'true') return;
    item.dataset.rated = 'true';
    item.dataset.rating = rating;
    ratedRecall.set(item.dataset.recallId, { rating: rating, message: message });
    const explain = item.querySelector('.activity-explain');
    if (explain) explain.hidden = false;
    const status = item.querySelector('.activity-status');
    if (status) status.textContent = message;
    lockAnswers(item);
    const list = item.querySelector('.order-list');
    if (list) updateOrderButtons(list);
    const root = item.closest('.recall');
    if (root) {
      recallSummary(root);
      recallControls(root);
    }
    vscode.postMessage({
      type: 'activityRating',
      id: item.dataset.recallId,
      rating: rating,
      answer: activityAnswer(item),
    });
  }

  function gradeOrder(item) {
    const list = item.querySelector('.order-list');
    if (!list) return;
    const answer = (item.dataset.answer || '').split(',').filter(Boolean);
    const items = [...list.querySelectorAll('.order-item')];
    const current = items.map((li) => li.dataset.nodeId);
    const tries = bumpTries(item);
    const wrong = current.findIndex((id, index) => id !== answer[index]);
    if (wrong === -1) {
      const rating = tries === 1 ? 'got-it' : 'shaky';
      finishActivity(item, rating, recallEncouragement(rating, tries));
      return;
    }
    clearWrong(list);
    const status = item.querySelector('.activity-status');
    if (tries >= 2) {
      const byId = new Map(items.map((li) => [li.dataset.nodeId, li]));
      for (const id of answer) {
        const li = byId.get(id);
        if (li) list.append(li);
      }
      if (status) status.textContent = 'Here is the correct order.';
      return;
    }
    if (items[wrong]) items[wrong].classList.add('wrong');
    if (status) status.textContent = 'Step ' + (wrong + 1) + ' is out of place. Try once more.';
  }

  function fillClozeBlank(item, text, wrong) {
    const blank = item.querySelector('[data-cloze-blank]');
    if (!blank) return;
    blank.textContent = text;
    blank.classList.toggle('wrong', wrong === true);
  }

  function gradeCloze(item, choice) {
    const field = item.querySelector('.activity-input');
    const raw = String(choice !== undefined ? choice : field ? field.value : '').trim();
    const given = normalizeAnswer(raw);
    if (!given) {
      const status = item.querySelector('.activity-status');
      if (status) status.textContent = 'Fill the gap first.';
      if (field) field.focus();
      return;
    }
    item.dataset.given = raw;
    const answer = normalizeAnswer(item.dataset.answer);
    const tries = bumpTries(item);
    if (given === answer) {
      fillClozeBlank(item, raw, false);
      const rating = tries === 1 ? 'got-it' : 'shaky';
      finishActivity(item, rating, recallEncouragement(rating, tries));
      return;
    }
    fillClozeBlank(item, raw, true);
    const status = item.querySelector('.activity-status');
    if (tries >= 2) {
      if (status) status.textContent = 'The answer is ' + item.dataset.answer + '. Try it.';
      if (field) field.focus();
      return;
    }
    if (status) status.textContent = 'Not quite. Try once more.';
    if (field) field.focus();
  }

  function gradeCost(item) {
    const time = item.querySelector('[data-cost="time"]');
    const space = item.querySelector('[data-cost="space"]');
    if (!time || !space || !time.value || !space.value) {
      const status = item.querySelector('.activity-status');
      if (status) status.textContent = 'Pick both complexities first.';
      return;
    }
    let answer = {};
    try { answer = JSON.parse(item.dataset.answer || '{}'); } catch (error) { answer = {}; }
    const tries = bumpTries(item);
    const correct = normalizeAnswer(time.value) === normalizeAnswer(answer.time || '') &&
      normalizeAnswer(space.value) === normalizeAnswer(answer.space || '');
    if (correct) {
      const rating = tries === 1 ? 'got-it' : 'shaky';
      finishActivity(item, rating, recallEncouragement(rating, tries));
      return;
    }
    const status = item.querySelector('.activity-status');
    if (tries >= 2) {
      if (status) status.textContent = 'The answer is time ' + (answer.time || '?') + ', extra space ' + (answer.space || '?') + '. Try it.';
      return;
    }
    if (status) status.textContent = 'Not quite. Try once more.';
  }

  function checkActivity(item) {
    if (!item || item.dataset.rated === 'true') return;
    if (item.dataset.kind === 'order-flow') gradeOrder(item);
    else if (item.dataset.kind === 'cloze') gradeCloze(item);
    else if (item.dataset.kind === 'cost-check') gradeCost(item);
  }

  function restoreActivity(item) {
    for (const field of item.querySelectorAll('[data-draft-key]')) {
      if (draftAnswers.has(field.dataset.draftKey)) field.value = draftAnswers.get(field.dataset.draftKey);
    }
    restoreOrder(item);
    if (item.dataset.kind === 'sql-build') {
      if (item.dataset.rated !== 'true') {
        sqlBuildProgress(item);
        if (item.querySelector('.sql-mode-btn')) {
          const state = sqlStateFor(item);
          const mode = state.mode === 'free' ? 'free' : 'clauses';
          sqlApplyMode(item, mode);
        }
      } else {
        sqlRefreshPreview(item);
      }
    }
    item.dataset.tries = String(activityTries.get(item.dataset.recallId) || 0);
    const saved = ratedRecall.get(item.dataset.recallId);
    const ratedNow = Boolean(saved) || item.dataset.rated === 'true';
    if (!ratedNow) return;
    const explain = item.querySelector('.activity-explain');
    if (explain) explain.hidden = false;
    item.dataset.rated = 'true';
    if (saved) item.dataset.rating = saved.rating;
    lockAnswers(item);
    const status = item.querySelector('.activity-status');
    if (status && saved && saved.message) status.textContent = saved.message;
  }

  function recallEncouragement(rating, attempts) {
    const messages = {
      'got-it': [
        'Locked in.',
        'That is right.',
        'Clean answer.'
      ],
      shaky: [
        'Close. Try once more.',
        'Worth another look.',
        'Nearly there.'
      ],
      missed: [
        'Here is the answer.',
        'That is the one to keep.',
        'Now you know where the gap is.'
      ]
    };
    const list = messages[rating] || messages.shaky;
    return list[Math.min(Math.max(attempts - 1, 0), list.length - 1)] || list[0];
  }

  function recallSummary(root) {
    const summary = root.querySelector('.recall-summary');
    if (!summary) {
      return;
    }
    const items = [...root.querySelectorAll('.recall-item, .activity-item')];
    if (items.length === 0 || items.some((item) => item.dataset.rated !== 'true')) {
      summary.textContent = '';
      return;
    }
    if (items.length === 1) {
      const rating = items[0].dataset.rating;
      summary.textContent = rating === 'got-it'
        ? 'Locked in.'
        : rating === 'shaky'
          ? 'Close. Try once more.'
          : 'Here is the answer.';
      return;
    }
    const counts = { 'got-it': 0, shaky: 0, missed: 0 };
    for (const item of items) {
      counts[item.dataset.rating] += 1;
    }
    if (counts['got-it'] === items.length) {
      summary.textContent = 'All ' + items.length + ' locked in.';
    } else if (counts.missed === 0) {
      summary.textContent = counts['got-it'] + ' solid, ' + counts.shaky + ' to revisit.';
    } else if (counts['got-it'] === 0 && counts.shaky === 0) {
      summary.textContent = 'Every gap is now visible.';
    } else {
      summary.textContent = counts['got-it'] + ' solid, ' + counts.shaky + ' shaky, ' + counts.missed + ' missed.';
    }
  }

  function recallControls(root) {
    const button = root.querySelector('[data-recall-coach]');
    if (!button) {
      return;
    }
    const items = [...root.querySelectorAll('.recall-item, .activity-item')];
    const allRated = items.length > 0 && items.every((item) => item.dataset.rated === 'true');
    button.hidden = !allRated || !document.body.classList.contains('has-ask');
  }

  function restoreRecall(root) {
    for (const field of root.querySelectorAll('[data-draft-key]')) {
      if (draftAnswers.has(field.dataset.draftKey)) {
        field.value = draftAnswers.get(field.dataset.draftKey);
      }
    }
    for (const item of root.querySelectorAll('.activity-item')) {
      restoreActivity(item);
    }
    recallSummary(root);
    recallControls(root);
  }

  function setPoints(points) {
    const chip = document.getElementById('brand-points');
    if (!chip) {
      return;
    }
    if (!points) {
      chip.hidden = true;
      return;
    }
    const total = points.total;
    const tier = points.tier;
    if (tier) {
      document.body.dataset.tier = tier.id;
      chip.dataset.tier = tier.id;
    }
    if (points.quizzes === 0 && total === 0) {
      chip.hidden = true;
      return;
    }
    const label = total === 1 ? 'brain cell' : 'brain cells';
    chip.textContent = total + ' ' + label;
    const parts = [total + ' ' + label];
    if (tier) {
      parts.push(tier.label);
      if (tier.next) {
        const remaining = tier.next.remaining;
        parts.push(
          remaining +
            ' ' +
            (remaining === 1 ? 'brain cell' : 'brain cells') +
            ' to ' +
            tier.next.label,
        );
      } else {
        parts.push('Top tier reached');
      }
    }
    parts.push(points.quizzes + ' ' + (points.quizzes === 1 ? 'quiz' : 'quizzes') + ' finished');
    chip.title = parts.join(' · ');
    chip.hidden = false;
  }

  window.addEventListener('error', (event) => {
    content.insertAdjacentHTML('afterbegin', '<p class="mermaid-error"></p>');
    content.firstElementChild.textContent = 'Braniac guide error: ' + event.message;
  });

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (message.type !== 'render') {
      return;
    }
    setPoints(message.points);
    if (Array.isArray(message.glossary)) {
      glossary = message.glossary;
    }
    if (typeof message.plugin === 'string') {
      document.body.dataset.plugin = message.plugin;
    }
    setCanAsk(message.canAsk === true, message.askContext);
    if (typeof message.html === 'string') {
      const scroll = content.scrollTop;
      hideTooltip();
      content.innerHTML = message.html;
      restoreOpenState(content);
      applyGlossary(content);
      applySqlDefinitions(content);
      restoreRecall(content);
      markMotions(content);
      content.scrollTop = message.scrollToTop ? 0 : scroll;
      renderDiagrams(content);
      const onboarding = content.querySelector('.onboarding');
      if (onboarding) {
        obRefresh(onboarding);
      }
    }
  });

  const playedMotions = new Set();

  function markMotions(root) {
    for (const el of root.querySelectorAll('[data-motion-once]')) {
      const key = el.dataset.motionOnce;
      if (playedMotions.has(key)) {
        el.classList.add('motion-played');
      } else {
        playedMotions.add(key);
      }
    }
  }

  function obGoals(root) {
    return [...root.querySelectorAll('.topic.selected')];
  }

  function obQuiz(root) {
    const enabled = root.querySelector('[data-ob-quiz-toggle="enabled"]').classList.contains('selected');
    const count = root.querySelector('[data-ob-quiz-count].selected');
    return { enabled, questions: count ? Number(count.dataset.obQuizCount) : 3 };
  }

  function obRefresh(root) {
    const goals = obGoals(root);
    for (const topic of root.querySelectorAll('.topic')) {
      topic.setAttribute('aria-pressed', String(topic.classList.contains('selected')));
    }
    const level = root.querySelector('[data-ob-level].selected');
    root.querySelector('[data-ob-nav="2"]').disabled = !level;
    root.querySelector('.ob-level').textContent = level ? level.querySelector('.t').textContent : '';
    const list = root.querySelector('.ob-topics');
    list.replaceChildren(...goals.map((topic) => {
      const item = document.createElement('li');
      item.className = 'interest-chip';
      item.textContent = topic.dataset.label;
      return item;
    }));
    root.querySelector('.ob-empty').hidden = goals.length > 0;
    root.querySelector('[data-ob-all]').textContent =
      goals.length === root.querySelectorAll('.topic').length ? 'Clear all' : 'Select all';
    for (const toggle of root.querySelectorAll('[data-ob-quiz-toggle]')) {
      toggle.setAttribute('aria-pressed', String(toggle.classList.contains('selected')));
    }
    for (const toggle of root.querySelectorAll('[data-ob-telemetry]')) {
      toggle.setAttribute('aria-pressed', String(toggle.classList.contains('selected')));
    }
    const quiz = obQuiz(root);
    root.querySelector('.ob-quiz-controls').hidden = !quiz.enabled;
    for (const button of root.querySelectorAll('[data-ob-quiz-count]')) {
      button.disabled = !quiz.enabled;
      button.setAttribute('aria-pressed', String(button.classList.contains('selected')));
    }
    const summary = root.querySelector('.ob-quiz-summary');
    if (summary) {
      summary.textContent = quiz.enabled
        ? 'Quiz: ' + quiz.questions + ' questions after each tour.'
        : 'Quiz: off. Tours end without a quiz.';
    }
    for (const dot of root.querySelectorAll('.ob-dot')) {
      dot.classList.toggle('on', Number(dot.dataset.dot) <= Number(root.dataset.step));
    }
  }

  function onboardingClick(target, root) {
    if (target.dataset.obLevel) {
      for (const option of root.querySelectorAll('[data-ob-level]')) {
        option.classList.toggle('selected', option === target);
        option.setAttribute('aria-pressed', String(option === target));
      }
    } else if (target.dataset.obTopic) {
      target.classList.toggle('selected');
    } else if (target.hasAttribute('data-ob-all')) {
      const topics = [...root.querySelectorAll('.topic')];
      const isAll = obGoals(root).length === topics.length;
      for (const topic of topics) {
        topic.classList.toggle('selected', !isAll);
      }
    } else if (target.dataset.obQuizToggle) {
      target.classList.toggle('selected');
    } else if (target.dataset.obQuizCount) {
      for (const button of root.querySelectorAll('[data-ob-quiz-count]')) {
        button.classList.toggle('selected', button === target);
      }
    } else if (target.hasAttribute('data-ob-telemetry')) {
      target.classList.toggle('selected');
    } else if (target.dataset.obNav) {
      root.dataset.step = target.dataset.obNav;
      for (const step of root.querySelectorAll('.ob-step')) {
        step.hidden = step.dataset.obStep !== target.dataset.obNav;
      }
      root.querySelector('.ob-error').hidden = true;
      content.scrollTop = 0;
    } else if (target.hasAttribute('data-ob-save')) {
      const level = root.querySelector('[data-ob-level].selected');
      const goals = obGoals(root).map((topic) => ({ id: topic.dataset.obTopic, label: topic.dataset.label }));
      const focus = root.querySelector('.ob-focus').value.trim();
      const quiz = obQuiz(root);
      if (!level || (goals.length === 0 && !focus)) {
        root.querySelector('.ob-error').hidden = false;
        return;
      }
      const telemetryToggle = root.querySelector('[data-ob-telemetry]');
      const telemetry = telemetryToggle ? telemetryToggle.classList.contains('selected') : undefined;
      vscode.postMessage({ type: 'saveProfile', level: level.dataset.obLevel, goals, focus, quiz, telemetry });
    } else if (target.hasAttribute('data-ob-skip')) {
      vscode.postMessage({ type: 'skipOnboarding' });
    } else if (target.hasAttribute('data-ob-cancel')) {
      vscode.postMessage({ type: 'cancelProfile' });
    }
    obRefresh(root);
  }

  document.addEventListener('click', (event) => {
    const onboarding = event.target.closest('[data-ob-level], [data-ob-topic], [data-ob-all], [data-ob-quiz-toggle], [data-ob-quiz-count], [data-ob-telemetry], [data-ob-nav], [data-ob-save], [data-ob-skip], [data-ob-cancel]');
    if (onboarding) {
      event.preventDefault();
      onboardingClick(onboarding, onboarding.closest('.onboarding'));
      return;
    }
    const diagram = event.target.closest('.mermaid-view');
    if (diagram) {
      const source = diagram.parentElement.querySelector('.mermaid-source').textContent;
      vscode.postMessage({ type: 'openDiagram', source });
      return;
    }
    const orderMove = event.target.closest('[data-order-up], [data-order-down]');
    if (orderMove) {
      event.preventDefault();
      const li = orderMove.closest('.order-item');
      const list = li ? li.parentElement : undefined;
      const item = li ? li.closest('.activity-item') : undefined;
      if (!li || !list || !item || item.dataset.rated === 'true') {
        return;
      }
      if (orderMove.hasAttribute('data-order-up') && li.previousElementSibling) {
        list.insertBefore(li, li.previousElementSibling);
      } else if (orderMove.hasAttribute('data-order-down') && li.nextElementSibling) {
        list.insertBefore(li.nextElementSibling, li);
      }
      clearWrong(list);
      saveOrder(list);
      updateOrderButtons(list);
      const status = item.querySelector('.activity-status');
      if (status) status.textContent = '';
      return;
    }
    const orderReset = event.target.closest('[data-order-reset]');
    if (orderReset) {
      event.preventDefault();
      const item = orderReset.closest('.activity-item');
      const list = item ? item.querySelector('.order-list') : undefined;
      if (!item || !list || item.dataset.rated === 'true') {
        return;
      }
      const start = (list.dataset.start || '').split(',').filter(Boolean);
      const byId = new Map([...list.querySelectorAll('.order-item')].map((li) => [li.dataset.nodeId, li]));
      for (const id of start) {
        const li = byId.get(id);
        if (li) list.append(li);
      }
      draftOrder.delete(item.dataset.recallId);
      clearWrong(list);
      updateOrderButtons(list);
      const status = item.querySelector('.activity-status');
      if (status) status.textContent = '';
      return;
    }
    const clozeOption = event.target.closest('[data-cloze-option]');
    if (clozeOption) {
      event.preventDefault();
      const item = clozeOption.closest('.activity-item');
      if (item) {
        gradeCloze(item, clozeOption.dataset.clozeOption || '');
      }
      return;
    }
    const sqlMode = event.target.closest('[data-sql-mode]');
    if (sqlMode) {
      event.preventDefault();
      const item = sqlMode.closest('.activity-item');
      if (item && item.dataset.rated !== 'true') {
        sqlToggleMode(item, sqlMode.dataset.sqlMode || 'clauses');
      }
      return;
    }
    const sqlKeyword = event.target.closest('[data-sql-keyword]');
    if (sqlKeyword) {
      event.preventDefault();
      const item = sqlKeyword.closest('.activity-item');
      const stepEl = sqlKeyword.closest('.sql-step');
      if (!item || !stepEl || item.dataset.rated === 'true') {
        return;
      }
      const index = Number(stepEl.dataset.sqlStep) || 0;
      const state = sqlStateFor(item);
      if (state.keyword || state.step !== index) {
        return;
      }
      const chosen = sqlKeyword.dataset.sqlKeyword || '';
      const expected = sqlClauseTerm(item, index);
      const status = stepEl.querySelector('.sql-keyword-status');
      if (chosen.toLowerCase() !== expected.toLowerCase()) {
        for (const button of stepEl.querySelectorAll('[data-sql-keyword]')) {
          button.classList.remove('wrong');
        }
        sqlKeyword.classList.add('wrong');
        bumpTries(item);
        if (status) status.textContent = 'Not quite. Try another keyword.';
        return;
      }
      const templateRow = sqlTemplateRow(item, index);
      const needsValue = Boolean(templateRow && templateRow.querySelector('.sql-clause-options'));
      if (needsValue) {
        state.keyword = chosen;
        state.value = '';
      } else {
        state.step = index + 1;
        state.keyword = '';
        state.value = '';
      }
      sqlBuildProgress(item);
      sqlAfterProgress(item);
      return;
    }
    const sqlOption = event.target.closest('[data-sql-option]');
    if (sqlOption) {
      event.preventDefault();
      const item = sqlOption.closest('.activity-item');
      const row = sqlOption.closest('.sql-clause');
      if (!item || !row || item.dataset.rated === 'true') {
        return;
      }
      const index = Number(row.dataset.sqlIndex) || 0;
      const state = sqlStateFor(item);
      if (!state.keyword || state.step !== index) {
        return;
      }
      const chosen = sqlOption.dataset.sqlOption || '';
      const answer = row.dataset.sqlAnswer || '';
      if (chosen === answer) {
        state.step = index + 1;
        state.keyword = '';
        state.value = '';
      } else {
        state.value = chosen;
        bumpTries(item);
      }
      sqlBuildProgress(item);
      sqlAfterProgress(item);
      return;
    }
    const aiCheck = event.target.closest('[data-activity-check-ai], [data-recall-check-ai]');
    if (aiCheck) {
      event.preventDefault();
      const item = aiCheck.closest('.activity-item, .recall-item');
      if (!item || item.dataset.rated === 'true') {
        return;
      }
      const field = item.querySelector('.activity-input, .recall-answer');
      const isSqlBuild = item.dataset.kind === 'sql-build';
      const answer = isSqlBuild ? sqlAnswer(item) : field ? field.value.trim() : '';
      if (!answer) {
        const status = item.querySelector('.activity-status, .recall-status');
        if (status) status.textContent = isSqlBuild ? 'Build the query first.' : 'Write an answer first.';
        if (field && !isSqlBuild) field.focus();
        return;
      }
      aiCheck.disabled = true;
      aiCheck.textContent = 'Checking...';
      const feedback = item.querySelector('.activity-feedback');
      if (feedback) {
        feedback.hidden = false;
        const md = feedback.querySelector('.md');
        if (md) md.textContent = 'Reading your answer...';
      }
      vscode.postMessage({ type: 'activityCheck', id: item.dataset.recallId, answer: answer });
      return;
    }
    const revealModel = event.target.closest('[data-reveal-model]');
    if (revealModel) {
      event.preventDefault();
      const item = revealModel.closest('.activity-item, .recall-item');
      if (!item) {
        return;
      }
      const model = item.querySelector('.recall-model, .activity-explain');
      if (model) model.hidden = false;
      const sqlModel = item.querySelector('.sql-model');
      if (sqlModel) sqlModel.hidden = false;
      const choices = item.querySelector('.self-rate-choices');
      if (choices) choices.hidden = false;
      revealModel.hidden = true;
      return;
    }
    const selfRate = event.target.closest('[data-self-rate]');
    if (selfRate) {
      event.preventDefault();
      const item = selfRate.closest('.activity-item, .recall-item');
      if (!item || item.dataset.rated === 'true') {
        return;
      }
      const field = item.querySelector('.activity-input, .recall-answer');
      for (const button of item.querySelectorAll('[data-self-rate]')) button.disabled = true;
      vscode.postMessage({
        type: 'activityRating',
        id: item.dataset.recallId,
        rating: selfRate.dataset.selfRate,
        answer: item.dataset.kind === 'sql-build' ? sqlAnswer(item) : field ? field.value.trim() : '',
      });
      return;
    }
    const activityCheck = event.target.closest('[data-activity-check]');
    if (activityCheck) {
      event.preventDefault();
      const item = activityCheck.closest('.activity-item');
      if (item) {
        checkActivity(item);
      }
      return;
    }
    const coach = event.target.closest('[data-recall-coach]');
    if (coach) {
      event.preventDefault();
      const root = coach.closest('.recall');
      if (!root) {
        return;
      }
      const items = [...root.querySelectorAll('.recall-item, .activity-item')]
        .filter((item) => item.dataset.rated === 'true')
        .map((item) => {
          const isActivity = item.classList.contains('activity-item');
          const field = item.querySelector('.recall-answer');
          const model =
            item.querySelector('.activity-explain .md') || item.querySelector('.recall-model .md');
          return {
            question: item.querySelector('.recall-q') ? item.querySelector('.recall-q').textContent : '',
            answer: isActivity ? activityAnswer(item) : field ? field.value : '',
            model: model ? model.textContent : '',
            rating: item.dataset.rating,
            concept: item.dataset.concept ?? '',
          };
        });
      coach.disabled = true;
      coach.textContent = 'Braniac is reading your answers...';
      vscode.postMessage({ type: 'recallFeedback', items: items });
      return;
    }
    const target = event.target.closest('[data-command], [data-goto], [data-action], [data-replay]');
    if (!target) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (target.dataset.replay) {
      vscode.postMessage({ type: 'replay', sessionId: target.dataset.session, tourId: target.dataset.replay });
    } else if (target.dataset.command) {
      vscode.postMessage({ type: 'command', command: target.dataset.command });
    } else if (target.dataset.goto !== undefined) {
      vscode.postMessage({ type: 'goto', index: Number(target.dataset.goto) });
    } else if (target.dataset.revealStep !== undefined) {
      vscode.postMessage({ type: 'revealStep', step: Number(target.dataset.revealStep) });
    } else {
      vscode.postMessage({ type: target.dataset.action, id: target.dataset.id });
    }
  });

  vscode.postMessage({ type: 'ready' });
`;
