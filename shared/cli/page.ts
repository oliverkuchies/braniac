import { guidePageHtml } from '../guidePage';
import { icon } from '../html';
import { CLI_PAGE_CSS, type CliTheme } from './theme';

export type CliPageOptions = {
  nonce: string;
  theme: CliTheme | 'auto';
  mermaidSrc: string;
  guideSrc: string;
};

const THEME_TOGGLE = `
<div id="cli-bar">
  <button id="theme-toggle" type="button" aria-label="Switch to dark theme" title="Switch to dark theme">
    <span class="sun">${icon('sun')}</span>
    <span class="moon">${icon('moon')}</span>
  </button>
</div>`;

const DIAGRAM_OVERLAY = `
  <section id="diagram-overlay" hidden>
    <button id="diagram-back" type="button">← Back to Tours</button>
    <div id="diagram-root"></div>
  </section>`;

const ASK_BAR = `
  <form id="ask-bar" autocomplete="off" hidden>
    <input id="ask-input" type="text" placeholder="Ask Claude about this step…" aria-label="Ask Claude about this step" />
    <button id="ask-submit" type="submit">Ask</button>
  </form>`;

function bridgeScript(page: CliPageOptions): string {
  return `<script nonce="${page.nonce}">
(function () {
  var doc = document;
  var root = doc.documentElement;
  var lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  var themeToggle = doc.getElementById('theme-toggle');

  function themeName() {
    return root.getAttribute('data-theme') || 'auto';
  }
  function isLight() {
    var theme = themeName();
    return theme === 'light' || (theme === 'auto' && lightQuery !== null && lightQuery.matches);
  }
  function applyTheme() {
    var light = isLight();
    doc.body.classList.toggle('vscode-light', light);
    doc.body.classList.toggle('vscode-dark', !light);
    var label = 'Switch to ' + (light ? 'dark' : 'light') + ' theme';
    themeToggle.setAttribute('aria-label', label);
    themeToggle.title = label;
  }
  function setTheme(theme) {
    root.setAttribute('data-theme', theme);
    applyTheme();
  }
  function redrawDiagrams() {
    var content = doc.getElementById('content');
    if (!content || typeof window.renderDiagrams !== 'function') {
      return;
    }
    if (typeof window.resetDiagrams === 'function') {
      window.resetDiagrams(content);
    }
    window.renderDiagrams(content);
  }

  doc.body.classList.add('braniac-cli');
  applyTheme();
  if (lightQuery && lightQuery.addEventListener) {
    lightQuery.addEventListener('change', applyTheme);
  }

  themeToggle.addEventListener('click', function () {
    var previous = themeName();
    setTheme(isLight() ? 'dark' : 'light');
    redrawDiagrams();
    fetch('/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'theme', theme: themeName() }),
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('status ' + response.status);
        }
      })
      .catch(function (error) {
        setTheme(previous);
        redrawDiagrams();
        console.error('Braniac could not save the theme.', error);
      });
  });

  function post(message) {
    fetch('/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    }).catch(function (error) {
      console.error('Braniac could not reach the sidebar server.', error);
    });
  }

  window.acquireVsCodeApi = function () {
    return {
      postMessage: post,
      getState: function () { return undefined; },
      setState: function () {},
    };
  };

  var askBar = doc.getElementById('ask-bar');
  var askInput = doc.getElementById('ask-input');
  var askSubmit = doc.getElementById('ask-submit');

  function setCanAsk(canAsk) {
    doc.body.classList.toggle('has-ask', canAsk);
    askBar.hidden = !canAsk;
    askInput.disabled = !canAsk;
    askSubmit.disabled = !canAsk;
  }

  askBar.addEventListener('submit', function (event) {
    event.preventDefault();
    var text = askInput.value.trim();
    if (!text) {
      return;
    }
    post({ type: 'question', text: text });
    askInput.value = '';
  });

  var overlay = doc.getElementById('diagram-overlay');
  var diagramRoot = doc.getElementById('diagram-root');
  doc.getElementById('diagram-back').addEventListener('click', function () {
    overlay.hidden = true;
  });

  function showDiagram(source) {
    diagramRoot.replaceChildren();
    var block = doc.createElement('div');
    block.className = 'mermaid-block';
    var pre = doc.createElement('pre');
    pre.className = 'mermaid-source';
    pre.textContent = source;
    block.appendChild(pre);
    diagramRoot.appendChild(block);
    overlay.hidden = false;
    if (typeof window.renderDiagrams === 'function') {
      window.renderDiagrams(diagramRoot);
    }
  }

  var events = new EventSource('/events');
  events.addEventListener('message', function (event) {
    var message = JSON.parse(event.data);
    if (message.type === 'state') {
      setCanAsk(Boolean(message.payload && message.payload.canAsk));
      doc.title = message.payload && message.payload.tour ? message.payload.tour.title + ' · Braniac' : 'Braniac Tours';
      window.postMessage({ type: 'braniacState', payload: message.payload }, '*');
    } else if (message.type === 'diagram') {
      showDiagram(message.source);
    }
  });

  window.addEventListener('keydown', function (event) {
    if (!event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    if (event.key === ']') {
      event.preventDefault();
      post({ type: 'command', command: 'braniac.tour.next' });
    } else if (event.key === '[') {
      event.preventDefault();
      post({ type: 'command', command: 'braniac.tour.prev' });
    } else if (event.key === '/') {
      event.preventDefault();
      if (!askBar.hidden) {
        askInput.focus();
      }
    }
  });
})();
</script>`;
}

export function cliPageHtml(page: CliPageOptions): string {
  const base = guidePageHtml({
    cspSource: "'self'",
    mermaidSrc: page.mermaidSrc,
    nonce: page.nonce,
  });
  const mermaidTag = `<script nonce="${page.nonce}" src="${page.mermaidSrc}"></script>`;
  const guideTag = `<script nonce="${page.nonce}" src="${page.guideSrc}"></script>`;
  const csp = `script-src 'nonce-${page.nonce}';`;
  return base
    .replace('<html lang="en">', `<html lang="en" data-theme="${page.theme}">`)
    .replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<title>Braniac Tours</title>')
    .replace(csp, `${csp} connect-src 'self';`)
    .replace('</head>', `<style>\n${CLI_PAGE_CSS}\n</style>\n</head>`)
    .replace('<main id="content">', `${THEME_TOGGLE}\n  <main id="content">`)
    .replace('<div id="term-tooltip"', `${DIAGRAM_OVERLAY}${ASK_BAR}\n  <div id="term-tooltip"`)
    .replace(mermaidTag, `${bridgeScript(page)}\n${mermaidTag}\n${guideTag}`);
}
