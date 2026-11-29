import { guidePageHtml } from '../guidePage';

const OPTIONS = {
  cspSource: 'file:',
  mermaidSrc: '__BRANIAC_MERMAID__',
  nonce: '__BRANIAC_NONCE__',
};

const BRIDGE = `<script nonce="__BRANIAC_NONCE__">
  (function () {
    var queue = [];
    var isReady = false;
    window.__braniacPost = function (text) {
      if (isReady && typeof window.__braniacQuery === 'function') {
        window.__braniacQuery(text);
      } else {
        queue.push(text);
      }
    };
    window.__braniacActivate = function () {
      isReady = true;
      while (queue.length > 0) {
        window.__braniacQuery(queue.shift());
      }
    };
    window.acquireVsCodeApi = function () {
      return {
        postMessage: function (message) { window.__braniacPost(JSON.stringify(message)); },
        getState: function () { return undefined; },
        setState: function () {},
      };
    };
  })();
</script>`;

export function guideTemplate(): string {
  return guidePageHtml(OPTIONS)
    .replace(
      '<script nonce="__BRANIAC_NONCE__" src="__BRANIAC_MERMAID__"></script>',
      `${BRIDGE}<script nonce="__BRANIAC_NONCE__" src="__BRANIAC_MERMAID__"></script>`,
    )
    .replace('</body>', '<script nonce="__BRANIAC_NONCE__" src="guide.js"></script></body>');
}
