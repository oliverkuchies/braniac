export const GLOSSARY_CSS = `
  .term {
    text-decoration: underline dotted;
    text-decoration-color: var(--vscode-textLink-foreground);
    text-underline-offset: 3px;
    cursor: help;
    border-radius: 2px;
  }
  .term:hover, .term:focus { background: var(--vscode-editor-hoverHighlightBackground); outline: none; }
  .md code .term { text-underline-offset: 2px; }
  .md code .term:hover, .md code .term:focus { background: var(--vscode-editor-hoverHighlightBackground); }
  #term-tooltip {
    position: fixed; z-index: 10; max-width: min(320px, calc(100vw - 16px)); box-sizing: border-box;
    padding: 8px 10px; border-radius: 6px; font-size: 0.92em; line-height: 1.45;
    color: var(--vscode-editorHoverWidget-foreground);
    background: var(--vscode-editorHoverWidget-background);
    border: 1px solid var(--vscode-editorHoverWidget-border);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
    pointer-events: none;
  }
  #term-tooltip strong { display: block; margin-bottom: 2px; }
`;

export const MERMAID_CSS = `
  .mermaid-block { margin: 8px 0; }
  .mermaid-view {
    cursor: zoom-in; overflow-x: auto; padding: 8px; border-radius: 6px;
    background: var(--vscode-textCodeBlock-background);
  }
  .mermaid-view svg { display: block; margin: 0 auto; max-width: 100%; height: auto; }
  .mermaid-source {
    margin: 0; padding: 10px; overflow: auto; max-height: 240px; border-radius: 6px;
    background: var(--vscode-textCodeBlock-background);
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
  }
  .mermaid-block.rendered .mermaid-source { display: none; }
  .mermaid-error { font-size: 0.85em; color: var(--vscode-errorForeground); margin-top: 4px; }
`;

export const GUIDE_CSS = `
  :root { color-scheme: light dark; }
  body {
    margin: 0;
    padding: 0;
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background: var(--vscode-sideBar-background);
    display: flex;
    flex-direction: column;
    height: 100vh;
  }
  #content { flex: 1; overflow-y: auto; padding: 12px 14px 16px; }
  .brand-bar {
    flex: none; display: flex; align-items: center; gap: 8px;
    padding: 8px 14px;
    background: var(--vscode-sideBar-background);
    border-bottom: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  .brand-mascot {
    display: inline-flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; flex: none; border-radius: 7px;
    background: color-mix(in srgb, #f472b6 18%, transparent);
  }
  .brand-mascot .mascot { width: 22px; height: 22px; animation: mascot-breathe 3.4s ease-in-out infinite; }
  .brand-name { font-weight: 600; font-size: 0.95em; letter-spacing: 0.01em; }
  .brand-points {
    flex: none; padding: 2px 9px; border-radius: 999px;
    font-size: 0.78em; font-variant-numeric: tabular-nums;
    color: var(--vscode-descriptionForeground);
    background: color-mix(in srgb, #f472b6 12%, transparent);
    border: 1px solid color-mix(in srgb, #f472b6 28%, transparent);
  }
  .brand-points[hidden] { display: none; }
  .brand-points[data-tier="sharp"], .brand-points[data-tier="encyclopedic"],
  .brand-points[data-tier="polyglot"], .brand-points[data-tier="scholar"],
  .brand-points[data-tier="sage"], .brand-points[data-tier="oracle"] {
    color: var(--vscode-editor-foreground);
    background: color-mix(in srgb, #facc15 14%, transparent);
    border-color: color-mix(in srgb, #facc15 50%, transparent);
  }
  body[data-tier="well-read"] .brand-mascot .mascot {
    filter: drop-shadow(0 0 3px color-mix(in srgb, #f472b6 60%, transparent));
  }
  body[data-tier="sharp"] .brand-mascot .mascot {
    filter: drop-shadow(0 0 4px color-mix(in srgb, #facc15 70%, transparent));
  }
  body[data-tier="encyclopedic"] .brand-mascot .mascot,
  body[data-tier="polyglot"] .brand-mascot .mascot,
  body[data-tier="scholar"] .brand-mascot .mascot,
  body[data-tier="sage"] .brand-mascot .mascot,
  body[data-tier="oracle"] .brand-mascot .mascot {
    filter: drop-shadow(0 0 5px color-mix(in srgb, #facc15 90%, transparent));
  }
  .brand-settings {
    margin-left: auto; flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 24px; height: 24px; padding: 0; border: none; border-radius: 6px;
    background: transparent; color: var(--vscode-descriptionForeground); cursor: pointer;
  }
  .brand-settings:hover {
    color: var(--vscode-foreground);
    background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground));
  }
  .brand-settings:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
  .points-card { display: grid; gap: 4px; margin-top: 14px; }
  .points-head { display: flex; align-items: center; gap: 10px; }
  .points-mascot { position: relative; display: inline-flex; flex: none; }
  .points-mascot .mascot { width: 42px; height: 42px; animation: mascot-breathe 3.4s ease-in-out infinite; }
  .points-copy { flex: 1; min-width: 0; }
  .points-neurons { position: absolute; inset: 0; pointer-events: none; }
  .points-neurons::before, .points-neurons::after {
    content: ''; position: absolute; width: 3px; height: 3px; border-radius: 50%;
    background: var(--vscode-charts-yellow, #d7ba3a); opacity: 0; transition: opacity .3s ease;
  }
  .points-neurons::before {
    top: 3px; right: 5px;
    box-shadow: 8px 6px 0 -0.5px var(--vscode-charts-yellow, #d7ba3a), -3px 12px 0 -0.5px #f472b6;
  }
  .points-neurons::after { bottom: 4px; left: 3px; }
  .points-card.tier-well-read .points-mascot .mascot {
    filter: drop-shadow(0 0 4px color-mix(in srgb, #f472b6 55%, transparent));
  }
  .points-card.tier-sharp .points-mascot .mascot {
    filter: drop-shadow(0 0 5px color-mix(in srgb, #facc15 60%, transparent));
  }
  .points-card.tier-sharp .points-neurons::before { opacity: 1; }
  .points-card.tier-encyclopedic .points-mascot .mascot,
  .points-card.tier-polyglot .points-mascot .mascot,
  .points-card.tier-scholar .points-mascot .mascot,
  .points-card.tier-sage .points-mascot .mascot,
  .points-card.tier-oracle .points-mascot .mascot {
    filter: drop-shadow(0 0 7px color-mix(in srgb, #facc15 85%, transparent));
  }
  .points-card.tier-encyclopedic .points-neurons::before,
  .points-card.tier-encyclopedic .points-neurons::after,
  .points-card.tier-polyglot .points-neurons::before,
  .points-card.tier-polyglot .points-neurons::after,
  .points-card.tier-scholar .points-neurons::before,
  .points-card.tier-scholar .points-neurons::after,
  .points-card.tier-sage .points-neurons::before,
  .points-card.tier-sage .points-neurons::after,
  .points-card.tier-oracle .points-neurons::before,
  .points-card.tier-oracle .points-neurons::after {
    opacity: 1; animation: neuron-glow 2.6s ease-in-out infinite;
  }
  .points-total { font-size: 1.6em; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; }
  .points-tier { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin-top: 8px; }
  .tier-chip {
    display: inline-block; padding: 1px 8px; border-radius: 999px;
    font-size: 0.72em; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
    color: var(--vscode-editor-foreground);
    background: color-mix(in srgb, #facc15 16%, transparent);
    border: 1px solid color-mix(in srgb, #facc15 55%, transparent);
  }
  .tier-chip.tier-encyclopedic, .tier-chip.tier-polyglot,
  .tier-chip.tier-scholar, .tier-chip.tier-sage, .tier-chip.tier-oracle {
    background: color-mix(in srgb, #facc15 30%, transparent);
  }
  .points-next { font-size: 0.82em; color: var(--vscode-descriptionForeground); }
  .points-progress {
    height: 4px; margin-top: 6px; border-radius: 999px; overflow: hidden;
    background: color-mix(in srgb, var(--vscode-foreground) 12%, transparent);
  }
  .points-progress > span {
    display: block; height: 100%; border-radius: inherit;
    background: linear-gradient(90deg, #f472b6, #facc15);
    transition: width .3s ease;
  }
  .points-tier-note { margin: 2px 0 0; font-size: 0.82em; }
  .points-stat {
    margin: 0; font-size: 0.85em; color: var(--vscode-descriptionForeground);
    font-variant-numeric: tabular-nums;
  }
  .points-topics { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; }
  .points-topics-title {
    font-size: 0.78em; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
    color: var(--vscode-descriptionForeground);
  }
  .topic-chip {
    display: inline-flex; align-items: baseline; gap: 6px; padding: 1px 8px; border-radius: 999px;
    font-size: 0.78em; color: var(--vscode-descriptionForeground);
    background: color-mix(in srgb, var(--vscode-foreground) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--vscode-foreground) 14%, transparent);
  }
  .topic-chip-label { font-weight: 500; color: var(--vscode-foreground); }
  .topic-chip-kept { font-variant-numeric: tabular-nums; }
  .points-card .reward-badges { margin-top: 4px; }
  .mascot { display: block; }
  @keyframes mascot-breathe { 0%, 100% { transform: scale(1) translateY(0); } 50% { transform: scale(1.04) translateY(-0.4px); } }
  @keyframes neuron-glow { 0%, 100% { opacity: .35; transform: scale(.85); } 50% { opacity: 1; transform: scale(1.15); } }
  .mascot-motion { position: relative; display: inline-flex; flex: none; }
  .mascot .mc-eyes, .mascot .mc-tear { transform-box: fill-box; transform-origin: center; }
  .mascot .mc-eyes { animation: mascot-blink 5.2s ease-in-out infinite; }
  .mascot-motion .mascot { transform-origin: 50% 90%; }
  .mascot-motion[data-motion="idle"] .mascot { animation: mascot-breathe 3.4s ease-in-out infinite; }
  .mascot-motion[data-motion="look"] .mascot { animation: mascot-breathe 3.4s ease-in-out infinite; }
  .mascot-motion[data-motion="look"] .mc-eyes { animation: mascot-look 6.5s ease-in-out infinite; }
  .mascot-motion[data-motion="wave"] .mascot {
    animation: mascot-wave .7s ease-in-out 3, mascot-breathe 3.4s ease-in-out 2.1s infinite;
  }
  .mascot-motion[data-motion="think"] .mascot { animation: mascot-think 2.4s ease-in-out infinite; }
  .mascot-motion[data-motion="think"] .mc-eyes { animation: mascot-ponder 2.4s ease-in-out infinite; }
  .mascot-motion[data-motion="celebrate"] .mascot {
    transform-origin: 50% 100%;
    animation: mascot-jump .9s cubic-bezier(.3,.7,.4,1) 1, mascot-breathe 3.4s ease-in-out .9s infinite;
  }
  .mascot-motion[data-motion="nod"] .mascot {
    animation: mascot-nod .9s ease-in-out 2, mascot-breathe 3.4s ease-in-out 1.8s infinite;
  }
  .mascot-motion[data-motion="sleepy"] .mascot { animation: mascot-doze 3.2s ease-in-out infinite; }
  .mascot-motion[data-motion="sleepy"] .mc-eyes { animation: none; transform: scaleY(.25); }
  .mascot-motion[data-motion="droop"] .mascot { animation: mascot-droop 2.8s ease-in-out infinite; }
  .mascot-motion[data-motion="droop"] .mc-tear { animation: mascot-tear 1.8s ease-in infinite; }
  .mascot-motion.motion-played .mascot { animation: mascot-breathe 3.4s ease-in-out infinite; }
  .mascot-motion.motion-played .mascot-fx { display: none; }
  .mascot-fx { position: absolute; inset: 0; pointer-events: none; }
  .mascot-fx i { position: absolute; display: block; font-style: normal; }
  .fx-think i {
    aspect-ratio: 1; border-radius: 50%; opacity: 0;
    background: var(--vscode-descriptionForeground);
    animation: fx-bubble 1.5s ease-in-out infinite;
  }
  .fx-think i:nth-child(1) { left: 80%; top: 6%; width: 10%; }
  .fx-think i:nth-child(2) { left: 92%; top: -10%; width: 14%; animation-delay: .2s; }
  .fx-think i:nth-child(3) { left: 106%; top: -30%; width: 18%; animation-delay: .4s; }
  .fx-sparkle i {
    left: 50%; top: 45%; width: 16%; aspect-ratio: 1; opacity: 0;
    background: #facc15;
    clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%);
    animation: fx-sparkle .9s ease-out .15s 1 both;
  }
  .fx-sparkle i:nth-child(even) { background: #f472b6; }
  .fx-sparkle i:nth-child(1) { --dx: 0; --dy: -4.2; }
  .fx-sparkle i:nth-child(2) { --dx: 3.6; --dy: -2.2; }
  .fx-sparkle i:nth-child(3) { --dx: 3.6; --dy: 2; }
  .fx-sparkle i:nth-child(4) { --dx: 0; --dy: 3.8; }
  .fx-sparkle i:nth-child(5) { --dx: -3.6; --dy: 2; }
  .fx-sparkle i:nth-child(6) { --dx: -3.6; --dy: -2.2; }
  .fx-zzz i {
    left: 78%; top: 0; font-size: 8px; font-weight: 700; line-height: 1; opacity: 0;
    color: var(--vscode-descriptionForeground);
    animation: fx-zzz 2.4s ease-out infinite;
  }
  .fx-zzz i::before { content: 'z'; }
  .fx-zzz i:nth-child(2) { animation-delay: .8s; }
  .fx-zzz i:nth-child(3) { animation-delay: 1.6s; }
  @keyframes mascot-blink { 0%, 93%, 100% { transform: scaleY(1); } 95% { transform: scaleY(.1); } }
  @keyframes mascot-look {
    0%, 16%, 100% { transform: translate(0, 0); }
    22%, 38% { transform: translate(-.9px, 0); }
    46%, 62% { transform: translate(.9px, 0); }
    70% { transform: translate(0, 0) scaleY(1); }
    73% { transform: translate(0, 0) scaleY(.1); }
    76% { transform: translate(0, 0) scaleY(1); }
  }
  @keyframes mascot-wave { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(-12deg); } 75% { transform: rotate(12deg); } }
  @keyframes mascot-think {
    0%, 100% { transform: rotate(-7deg) translateY(0); }
    50% { transform: rotate(5deg) translateY(-.5px); }
  }
  @keyframes mascot-ponder {
    0%, 100% { transform: translate(.7px, -.7px); }
    50% { transform: translate(-.5px, -.8px); }
  }
  @keyframes mascot-jump {
    0% { transform: translateY(0) scale(1, 1); }
    18% { transform: translateY(0) scale(1.14, .84); }
    45% { transform: translateY(-28%) scale(.92, 1.1) rotate(-8deg); }
    70% { transform: translateY(0) scale(1.1, .9) rotate(3deg); }
    85% { transform: translateY(0) scale(.97, 1.03); }
    100% { transform: translateY(0) scale(1, 1); }
  }
  @keyframes mascot-nod {
    0%, 100% { transform: rotate(0) translateY(0); }
    30% { transform: rotate(9deg) translateY(.6px); }
    60% { transform: rotate(-3deg) translateY(0); }
  }
  @keyframes mascot-doze {
    0%, 100% { transform: rotate(-4deg) translateY(0); }
    50% { transform: rotate(3deg) translateY(.6px); }
  }
  @keyframes mascot-droop {
    0%, 100% { transform: translateY(0) scale(1); }
    50% { transform: translateY(1px) scale(.96, .98); }
  }
  @keyframes mascot-tear { 0% { transform: translateY(0); opacity: 1; } 100% { transform: translateY(3px); opacity: 0; } }
  @keyframes fx-bubble { 0%, 100% { opacity: 0; transform: scale(.6); } 40%, 60% { opacity: .8; transform: scale(1); } }
  @keyframes fx-sparkle {
    0% { opacity: 1; transform: translate(-50%, -50%) scale(.2); }
    60% { opacity: 1; }
    100% {
      opacity: 0;
      transform: translate(calc(-50% + var(--dx) * 100%), calc(-50% + var(--dy) * 100%)) scale(1) rotate(45deg);
    }
  }
  @keyframes fx-zzz {
    0% { opacity: 0; transform: translate(0, 0) scale(.7); }
    20% { opacity: .9; }
    100% { opacity: 0; transform: translate(6px, -12px) scale(1.15); }
  }
  .feedback-mascot { vertical-align: -4px; margin-right: 6px; display: inline-flex; }
  .feedback-mascot .mascot { width: 16px; height: 16px; }
  .skeleton-mascot { vertical-align: -5px; margin-right: 6px; display: inline-flex; }
  .skeleton-mascot .mascot { width: 18px; height: 18px; }
  @media (prefers-reduced-motion: reduce) {
    .mascot, .mascot * { animation: none !important; }
    .mascot-fx { display: none; }
  }
  h2 { font-size: 1.15em; margin: 2px 0 6px; line-height: 1.3; }
  h3 { font-size: 1.05em; margin: 0 0 2px; }
  h4 {
    font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--vscode-descriptionForeground); margin: 18px 0 8px;
  }
  .eyebrow { font-size: 0.8em; color: var(--vscode-descriptionForeground); }
  .overview { color: var(--vscode-descriptionForeground); }
  .intro {
    margin: 0 0 12px; padding-bottom: 12px;
    border-bottom: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  .intro h2 { margin-top: 0; }
  .progress { height: 3px; background: var(--vscode-editorWidget-border, rgba(128,128,128,.25)); border-radius: 2px; margin: 8px 0 12px; overflow: hidden; }
  .progress span { display: block; height: 100%; background: var(--vscode-progressBar-background); }
  .card {
    background: var(--vscode-editorWidget-background);
    border: 1px solid var(--vscode-editorWidget-border, transparent);
    border-radius: 8px;
    padding: 12px;
  }
  .tour-skeleton { display: grid; gap: 10px; }
  .tour-skeleton .skeleton-label {
    margin: 0; font-size: 0.85em; color: var(--vscode-descriptionForeground);
  }
  .skeleton-line, .skeleton-code span {
    display: block; height: 10px; border-radius: 5px;
    background: var(--vscode-editorWidget-border, rgba(128,128,128,.3));
    animation: skeleton-pulse 1.3s ease-in-out infinite;
  }
  .skeleton-line.short { width: 42%; }
  .skeleton-line.medium { width: 68%; }
  .skeleton-line:not(.short):not(.medium) { width: 100%; }
  .skeleton-code { display: grid; gap: 8px; margin: 4px 0; }
  .skeleton-code span:nth-child(1) { width: 78%; }
  .skeleton-code span:nth-child(2) { width: 92%; }
  .skeleton-code span:nth-child(3) { width: 64%; }
  .skeleton-code span:nth-child(4) { width: 86%; }
  @keyframes skeleton-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }
  @media (prefers-reduced-motion: reduce) {
    .skeleton-line, .skeleton-code span { animation: none; opacity: 0.6; }
  }
  .queue-notice {
    display: flex; align-items: center; gap: 6px; margin: 0 0 12px;
    padding: 8px 10px; border-radius: 6px; font-size: 0.9em;
    background: color-mix(in srgb, var(--vscode-charts-blue, #3794ff) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--vscode-charts-blue, #3794ff) 35%, transparent);
  }
  .queue-notice .i { width: 14px; height: 14px; flex: none; color: var(--vscode-textLink-foreground); }
  .where {
    display: inline-block; font-size: 0.85em; margin-bottom: 8px;
    color: var(--vscode-textLink-foreground); text-decoration: none;
  }
  .where:hover { text-decoration: underline; }
  .md { line-height: 1.55; overflow-wrap: anywhere; }
  .md p { margin: 0 0 8px; }
  .md p:last-child { margin-bottom: 0; }
  .md ul, .md ol { margin: 4px 0 8px; padding-left: 20px; }
  .md li { margin: 2px 0; }
  .md code {
    font-family: var(--vscode-editor-font-family);
    font-size: 0.92em;
    background: var(--vscode-textCodeBlock-background);
    padding: 1px 4px;
    border-radius: 3px;
  }
  .md pre {
    margin: 6px 0;
    padding: 10px;
    max-height: 340px;
    overflow: auto;
    background: var(--vscode-textCodeBlock-background);
    border-radius: 6px;
    font-family: var(--vscode-editor-font-family);
    font-size: var(--vscode-editor-font-size);
    line-height: 1.45;
    tab-size: 4;
  }
  .md pre code { background: none; padding: 0; font-size: inherit; white-space: pre; }
  .md pre code div { display: inline; }
  .hljs-keyword, .hljs-built_in, .hljs-selector-tag, .hljs-meta .hljs-keyword { color: var(--vscode-symbolIcon-keywordForeground, #c586c0); }
  .hljs-string, .hljs-regexp, .hljs-template-string, .hljs-addition { color: var(--vscode-debugTokenExpression-string, #ce9178); }
  .hljs-number, .hljs-literal { color: var(--vscode-debugTokenExpression-number, #b5cea8); }
  .hljs-comment, .hljs-quote { color: var(--vscode-descriptionForeground); font-style: italic; }
  .hljs-title, .hljs-title.function_, .hljs-function .hljs-title { color: var(--vscode-symbolIcon-functionForeground, #dcdcaa); }
  .hljs-type, .hljs-title.class_, .hljs-class .hljs-title { color: var(--vscode-symbolIcon-classForeground, #4ec9b0); }
  .hljs-attr, .hljs-attribute, .hljs-property, .hljs-variable, .hljs-params { color: var(--vscode-symbolIcon-variableForeground, #9cdcfe); }
  .hljs-deletion { color: var(--vscode-errorForeground); }
  .callout { margin-top: 10px; padding: 8px 10px; border-left: 3px solid var(--vscode-textLink-foreground); background: var(--vscode-textBlockQuote-background); border-radius: 0 6px 6px 0; }
  .callout .label { display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 2px; }
  .callout.learn { border-left-color: var(--vscode-charts-green, #89d185); }
  .callout.watch { border-left-color: var(--vscode-charts-orange, #d18616); }
  .callout.food { border-left-color: var(--vscode-charts-purple, #b180d7); margin-top: 14px; }
  .callout.benefit { border-left-color: var(--vscode-charts-blue, #3794ff); margin: 10px 0 0; }
  .callout.explain { border-left-color: var(--vscode-charts-blue, #3794ff); }
  .callout.explain .md li { margin: 4px 0; }
  .callout.complexity { border-left-color: var(--vscode-charts-purple, #b180d7); }
  .big-os { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 6px; }
  .big-o {
    display: inline-flex; align-items: baseline; gap: 6px; padding: 2px 8px; border-radius: 10px;
    background: color-mix(in srgb, var(--vscode-charts-purple, #b180d7) 14%, transparent);
  }
  .big-o .k { font-size: 0.8em; color: var(--vscode-descriptionForeground); }
  .big-o code { font-family: var(--vscode-editor-font-family); font-weight: 600; }
  .callout.note { border-left-color: var(--vscode-charts-yellow, #cca700); }
  .callout.take { border-left-color: var(--vscode-charts-yellow, #cca700); }
  details.callout > summary.label { cursor: pointer; list-style-position: outside; margin-bottom: 0; }
  details.callout[open] > summary.label { margin-bottom: 4px; }
  details.code { margin-top: 10px; }
  details.code summary { cursor: pointer; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .diff {
    margin: 6px 0 0; padding: 8px 0; overflow: auto; max-height: 340px; border-radius: 6px;
    background: var(--vscode-textCodeBlock-background);
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
    line-height: 1.45; tab-size: 4;
  }
  .diff code { display: block; font: inherit; white-space: pre; }
  .diff-line { display: block; padding-right: 10px; }
  .diff-line .sign {
    display: inline-block; width: 2em; padding-right: 0.5em; text-align: right;
    user-select: none; opacity: 0.7;
  }
  .diff-line.add { background: var(--vscode-diffEditor-insertedLineBackground, var(--vscode-diffEditor-insertedTextBackground, rgba(155, 185, 85, 0.16))); }
  .diff-line.del { background: var(--vscode-diffEditor-removedLineBackground, var(--vscode-diffEditor-removedTextBackground, rgba(255, 0, 0, 0.14))); }
  .diff-line.add .sign { color: var(--vscode-gitDecoration-addedResourceForeground, #81b88b); opacity: 1; }
  .diff-line.del .sign { color: var(--vscode-gitDecoration-deletedResourceForeground, #c74e39); opacity: 1; }
  .diff-line.gap { color: var(--vscode-descriptionForeground); text-align: center; opacity: 0.8; }
  .diff-line.gap .sign { width: auto; padding: 0; }
  .nav { display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap; }
  button {
    font-family: inherit; font-size: 0.95em; cursor: pointer;
    border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 4px; padding: 4px 10px;
  }
  button:disabled { opacity: 0.45; cursor: default; }
  button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button.primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button.secondary:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground); }
  button.ghost { background: transparent; color: var(--vscode-descriptionForeground); margin-left: auto; }
  .exchange { padding: 10px 0; border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.2)); }
  .exchange:first-of-type { border-top: none; padding-top: 0; }
  .question { font-weight: 600; margin-bottom: 6px; white-space: pre-wrap; }
  .muted { color: var(--vscode-descriptionForeground); font-style: italic; margin: 0; }
  .answer-skeleton { display: grid; gap: 8px; padding: 3px 0 2px; }
  .answer-skeleton .skeleton-line { height: 9px; }
  .steps ol { list-style: none; padding: 0; margin: 0; }
  .step-link {
    display: grid; grid-template-columns: 24px 1fr; grid-template-rows: auto auto;
    column-gap: 6px; width: 100%; text-align: left; background: transparent;
    color: inherit; border: none; border-radius: 4px; padding: 5px 6px;
  }
  .step-link:hover { background: var(--vscode-list-hoverBackground); }
  .steps li.current .step-link { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  .step-link .n { grid-row: span 2; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; text-align: right; }
  .step-link .t { font-weight: 500; }
  .step-link .w { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .steps li.current .step-link .n, .steps li.current .step-link .w { color: inherit; opacity: 0.85; }
  .kind-data { --kind: var(--vscode-charts-blue, #3794ff); }
  .kind-api { --kind: var(--vscode-charts-purple, #b180d7); }
  .kind-logic { --kind: var(--vscode-symbolIcon-functionForeground, #dcdcaa); }
  .kind-ui { --kind: var(--vscode-charts-orange, #d18616); }
  .kind-types { --kind: var(--vscode-symbolIcon-classForeground, #4ec9b0); }
  .kind-tests { --kind: var(--vscode-charts-green, #89d185); }
  .kind-tooling { --kind: var(--vscode-charts-yellow, #cca700); }
  .kind-config { --kind: var(--vscode-terminal-ansiMagenta, #c586c0); }
  .kind-docs, .kind-other { --kind: var(--vscode-descriptionForeground); }
  .dot { display: inline-block; flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--kind); }
  .count { font-size: 0.85em; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }
  .progress.segmented { display: flex; gap: 3px; background: none; overflow: visible; }
  .progress.segmented .segment {
    display: block; height: 100%; border-radius: 2px; overflow: hidden;
    background: color-mix(in srgb, var(--kind) 22%, transparent);
  }
  .progress.segmented .segment > span { display: block; height: 100%; background: var(--kind); }
  .section-tag {
    display: flex; align-items: center; gap: 6px; margin: 0 0 6px;
    font-size: 0.8em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--kind);
  }
  .section-tag .count { font-weight: 400; text-transform: none; letter-spacing: 0; }
  .section-summary {
    margin: 0 0 10px; padding: 6px 10px; border-radius: 6px;
    background: color-mix(in srgb, var(--kind) 10%, transparent);
    color: var(--vscode-descriptionForeground);
  }
  .section-map { margin-top: 10px; }
  .section-map .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .section-map ol { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 4px; }
  .section-chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 10px;
    background: color-mix(in srgb, var(--kind) 14%, transparent); color: inherit;
    border: 1px solid color-mix(in srgb, var(--kind) 35%, transparent);
  }
  .section-chip:hover { background: color-mix(in srgb, var(--kind) 26%, transparent); }
  .outline-section { margin: 0 0 8px; }
  .outline-heading {
    display: flex; align-items: center; gap: 6px; width: 100%; text-align: left;
    background: transparent; color: inherit; border: none; border-radius: 4px; padding: 4px 6px;
    font-weight: 600;
  }
  .outline-heading:hover { background: var(--vscode-list-hoverBackground); }
  .outline-heading .t { flex: 1; }
  .outline-section.current .outline-heading .t { color: var(--kind); }
  .outline-section ol { margin-left: 9px; padding-left: 4px; border-left: 2px solid color-mix(in srgb, var(--kind) 35%, transparent); }
  .outline-section.current ol { border-left-color: var(--kind); }
  .badge {
    display: inline-block; padding: 0 6px; margin-right: 4px; border-radius: 8px;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground);
  }
  .i {
    width: 14px; height: 14px; flex: none; fill: none; stroke: currentColor;
    stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round;
  }
  .panel-heading {
    display: flex; align-items: center; gap: 6px; margin: 0 0 8px;
    font-size: 0.8em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--vscode-descriptionForeground);
  }
  .panel-heading .heading-text { flex: 1; }
  .heading-icon { display: inline-flex; color: var(--vscode-textLink-foreground); }
  details.history > summary.panel-heading { cursor: pointer; list-style: none; }
  details.history > summary.panel-heading::-webkit-details-marker { display: none; }
  details.history > summary.panel-heading > .i { transition: transform 0.15s; }
  details.history[open] > summary.panel-heading > .i { transform: rotate(90deg); }
  .count-pill {
    padding: 0 6px; border-radius: 8px; font-size: 0.95em; letter-spacing: 0; line-height: 1.5;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground);
  }
  .icon-button {
    display: inline-flex; align-items: center; justify-content: center; padding: 3px; border-radius: 4px;
    background: transparent; color: var(--vscode-descriptionForeground); border: none;
  }
  .icon-button:hover { background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-foreground); }
  .history { margin-top: 20px; }
  .history-list { display: grid; gap: 6px; }
  .history-session {
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25)); border-radius: 8px;
    background: var(--vscode-editorWidget-background); overflow: hidden;
  }
  .history-session > summary {
    display: flex; align-items: flex-start; gap: 6px; padding: 8px 10px; cursor: pointer; list-style: none;
  }
  .history-session > summary::-webkit-details-marker { display: none; }
  .history-session > summary:hover { background: var(--vscode-list-hoverBackground); }
  .history-session > summary .chev { display: inline-flex; margin-top: 2px; color: var(--vscode-descriptionForeground); transition: transform 0.15s; }
  .history-session[open] > summary .chev { transform: rotate(90deg); }
  .history-session .body, .history-link .body { flex: 1; min-width: 0; }
  .history-session > summary .t {
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    font-weight: 600; line-height: 1.35; overflow-wrap: anywhere;
  }
  .history-session > summary .w { display: block; margin-top: 2px; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .history-session > summary .folder {
    display: flex; align-items: center; gap: 4px; max-width: 100%; margin-top: 4px;
    font-size: 0.85em; color: var(--vscode-textLink-foreground);
  }
  .history-session > summary .folder .i { width: 12px; height: 12px; }
  .history-session > summary .folder span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .scope-toggle {
    display: flex; margin: 0 0 10px; padding: 2px; gap: 2px; border-radius: 6px;
    background: var(--vscode-editorWidget-background);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  .scope-toggle button {
    flex: 1; padding: 3px 8px; border: none; border-radius: 4px; font-size: 0.85em;
    background: transparent; color: var(--vscode-descriptionForeground);
  }
  .scope-toggle button:hover:not(.on) { color: var(--vscode-foreground); background: var(--vscode-list-hoverBackground); }
  .scope-toggle button.on { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .history-tours {
    list-style: none; margin: 0; padding: 4px 6px 6px;
    border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.2));
  }
  .history-link {
    display: flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left;
    background: transparent; color: inherit; border: none; border-radius: 6px; padding: 6px;
  }
  .history-link:hover { background: var(--vscode-list-hoverBackground); }
  .history-link .play {
    display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; flex: none; border-radius: 50%;
    color: var(--vscode-textLink-foreground); background: color-mix(in srgb, var(--vscode-textLink-foreground) 14%, transparent);
  }
  .history-link .play .i { width: 10px; height: 10px; fill: currentColor; }
  .history-link:hover .play { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .history-link .t { display: block; font-weight: 500; line-height: 1.35; overflow-wrap: anywhere; }
  .history-link .meta {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 2px;
    font-size: 0.85em; color: var(--vscode-descriptionForeground);
  }
  .chip { display: inline-flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; }
  .chip .i { width: 12px; height: 12px; }
  .history-tours li.current .history-link { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
  .history-tours li.current .history-link .meta { color: inherit; opacity: 0.85; }
  .history-empty {
    display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: 8px;
    border: 1px dashed var(--vscode-editorWidget-border, rgba(128,128,128,.35)); color: var(--vscode-descriptionForeground);
  }
  .history-empty .i { width: 18px; height: 18px; margin-top: 1px; }
  .history-empty-mascot { display: inline-flex; flex: none; margin-top: 1px; }
  .history-empty-mascot .mascot { width: 22px; height: 22px; }
  .history-empty p { margin: 0; line-height: 1.5; }
  .history-pager {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px;
  }
  .history-pager button { padding: 3px 8px; font-size: 0.85em; }
  .history-pager .pager-label {
    font-size: 0.85em; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums;
  }
  .qa-pager {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px;
  }
  .qa-pager button { padding: 3px 8px; font-size: 0.85em; }
  .qa-pager .pager-label {
    font-size: 0.85em; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums;
  }
  .empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 28px 12px 10px; }
  .empty-mascot { display: inline-flex; margin-bottom: 12px; }
  .empty-mascot .mascot { width: 48px; height: 48px; animation: mascot-breathe 3.4s ease-in-out infinite; }
  .empty h2 { margin: 0 0 6px; }
  .empty p { color: var(--vscode-descriptionForeground); line-height: 1.5; max-width: 34ch; margin: 0 auto 6px; }
  .empty-hint { font-size: 0.9em; }
  .empty code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 1px 4px; border-radius: 3px; }
  textarea {
    width: 100%; box-sizing: border-box; resize: vertical; min-height: 54px; max-height: 200px;
    font-family: inherit; font-size: inherit;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px; padding: 6px 8px;
  }
  textarea:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .muted-plain { color: var(--vscode-descriptionForeground); line-height: 1.5; margin: 0 0 10px; }
  .ob-mascot { display: inline-flex; margin-bottom: 8px; }
  .ob-mascot .mascot { width: 36px; height: 36px; animation: mascot-breathe 3.4s ease-in-out infinite; }
  .ob-head h2 { margin-top: 4px; }
  .ob-dots { display: inline-flex; gap: 4px; margin-left: 6px; vertical-align: middle; }
  .ob-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--vscode-editorWidget-border, rgba(128,128,128,.35)); }
  .ob-dot.on { background: var(--vscode-progressBar-background); }
  .ob-step h4 { margin-top: 6px; }
  .plugin-state { display: flex; gap: 10px; align-items: flex-start; margin-top: 10px; }
  .plugin-state .body { display: grid; justify-items: start; gap: 4px; }
  .plugin-state .t { font-weight: 500; }
  .plugin-state .w { font-size: 0.85em; color: var(--vscode-descriptionForeground); line-height: 1.5; }
  .plugin-state button { margin-top: 4px; }
  .plugin-warning .plugin-state { margin: 0 0 12px; }
  .plugin-cover { display: none; }
  body[data-plugin="disabled"] #content { display: none; }
  body[data-plugin="disabled"] .plugin-cover {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 24px 20px;
    text-align: center;
  }
  .plugin-cover-icon { display: inline-flex; color: var(--vscode-editorWarning-foreground, var(--vscode-charts-yellow)); margin-bottom: 8px; }
  .plugin-cover-icon .i { width: 32px; height: 32px; }
  .plugin-cover p { margin: 0; max-width: 32ch; color: var(--vscode-descriptionForeground); line-height: 1.5; }
  .plugin-cover p + p { margin-top: 10px; }
  .plugin-cover code {
    margin-top: 6px;
    font-family: var(--vscode-editor-font-family);
    background: var(--vscode-textCodeBlock-background);
    padding: 4px 8px;
    border-radius: 4px;
    user-select: all;
  }
  .plugin-icon { flex: none; display: inline-flex; color: var(--vscode-descriptionForeground); }
  .plugin-state.ok .plugin-icon { color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
  .plugin-state.warn .plugin-icon { color: var(--vscode-editorWarning-foreground, var(--vscode-charts-yellow)); }
  body:is([data-plugin]) .when-checking,
  body:not([data-plugin="enabled"]) .when-enabled,
  body:not([data-plugin="missing"]) .when-missing { display: none; }
  .ob-pick-head { display: flex; align-items: flex-start; gap: 8px; }
  .ob-pick-head .muted-plain { flex: 1; }
  .ob-pick-head button { flex: none; margin-left: 0; }
  .level-list, .topic-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
  .level-option, .topic {
    display: grid; grid-template-columns: 22px 1fr; column-gap: 6px; width: 100%; box-sizing: border-box; text-align: left;
    color: inherit; background: var(--vscode-editorWidget-background);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.3)); border-radius: 6px; padding: 7px 9px;
  }
  .level-option { grid-template-columns: 1fr; }
  .level-option:hover, .topic:hover:not(:disabled) { border-color: var(--vscode-focusBorder); }
  .level-option .t, .topic .t { font-weight: 500; }
  .level-option .w, .topic .w { grid-column: 2; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .level-option .w { grid-column: 1; }
  .level-option.selected, .topic.selected {
    border-color: var(--vscode-focusBorder);
    background: color-mix(in srgb, var(--vscode-focusBorder) 14%, var(--vscode-editorWidget-background));
  }
  .topic .check {
    grid-row: span 2; align-self: start; display: inline-flex; align-items: center; justify-content: center;
    width: 16px; height: 16px; margin-top: 1px; border-radius: 4px; box-sizing: border-box;
    border: 1px solid var(--vscode-checkbox-border, var(--vscode-editorWidget-border, rgba(128,128,128,.5)));
    background: var(--vscode-checkbox-background, transparent); color: transparent;
  }
  .topic .check .i { width: 12px; height: 12px; stroke-width: 2; }
  .topic.selected .check { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: transparent; }
  .ob-quiz-controls { margin-top: 10px; }
  .ob-quiz-controls[hidden] { display: none; }
  .ob-quiz-length {
    display: flex; align-items: center; gap: 10px; margin: 10px 0 12px;
    font-size: 0.85em; color: var(--vscode-descriptionForeground);
  }
  .ob-quiz-length .label { flex: 1; }
  .ob-count-toggle {
    display: flex; gap: 2px; padding: 2px; border-radius: 6px;
    background: var(--vscode-editorWidget-background);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  .ob-count-toggle button {
    min-width: 30px; padding: 3px 8px; border: none; border-radius: 4px;
    background: transparent; color: var(--vscode-descriptionForeground);
  }
  .ob-count-toggle button:hover:not(:disabled):not(.selected) {
    color: var(--vscode-foreground); background: var(--vscode-list-hoverBackground);
  }
  .ob-count-toggle button.selected { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  .ob-count-toggle button:disabled { opacity: 0.5; }
  .ob-quiz-summary { margin: 10px 0 0; font-size: 0.85em; }
  .ob-telemetry { margin-top: 16px; }
  .ob-telemetry .level-list { margin-top: 2px; }
  .ob-focus { margin-bottom: 10px; }
  .ob-summary .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .interest-chips { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; padding: 0; }
  .interest-chip {
    padding: 2px 9px; border-radius: 10px; font-size: 0.9em; line-height: 1.5;
    background: color-mix(in srgb, var(--vscode-textLink-foreground) 14%, transparent);
    border: 1px solid color-mix(in srgb, var(--vscode-textLink-foreground) 35%, transparent);
  }
  .ob-level { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .interests {
    margin-top: 16px; padding: 12px 14px;
    background: linear-gradient(160deg, color-mix(in srgb, var(--vscode-textLink-foreground) 10%, var(--vscode-editorWidget-background)), var(--vscode-editorWidget-background) 60%);
  }
  .interests-icon {
    display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none; border-radius: 8px;
    color: var(--vscode-textLink-foreground); background: color-mix(in srgb, var(--vscode-textLink-foreground) 16%, transparent);
  }
  .interests-icon .i { width: 16px; height: 16px; }
  .interests-mascot {
    display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; flex: none; border-radius: 9px;
    background: color-mix(in srgb, #f472b6 18%, transparent);
  }
  .interests-mascot .mascot { width: 20px; height: 20px; }
  .interests-head { display: flex; align-items: center; gap: 10px; }
  .interests-head .body { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
  .interests-head .heading-text { font-weight: 600; }
  .interests .interest-chips { margin-top: 12px; }
  .level-pill {
    padding: 0 7px; border-radius: 8px; font-size: 0.8em; line-height: 1.6;
    color: var(--vscode-textLink-foreground); border: 1px solid color-mix(in srgb, var(--vscode-textLink-foreground) 45%, transparent);
  }
  .link-button {
    display: inline-flex; align-items: center; gap: 4px; flex: none; padding: 2px 6px; font-size: 0.85em; border-radius: 4px;
    background: transparent; color: var(--vscode-textLink-foreground); border: none;
  }
  .link-button .i { width: 12px; height: 12px; }
  .link-button:hover { background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground)); }
  .interests .focus {
    margin: 12px 0 0; padding: 6px 10px; border-left: 3px solid var(--vscode-textLink-foreground); border-radius: 0 6px 6px 0;
    background: var(--vscode-textBlockQuote-background); color: var(--vscode-descriptionForeground); font-style: italic; line-height: 1.5;
  }
  .interests.setup { display: grid; justify-items: start; gap: 6px; }
  .interests.setup h3 { margin: 4px 0 0; }
  .interests.setup p { margin: 0 0 4px; color: var(--vscode-descriptionForeground); line-height: 1.5; }
  .remember {
    margin-top: 10px; padding: 8px 10px; border-radius: 6px;
    background: color-mix(in srgb, var(--vscode-charts-blue, #3794ff) 10%, transparent);
    border-left: 3px solid var(--vscode-charts-blue, #3794ff);
  }
  .remember .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .remember ul { margin: 0; padding-left: 18px; }
  .remember li { margin: 3px 0; }
  .remember li p { margin: 0; }
  .remember .md p { margin: 0; }
  #ask-bar {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
    display: flex; gap: 8px; align-items: center;
    padding: 10px 12px;
    background: var(--vscode-sideBar-background);
    border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  #ask-bar[hidden] { display: none; }
  body.has-ask #content { padding-bottom: 64px; }
  #ask-input {
    flex: 1; min-width: 0; box-sizing: border-box;
    padding: 7px 9px;
    color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent);
    border-radius: 5px;
    font: inherit;
  }
  #ask-input:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  #ask-submit {
    padding: 7px 12px;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
    border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 5px;
    font: inherit;
    cursor: pointer;
  }
  #ask-submit:hover { background: var(--vscode-button-hoverBackground); }
  #ask-submit:disabled { opacity: 0.5; cursor: default; }
  .recall { margin-top: 4px; }
  .recall-head h2 { margin: 2px 0 4px; }
  .recall-head h3 { margin: 2px 0 4px; }
  .recall-head p { margin: 0 0 8px; color: var(--vscode-descriptionForeground); line-height: 1.5; }
  .recall-head .recall-from {
    margin: 0 0 8px; font-size: 0.85em; color: var(--vscode-descriptionForeground);
    font-style: italic;
  }
  .recall-item { padding: 12px 0; border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.2)); }
  .recall-item:first-of-type { border-top: none; padding-top: 4px; }
  .recall-q { font-weight: 600; }
  .recall-last { display: inline-block; margin-left: 6px; font-size: 0.8em; color: var(--vscode-descriptionForeground); }
  .recall-label {
    display: block; margin-top: 8px; font-size: 0.8em; font-weight: 600;
    text-transform: uppercase; letter-spacing: 0.06em; color: var(--vscode-descriptionForeground);
  }
  .recall-answer {
    width: 100%; box-sizing: border-box; margin: 4px 0 6px; padding: 7px 9px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px;
    font: inherit; resize: vertical;
  }
  .recall-answer:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .recall-hint { margin: 4px 0; font-size: 0.9em; }
  .recall-hint summary { cursor: pointer; color: var(--vscode-descriptionForeground); }
  .recall-actions { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
  .recall-status { font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .recall-model {
    margin-top: 10px; padding: 10px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-green, #89d185);
  }
  .recall-model .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .recall-rate { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .recall-rate span { font-size: 0.85em; color: var(--vscode-descriptionForeground); margin-right: 2px; }
  .recall-code { margin: 8px 0; }
  .recall-code summary { cursor: pointer; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .recall-code pre {
    margin: 6px 0 0; padding: 10px; overflow: auto; max-height: 240px;
    background: var(--vscode-textCodeBlock-background); border-radius: 6px;
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
  }
  .recall-code code { background: none; padding: 0; }
  .recall-where { font-size: 0.85em; color: var(--vscode-descriptionForeground); margin: 4px 0; }
  .recall-where .recall-step { margin-left: 6px; font-size: 1em; }
  .recall-code + .recall-step { margin-top: 2px; }
  .recall-summary { margin: 8px 0 0; font-size: 0.9em; color: var(--vscode-descriptionForeground); }
  .recall-summary:empty { display: none; }
  .reward-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px;
    margin-top: 10px; font-size: 0.85em; color: var(--vscode-descriptionForeground);
  }
  .reward-total {
    font-weight: 600; color: var(--vscode-charts-yellow, #d7ba3a);
  }
  .reward-earned { color: var(--vscode-charts-green, #89d185); }
  .answer-reward {
    display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px;
    margin-top: 8px; padding: 6px 10px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-green, #89d185);
    font-size: 0.9em;
  }
  .answer-reward.sad { border-left-color: var(--vscode-errorForeground); }
  .reward-mascot .mascot { width: 20px; height: 20px; }
  .reward-copy { flex: 1; min-width: 8em; }
  .reward-points {
    font-weight: 600; font-variant-numeric: tabular-nums;
    color: var(--vscode-descriptionForeground);
  }
  .reward-points.positive { color: var(--vscode-charts-green, #89d185); }
  .reward-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .reward-badge {
    display: inline-block; padding: 2px 8px; border-radius: 10px;
    font-size: 0.75em; font-weight: 600; letter-spacing: 0.03em;
    color: var(--vscode-editor-foreground);
    background: var(--vscode-textBlockQuote-background);
    border: 1px solid var(--vscode-charts-yellow, #d7ba3a);
  }
  .quiz-result {
    display: flex; align-items: flex-start; gap: 12px; margin-top: 14px;
    padding: 12px; border-radius: 8px;
    background: var(--vscode-textBlockQuote-background);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.22));
    border-left: 4px solid var(--vscode-charts-green, #89d185);
  }
  .result-mascot .mascot { width: 42px; height: 42px; }
  .result-body { flex: 1; }
  .result-body p { margin: 4px 0 0; }
  .result-body .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground);
  }
  .positive { color: var(--vscode-charts-green, #89d185); }
  .recall-coach-actions { margin-top: 10px; }
  .recall-coach {
    margin-top: 10px; padding: 10px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-blue, #3794ff);
  }
  .recall-coach .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .activity-item { padding: 14px 0; border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.2)); }
  .activity-item:first-of-type { border-top: none; padding-top: 4px; }
  .activity-eyebrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
  .activity-kind {
    font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--vscode-textLink-foreground);
  }
  .activity-hint { margin: 6px 0; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .activity-code {
    margin: 8px 0; padding: 10px; overflow: auto; max-height: 260px;
    background: var(--vscode-textCodeBlock-background); border-radius: 6px;
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
  }
  .activity-code code { background: none; padding: 0; }
  .activity-input {
    width: 100%; box-sizing: border-box; margin: 4px 0 6px; padding: 7px 9px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px;
    font: inherit; resize: vertical;
  }
  .activity-input:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .cloze-row { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
  .cloze-row .activity-input { flex: 1; margin: 0; }
  .cloze-blank {
    display: inline-block; min-width: 3em; padding: 0 4px; text-align: center;
    color: var(--vscode-textLink-foreground);
    border-bottom: 2px solid var(--vscode-textLink-foreground);
  }
  .cloze-blank.wrong {
    color: var(--vscode-errorForeground);
    border-bottom-color: var(--vscode-errorForeground);
  }
  .cloze-options { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .order-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .order-item {
    display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.22));
  }
  .order-item.wrong { border-color: var(--vscode-errorForeground); }
  .order-move { display: flex; gap: 2px; }
  .icon-button { padding: 0 6px; font-size: 0.9em; line-height: 1.6; }
  .order-label { flex: 1; }
  .cost-grid { display: grid; gap: 8px; margin-top: 8px; }
  .activity-field { display: flex; flex-direction: column; gap: 4px; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .activity-select {
    padding: 6px 8px; font: inherit; color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px;
  }
  .sql-schema { margin: 8px 0; font-size: 0.9em; }
  .sql-schema summary { cursor: pointer; color: var(--vscode-descriptionForeground); }
  .sql-schema table { border-collapse: collapse; margin-top: 6px; width: 100%; }
  .sql-schema th, .sql-schema td {
    text-align: left; padding: 3px 8px 3px 0; font-size: 0.85em;
    color: var(--vscode-descriptionForeground); vertical-align: top;
  }
  .sql-schema th { font-weight: 600; }
  .sql-schema td { font-family: var(--vscode-editor-font-family); }
  .sql-mode-toggle { display: flex; gap: 6px; margin: 10px 0 8px; }
  .sql-mode-btn {
    padding: 3px 10px; font-size: 0.85em; border-radius: 999px;
    background: transparent; color: var(--vscode-descriptionForeground);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.3)); cursor: pointer;
  }
  .sql-mode-btn.on {
    background: var(--vscode-button-background); color: var(--vscode-button-foreground);
    border-color: transparent;
  }
  .sql-check-btn[hidden] { display: none; }
  .sql-builder { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 8px; }
  .sql-builder[hidden], .sql-preview[hidden], .sql-free[hidden] { display: none; }
  .sql-clauses, .sql-steps, .sql-step { display: contents; }
  .sql-clauses { list-style: none; margin: 0; padding: 0; }
  .sql-step[hidden] { display: none; }
  .sql-clause { display: contents; }
  .sql-keyword {
    flex: none; padding: 3px 8px; border-radius: 999px;
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.32));
    background: var(--vscode-textBlockQuote-background);
    color: var(--vscode-textLink-foreground);
    font-family: var(--vscode-editor-font-family); font-size: 0.85em; font-weight: 600;
    text-decoration: underline dotted; text-underline-offset: 3px; cursor: help;
  }
  .sql-keyword-options { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%; }
  .sql-keyword-choice {
    max-width: 100%; overflow-wrap: anywhere; padding: 3px 8px; border-radius: 999px;
    font-family: var(--vscode-editor-font-family); font-size: 0.85em; font-weight: 600;
  }
  .sql-keyword-choice.wrong { border-color: var(--vscode-errorForeground); color: var(--vscode-errorForeground); }
  .sql-keyword-status { font-size: 0.8em; color: var(--vscode-errorForeground); }
  .sql-keyword-status:empty { display: none; }
  .sql-clause-options { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0; max-width: 100%; }
  .sql-clause-options[hidden], .sql-clause-options .secondary[hidden] { display: none; }
  .sql-clause-options .secondary {
    max-width: 100%; overflow-wrap: anywhere; text-align: left;
    font-size: 0.85em; padding: 3px 8px;
  }
  .sql-clause-options .secondary.wrong {
    border-color: var(--vscode-errorForeground); color: var(--vscode-errorForeground);
  }
  .sql-clause-options .secondary.correct {
    border-color: var(--vscode-charts-green, #89d185);
    opacity: 1;
  }
  .sql-clause-status { font-size: 0.8em; color: var(--vscode-descriptionForeground); }
  .sql-clause-status:empty { display: none; }
  .sql-clause.solved .sql-clause-status { color: var(--vscode-charts-green, #89d185); }
  .sql-clause.wrong .sql-clause-status { color: var(--vscode-errorForeground); }
  .sql-preview {
    margin: 10px 0 0; padding: 10px; overflow: auto; max-height: 260px;
    background: var(--vscode-textCodeBlock-background); border-radius: 6px;
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
    color: var(--vscode-descriptionForeground); white-space: pre;
  }
  .sql-preview code { background: none; padding: 0; font-family: inherit; }
  .sql-preview .sql-empty { font-style: italic; }
  .sql-free { margin-top: 8px; }
  .sql-free-input {
    width: 100%; box-sizing: border-box; margin: 4px 0 6px; padding: 7px 9px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 5px;
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
    resize: vertical; min-height: 96px; max-height: 260px;
  }
  .sql-free-input:focus { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  .sql-model { margin-top: 10px; padding: 10px; border-radius: 6px; background: var(--vscode-textBlockQuote-background); border-left: 3px solid var(--vscode-charts-green, #89d185); }
  .sql-model[hidden] { display: none; }
  .sql-model .label { display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px; }
  .sql-model .activity-code { margin: 0; }
  .activity-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .activity-status { margin-top: 6px; font-size: 0.85em; color: var(--vscode-descriptionForeground); }
  .activity-status:empty { display: none; }
  .activity-change { margin: 6px 0; }
  .activity-explain {
    margin-top: 10px; padding: 10px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-green, #89d185);
  }
  .activity-explain[hidden] { display: none; }
  .activity-explain .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .activity-feedback {
    margin-top: 10px; padding: 10px; border-radius: 6px;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-blue, #3794ff);
  }
  .activity-feedback[hidden] { display: none; }
  .activity-feedback .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 4px;
  }
  .activity-feedback .md p:first-child { margin-top: 0; }
  .activity-feedback .md p:last-child { margin-bottom: 0; }
  .activity-feedback.close { border-left-color: var(--vscode-charts-yellow, #d7ba3a); }
  .activity-feedback.stale { border-left-color: var(--vscode-descriptionForeground); }
  .self-rate { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .self-rate-choices { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .self-rate-choices[hidden] { display: none; }
  .self-rate-choices .muted-plain { font-size: 0.85em; }
  .recall-why {
    margin: 6px 0 2px; padding: 6px 10px; border-radius: 6px; font-size: 0.9em;
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-charts-purple, #b180d7);
  }
  .recall-why .label {
    display: block; font-size: 0.75em; font-weight: 600; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--vscode-descriptionForeground); margin-bottom: 2px;
  }
  .recall-why .md p { margin: 0; }
  .recall-head .recall-goal { margin: 0 0 8px; font-size: 0.85em; color: var(--vscode-charts-purple, #b180d7); }
  .quiz-result.skipped { border-left-color: var(--vscode-charts-blue, #3794ff); }
  .quick-check {
    margin: 12px 0 4px; padding: 6px 10px 2px; border-radius: 6px;
    border: 1px dashed var(--vscode-editorWidget-border, rgba(128,128,128,.35));
  }
  .quick-check > summary { cursor: pointer; padding: 2px 0 6px; }
  .quick-check .recall-item { border-top: none; padding-top: 0; }
`;
