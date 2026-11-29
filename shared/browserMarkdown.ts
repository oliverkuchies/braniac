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

export const renderMarkdown: Markdown = async (text) => markdownIt.render(text);
