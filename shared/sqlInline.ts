const SQL_INLINE = /^sql:\s*([\s\S]*)$/;

export function sqlInlineText(content: string): string | undefined {
  const match = SQL_INLINE.exec(content);
  return match ? match[1] : undefined;
}

export function markInlineSqlHtml(html: string): string {
  return html.replace(/<code>sql:([\s\S]*?)<\/code>/g, '<code class="language-sql">$1</code>');
}
