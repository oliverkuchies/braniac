export type CliTheme = 'dark' | 'light';

const FONTS = {
  '--vscode-font-family': '-apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", sans-serif',
  '--vscode-font-size': '13px',
  '--vscode-editor-font-family': 'Menlo, Monaco, "Cascadia Code", "Courier New", monospace',
  '--vscode-editor-font-size': '12px',
};

export const CLI_THEMES: Record<CliTheme, Record<string, string>> = {
  dark: {
    ...FONTS,
    '--vscode-badge-background': '#307E9F',
    '--vscode-badge-foreground': '#FFFFFF',
    '--vscode-button-background': '#297AA0',
    '--vscode-button-border': '#297AA0',
    '--vscode-button-foreground': '#FFFFFF',
    '--vscode-button-hoverBackground': '#2B7DA3',
    '--vscode-button-secondaryBackground': '#00000000',
    '--vscode-button-secondaryForeground': '#CCCCCC',
    '--vscode-button-secondaryHoverBackground': '#FFFFFF10',
    '--vscode-charts-blue': '#57A3F8',
    '--vscode-charts-green': '#86CF86',
    '--vscode-charts-orange': '#CD861A',
    '--vscode-charts-purple': '#AD80D7',
    '--vscode-charts-yellow': '#E0B97F',
    '--vscode-checkbox-background': '#242526',
    '--vscode-checkbox-border': '#707070',
    '--vscode-descriptionForeground': '#8C8C8C',
    '--vscode-editor-background': '#121314',
    '--vscode-editor-foreground': '#BBBEBF',
    '--vscode-editor-hoverHighlightBackground': '#FFFFFF13',
    '--vscode-editorHoverWidget-background': '#202122',
    '--vscode-editorHoverWidget-border': '#2A2B2C',
    '--vscode-editorHoverWidget-foreground': '#CCCCCC',
    '--vscode-editorWidget-background': '#202122',
    '--vscode-editorWidget-border': '#2A2B2C',
    '--vscode-errorForeground': '#F48771',
    '--vscode-focusBorder': '#3994BCB3',
    '--vscode-foreground': '#BFBFBF',
    '--vscode-input-background': '#191A1B',
    '--vscode-input-border': '#333536',
    '--vscode-input-foreground': '#BFBFBF',
    '--vscode-list-activeSelectionBackground': '#FFFFFF22',
    '--vscode-list-activeSelectionForeground': '#EDEDED',
    '--vscode-list-hoverBackground': '#FFFFFF14',
    '--vscode-progressBar-background': '#878889',
    '--vscode-sideBar-background': '#191A1B',
    '--vscode-symbolIcon-classForeground': '#EE9D28',
    '--vscode-symbolIcon-functionForeground': '#B180D7',
    '--vscode-symbolIcon-keywordForeground': '#CCCCCC',
    '--vscode-symbolIcon-variableForeground': '#75BEFF',
    '--vscode-terminal-ansiMagenta': '#BC3FBC',
    '--vscode-textBlockQuote-background': '#242526',
    '--vscode-textCodeBlock-background': '#242526',
    '--vscode-textLink-foreground': '#48A0C7',
    '--vscode-toolbar-hoverBackground': '#5A5D5E50',
    '--vscode-debugTokenExpression-string': '#CE9178',
    '--vscode-debugTokenExpression-number': '#B5CEA8',
  },
  light: {
    ...FONTS,
    '--vscode-badge-background': '#0069CC',
    '--vscode-badge-foreground': '#FFFFFF',
    '--vscode-button-background': '#0069CC',
    '--vscode-button-border': '#0069CC',
    '--vscode-button-foreground': '#FFFFFF',
    '--vscode-button-hoverBackground': '#0063C1',
    '--vscode-button-secondaryBackground': '#EAEAEA',
    '--vscode-button-secondaryForeground': '#202020',
    '--vscode-button-secondaryHoverBackground': '#F2F3F4',
    '--vscode-charts-blue': '#1A5CFF',
    '--vscode-charts-green': '#388A34',
    '--vscode-charts-orange': '#D18616',
    '--vscode-charts-purple': '#652D90',
    '--vscode-charts-yellow': '#667309',
    '--vscode-checkbox-background': '#EAEAEA',
    '--vscode-checkbox-border': '#868686',
    '--vscode-descriptionForeground': '#606060',
    '--vscode-editor-background': '#FFFFFF',
    '--vscode-editor-foreground': '#202020',
    '--vscode-editor-hoverHighlightBackground': '#00000015',
    '--vscode-editorHoverWidget-background': '#FAFAFD',
    '--vscode-editorHoverWidget-border': '#E4E5E6',
    '--vscode-editorHoverWidget-foreground': '#616161',
    '--vscode-editorWidget-background': '#FAFAFD',
    '--vscode-editorWidget-border': '#E4E5E6',
    '--vscode-errorForeground': '#AD0707',
    '--vscode-focusBorder': '#0069CC',
    '--vscode-foreground': '#202020',
    '--vscode-input-background': '#FFFFFF',
    '--vscode-input-border': '#D8D8D866',
    '--vscode-input-foreground': '#202020',
    '--vscode-list-activeSelectionBackground': '#00000025',
    '--vscode-list-activeSelectionForeground': '#202020',
    '--vscode-list-hoverBackground': '#00000014',
    '--vscode-progressBar-background': '#0069CC',
    '--vscode-sideBar-background': '#FAFAFD',
    '--vscode-symbolIcon-classForeground': '#D67E00',
    '--vscode-symbolIcon-functionForeground': '#652D90',
    '--vscode-symbolIcon-keywordForeground': '#616161',
    '--vscode-symbolIcon-variableForeground': '#007ACC',
    '--vscode-terminal-ansiMagenta': '#BC05BC',
    '--vscode-textBlockQuote-background': '#EAEAEA',
    '--vscode-textCodeBlock-background': '#EAEAEA',
    '--vscode-textLink-foreground': '#0069CC',
    '--vscode-toolbar-hoverBackground': '#0000001F',
    '--vscode-debugTokenExpression-string': '#A31515',
    '--vscode-debugTokenExpression-number': '#098658',
  },
};

export function themeVariables(theme: CliTheme): string {
  return Object.entries(CLI_THEMES[theme])
    .map(([name, value]) => `    ${name}: ${value};`)
    .join('\n');
}

export const CLI_PAGE_CSS = `
  html[data-theme="dark"] {
    color-scheme: dark;
${themeVariables('dark')}
  }
  html[data-theme="light"] {
    color-scheme: light;
${themeVariables('light')}
  }
  html[data-theme="auto"] {
    color-scheme: dark;
${themeVariables('dark')}
  }
  @media (prefers-color-scheme: light) {
    html[data-theme="auto"] {
      color-scheme: light;
${themeVariables('light')}
    }
  }
  body.braniac-cli { height: 100vh; }
  body.has-ask #content { padding-bottom: 64px; }
  #cli-bar {
    display: flex; justify-content: flex-end;
    padding: 8px 10px 0;
  }
  #theme-toggle {
    display: grid; place-items: center;
    width: 26px; height: 26px; padding: 0;
    color: var(--vscode-foreground);
    background: transparent;
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
    opacity: 0.75;
  }
  #theme-toggle:hover {
    opacity: 1;
    background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15));
  }
  #theme-toggle:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
  #theme-toggle .i { width: 15px; height: 15px; }
  #theme-toggle .sun, #theme-toggle .moon { display: none; }
  body.vscode-dark #theme-toggle .sun { display: block; }
  body.vscode-light #theme-toggle .moon { display: block; }
  #ask-bar {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
    display: flex; gap: 8px; align-items: center;
    padding: 10px 12px;
    background: var(--vscode-sideBar-background);
    border-top: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
  }
  #ask-bar[hidden] { display: none; }
  #ask-input {
    flex: 1; min-width: 0;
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
  #diagram-overlay {
    position: fixed; inset: 0; z-index: 50;
    display: flex; flex-direction: column; gap: 12px;
    padding: 16px;
    background: var(--vscode-editor-background);
    overflow: auto;
  }
  #diagram-overlay[hidden] { display: none; }
  #diagram-back {
    align-self: flex-start;
    padding: 6px 10px;
    color: var(--vscode-button-secondaryForeground);
    background: var(--vscode-button-secondaryBackground);
    border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.25));
    border-radius: 5px;
    font: inherit;
    cursor: pointer;
  }
  #diagram-root { flex: 1; }
  #diagram-root .mermaid-view { cursor: default; background: transparent; }
  #diagram-root .mermaid-view svg { max-width: none; height: auto; }
`;
