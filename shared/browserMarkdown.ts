import hljs from 'highlight.js/lib/common';
import MarkdownIt from 'markdown-it';
import type { Markdown } from './guideHtml';
import { sqlInlineText } from './sqlInline';

const markdownIt = new MarkdownIt({
  html: false,
  linkify: true,
  highlight: (code, language) =>
    language && hljs.getLanguage(language)
      ? `<pre><code class="language-${language}">${hljs.highlight(code, { language }).value}</code></pre>`
      : '',
});

markdownIt.renderer.rules.code_inline = (tokens, idx) => {
  const { content } = tokens[idx];
  const sql = sqlInlineText(content);
  const text = markdownIt.utils.escapeHtml(sql ?? content);
  return sql === undefined ? `<code>${text}</code>` : `<code class="language-sql">${text}</code>`;
};

export const renderMarkdown: Markdown = async (text) => markdownIt.render(text);
