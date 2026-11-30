import { SQL_FUNCTION_TERMS, SQL_LANGUAGES, SQL_MARKER_TERMS, SQL_TERMS } from './sqlTerms';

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
  const sqlMarkers = new Set(${JSON.stringify(SQL_MARKER_TERMS.map((term) => term.toLowerCase()))});
  const sqlFunctions = new Set(${JSON.stringify(SQL_FUNCTION_TERMS.map((term) => term.toLowerCase()))});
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

  function looksLikeSql(text) {
    let bare = text.trim();
    while (bare && '\`\\'"'.includes(bare[0])) {
      bare = bare.slice(1);
    }
    while (bare && '\`\\'"'.includes(bare[bare.length - 1])) {
      bare = bare.slice(0, -1);
    }
    bare = bare.trim();
    if (bare.endsWith('()')) {
      const name = bare.slice(0, -2);
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && sqlFunctions.has(name.toLowerCase())) {
        return true;
      }
    }
    const matches = findSqlMatches(text);
    let count = 0;
    for (const match of matches) {
      const word = match.text;
      const isUpper = word.length > 1 && word === word.toUpperCase() && /[A-Z]/.test(word);
      if (isUpper || sqlMarkers.has(match.entry.term.toLowerCase())) {
        return true;
      }
      count++;
    }
    return count >= 2;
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
        continue;
      }
      for (const stringNode of block.querySelectorAll('.hljs-string, .hljs-template-string')) {
        const parent = stringNode.parentElement;
        if (parent && parent.closest('.hljs-string, .hljs-template-string')) {
          continue;
        }
        if (looksLikeSql(stringNode.textContent)) {
          annotateSql(stringNode, '.term, .hljs-comment, .hljs-quote, .hljs-regexp');
        }
      }
    }
    for (const code of root.querySelectorAll('code')) {
      if (code.closest('pre') || code.closest('.mermaid-block, .mermaid-source')) {
        continue;
      }
      if (looksLikeSql(code.textContent)) {
        annotateSql(code, '.term');
      }
    }
  }
`;

export const GUIDE_CLIENT_SCRIPT = `
  const vscode = acquireVsCodeApi();
  const content = document.getElementById('content');
  const openState = new Map();

  document.addEventListener('toggle', (event) => {
    const details = event.target;
    if (details instanceof HTMLDetailsElement && details.dataset.key) {
      openState.set(details.dataset.key, details.open);
    }
  }, true);

  function restoreOpenState(root) {
    for (const details of root.querySelectorAll('details[data-key]')) {
      if (openState.has(details.dataset.key)) {
        details.open = openState.get(details.dataset.key);
      }
    }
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
    if (Array.isArray(message.glossary)) {
      glossary = message.glossary;
    }
    if (typeof message.plugin === 'string') {
      document.body.dataset.plugin = message.plugin;
    }
    if (typeof message.html === 'string') {
      const scroll = content.scrollTop;
      hideTooltip();
      content.innerHTML = message.html;
      restoreOpenState(content);
      applyGlossary(content);
      applySqlDefinitions(content);
      content.scrollTop = message.scrollToTop ? 0 : scroll;
      renderDiagrams(content);
      const onboarding = content.querySelector('.onboarding');
      if (onboarding) {
        obRefresh(onboarding);
      }
    }
  });

  function obGoals(root) {
    return [...root.querySelectorAll('.topic.selected')];
  }

  function obRefresh(root) {
    const goals = obGoals(root);
    for (const topic of root.querySelectorAll('.topic')) {
      topic.setAttribute('aria-pressed', String(topic.classList.contains('selected')));
    }
    const level = root.querySelector('.level-option.selected');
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
    for (const dot of root.querySelectorAll('.ob-dot')) {
      dot.classList.toggle('on', Number(dot.dataset.dot) <= Number(root.dataset.step));
    }
  }

  function onboardingClick(target, root) {
    if (target.dataset.obLevel) {
      for (const option of root.querySelectorAll('.level-option')) {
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
    } else if (target.dataset.obNav) {
      root.dataset.step = target.dataset.obNav;
      for (const step of root.querySelectorAll('.ob-step')) {
        step.hidden = step.dataset.obStep !== target.dataset.obNav;
      }
      root.querySelector('.ob-error').hidden = true;
      content.scrollTop = 0;
    } else if (target.hasAttribute('data-ob-save')) {
      const level = root.querySelector('.level-option.selected');
      const goals = obGoals(root).map((topic) => ({ id: topic.dataset.obTopic, label: topic.dataset.label }));
      const focus = root.querySelector('.ob-focus').value.trim();
      if (!level || (goals.length === 0 && !focus)) {
        root.querySelector('.ob-error').hidden = false;
        return;
      }
      vscode.postMessage({ type: 'saveProfile', level: level.dataset.obLevel, goals, focus });
    } else if (target.hasAttribute('data-ob-skip')) {
      vscode.postMessage({ type: 'skipOnboarding' });
    } else if (target.hasAttribute('data-ob-cancel')) {
      vscode.postMessage({ type: 'cancelProfile' });
    }
    obRefresh(root);
  }

  document.addEventListener('click', (event) => {
    const onboarding = event.target.closest('[data-ob-level], [data-ob-topic], [data-ob-all], [data-ob-nav], [data-ob-save], [data-ob-skip], [data-ob-cancel]');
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
    } else {
      vscode.postMessage({ type: target.dataset.action, id: target.dataset.id });
    }
  });

  vscode.postMessage({ type: 'ready' });
`;
