import hljs from 'highlight.js/lib/common';
import MarkdownIt from 'markdown-it';
import type { Markdown } from './guideHtml';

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
  const sql = /^sql:\s*([\s\S]*)$/.exec(content);
  const text = markdownIt.utils.escapeHtml(sql ? sql[1] : content);
  return sql ? `<code class="language-sql">${text}</code>` : `<code>${text}</code>`;
};

export const renderMarkdown: Markdown = async (text) => markdownIt.render(text);
