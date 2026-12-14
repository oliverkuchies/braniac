import hljs from 'highlight.js/lib/common';
import MarkdownIt from 'markdown-it';

import type { Markdown } from './guideHtml';
import { sqlInlineText } from './sqlInline';

function highlightCode(code: string, language: string): string {
  if (!language) {
    return '';
  }
  if (!hljs.getLanguage(language)) {
    return '';
  }
  const highlighted = hljs.highlight(code, { language });
  return `<pre><code class="language-${language}">${highlighted.value}</code></pre>`;
}

const markdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  highlight: highlightCode,
});

const rendererRules = markdownIt.renderer.rules;
rendererRules.code_inline = (tokens, idx) => {
  const { content } = tokens[idx];
  const sql = sqlInlineText(content);
  const value = sql ?? content;
  const text = markdownIt.utils.escapeHtml(value);
  if (sql !== undefined) {
    return `<code class="language-sql">${text}</code>`;
  }
  return `<code>${text}</code>`;
};

export const renderMarkdown: Markdown = async (text) => markdownIt.render(text);
