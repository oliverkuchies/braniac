export const ICON_PATHS = {
  refresh: '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/>',
  chevron: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  edit: '<path d="M10.5 2.5 13.5 5.5 6 13H3v-3z"/><path d="M9 4l3 3"/>',
  check: '<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>',
  interests: '<path d="M1.5 6 8 3l6.5 3L8 9z"/><path d="M4.5 7.6v3.1c0 1 1.6 2 3.5 2s3.5-1 3.5-2V7.6"/><path d="M14.5 6v3.5"/>',
  steps: '<path d="M6 4h7.5M6 8h7.5M6 12h7.5"/><path d="M2.5 4h.5M2.5 8h.5M2.5 12h.5"/>',
  question: '<path d="M2.5 3h11v7.5H7.5L4.5 13v-2.5h-2z"/>',
  play: '<path d="M5.5 3.5 12 8l-6.5 4.5z"/>',
  folder: '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.5 1.5h4.7A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/>',
  history: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2.5v3h3"/><path d="M8 5v3l2 1.5"/>',
  plug: '<path d="M6 1.5v3M10 1.5v3"/><path d="M4 4.5h8v3a4 4 0 0 1-8 0z"/><path d="M8 11.5v3"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1v1.4M8 13.6V15M1 8h1.4M13.6 8H15M3.05 3.05l1 1M11.95 11.95l1 1M3.05 12.95l1-1M11.95 4.05l1-1"/>',
  moon: '<path d="M13.4 9.7A5.6 5.6 0 0 1 6.3 2.6a5.6 5.6 0 1 0 7.1 7.1Z"/>',
} as const;

export function icon(name: keyof typeof ICON_PATHS): string {
  return `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}


export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

