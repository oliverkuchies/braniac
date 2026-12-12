export const ICON_PATHS = {
  refresh: '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/>',
  chevron: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  edit: '<path d="M10.5 2.5 13.5 5.5 6 13H3v-3z"/><path d="M9 4l3 3"/>',
  check: '<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>',
  steps: '<path d="M6 4h7.5M6 8h7.5M6 12h7.5"/><path d="M2.5 4h.5M2.5 8h.5M2.5 12h.5"/>',
  question: '<path d="M2.5 3h11v7.5H7.5L4.5 13v-2.5h-2z"/>',
  play: '<path d="M5.5 3.5 12 8l-6.5 4.5z"/>',
  folder:
    '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.5 1.5h4.7A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/>',
  history: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2.5v3h3"/><path d="M8 5v3l2 1.5"/>',
  plug: '<path d="M6 1.5v3M10 1.5v3"/><path d="M4 4.5h8v3a4 4 0 0 1-8 0z"/><path d="M8 11.5v3"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1v1.4M8 13.6V15M1 8h1.4M13.6 8H15M3.05 3.05l1 1M11.95 11.95l1 1M3.05 12.95l1-1M11.95 4.05l1-1"/>',
  moon: '<path d="M13.4 9.7A5.6 5.6 0 0 1 6.3 2.6a5.6 5.6 0 1 0 7.1 7.1Z"/>',
  settings:
    '<circle cx="8" cy="8" r="2.2"/><circle cx="8" cy="8" r="5.4"/><path d="M8 1v1.4M8 13.6V15M1 8h1.4M13.6 8H15M3.05 3.05l1 1M11.95 11.95l1 1M3.05 12.95l1-1M11.95 4.05l1-1"/>',
} as const;

export function icon(name: keyof typeof ICON_PATHS): string {
  return `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

const MASCOT_LOBES = `
      <circle cx="10" cy="13" r="4.5"/>
      <circle cx="13.5" cy="9" r="4.75"/>
      <circle cx="18.5" cy="9" r="4.75"/>
      <circle cx="22" cy="13" r="4.5"/>
      <circle cx="11.25" cy="18.25" r="4.25"/>
      <circle cx="16" cy="18.75" r="4.5"/>
      <circle cx="20.75" cy="18.25" r="4.25"/>
      <circle cx="16" cy="13.5" r="5.75"/>`;

const SAD_BROWS = '<path d="M10.75 13.4 L12.4 13.95"/><path d="M21.25 13.4 L19.6 13.95"/>';
const SAD_SMILE =
  '<path class="mc-smile" d="M14.25 21 Q16 19.6 17.75 21" fill="none" stroke="#831843" stroke-width="0.75" stroke-linecap="round"/>';
const HAPPY_SMILE =
  '<path class="mc-smile" d="M14.25 20 Q16 21.5 17.75 20" fill="none" stroke="#831843" stroke-width="0.75" stroke-linecap="round"/>';
const SAD_TEAR = '<path class="mc-tear" d="M11.35 16.9 Q11.1 17.65 11.35 18 Q11.6 17.65 11.35 16.9" fill="#60a5fa"/>';

export function mascot(mood: 'happy' | 'sad' = 'happy'): string {
  const sad = mood === 'sad';
  let brows = '';
  if (sad) {
    brows = SAD_BROWS;
  }
  let smile = HAPPY_SMILE;
  if (sad) {
    smile = SAD_SMILE;
  }
  let tear = '';
  if (sad) {
    tear = SAD_TEAR;
  }
  return `<svg class="mascot" viewBox="0 0 32 32" aria-hidden="true">
    <g class="mc-outline" fill="#831843" stroke="#831843" stroke-width="2">${MASCOT_LOBES}</g>
    <g class="mc-brain" fill="#f9a8d4">${MASCOT_LOBES}</g>
    <g class="mc-gyri" fill="none" stroke="#be185d" stroke-width="0.75" stroke-linecap="round">
      <path d="M16 5.5 C15 7.75 17 9.25 16 11.5"/>
      <path d="M10.5 10.5 C12 10 12.75 11.25 14 10.75"/>
      <path d="M18 10.75 C19.25 11.25 20 10 21.5 10.5"/>
      <path d="M8.75 16 C9.75 17 9 18.25 10 19"/>
      <path d="M23.25 16 C22.25 17 23 18.25 22 19"/>
    </g>
    <g class="mc-frame" fill="none" stroke="#0f172a" stroke-width="1" stroke-linecap="round">
      ${brows}
      <path d="M9.25 14.25 L7 13"/>
      <path d="M22.75 14.25 L25 13"/>
      <path d="M15 15 Q16 13.75 17 15"/>
      <circle cx="12.25" cy="15.5" r="3" fill="#ffffff" fill-opacity="0.35"/>
      <circle cx="19.75" cy="15.5" r="3" fill="#ffffff" fill-opacity="0.35"/>
    </g>
    <g class="mc-eyes" fill="#0f172a">
      <circle cx="12.6" cy="15.9" r="0.8"/>
      <circle cx="20.1" cy="15.9" r="0.8"/>
    </g>
    ${tear}
    <g class="mc-glare" fill="none" stroke="#ffffff" stroke-width="0.5" stroke-linecap="round" stroke-opacity="0.9">
      <path d="M10.75 14.25 A1.75 1.75 0 0 1 12 13.5"/>
      <path d="M18.25 14.25 A1.75 1.75 0 0 1 19.5 13.5"/>
    </g>
    ${smile}
    <g class="mc-badge">
      <rect x="18.25" y="21.25" width="11.5" height="7.25" rx="2" fill="#facc15" stroke="#0f172a" stroke-width="0.85"/>
      <g fill="none" stroke="#0f172a" stroke-width="0.95" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="22,23.25 20.5,24.875 22,26.5"/>
        <line x1="24.75" y1="23" x2="23.5" y2="26.75"/>
        <polyline points="26.25,23.25 27.75,24.875 26.25,26.5"/>
      </g>
    </g>
  </svg>`;
}

export type MascotMotion = 'idle' | 'look' | 'wave' | 'think' | 'celebrate' | 'nod' | 'sleepy' | 'droop';

const MOTION_FX: Partial<Record<MascotMotion, string>> = {
  think: '<span class="mascot-fx fx-think" aria-hidden="true"><i></i><i></i><i></i></span>',
  celebrate: '<span class="mascot-fx fx-sparkle" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>',
  sleepy: '<span class="mascot-fx fx-zzz" aria-hidden="true"><i></i><i></i><i></i></span>',
};

export function animatedMascot(
  className: string,
  motion: MascotMotion,
  options: { mood?: 'happy' | 'sad'; once?: string } = {},
): string {
  let once = '';
  if (options.once) {
    const onceValue = escapeHtml(options.once);
    once = ` data-motion-once="${onceValue}"`;
  }
  const fx = MOTION_FX[motion] ?? '';
  return `<span class="${className} mascot-motion" data-motion="${motion}"${once}>${mascot(options.mood)}${fx}</span>`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
