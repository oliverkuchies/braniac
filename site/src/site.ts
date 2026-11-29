const vscodeVersion = '0.17.15';
const pluginVersion = '0.20.0';
const intellijVersion = '0.1.0';

export const site = {
  name: 'Braniac',
  title: 'Braniac — learn to code while Claude writes',
  description:
    'Braniac turns Claude Code file changes into guided, block-by-block lessons in VS Code, IntelliJ IDEA or a browser sidebar beside your terminal, with plain-English explanations, diagrams, Big-O notes and an Ask button that goes back to Claude.',
  repo: 'https://github.com/oliverkuchies/braniac',
  releases: 'https://github.com/oliverkuchies/braniac/releases',
  issues: 'https://github.com/oliverkuchies/braniac/issues',
  license: 'https://github.com/oliverkuchies/braniac/blob/main/LICENSE',
  vscodeVersion,
  pluginVersion,
  intellijVersion,
  intellijSource: 'https://github.com/oliverkuchies/braniac/tree/main/intellij',
  cliSource: 'https://github.com/oliverkuchies/braniac/tree/main/cli',
  vscodeMarketplace: 'https://marketplace.visualstudio.com/search?term=braniac&target=VSCode',
  intellijMarketplace: 'https://plugins.jetbrains.com/search?search=braniac',
  vscodeDownload: `/downloads/braniac-${vscodeVersion}.vsix`,
  install: {
    claude: [
      'claude plugin marketplace add oliverkuchies/braniac',
      'claude plugin install braniac@braniac --scope user',
    ],
    claudeLocal: [
      'claude plugin marketplace add /path/to/braniac',
      'claude plugin install braniac@braniac --scope user',
    ],
    vscode: `code --install-extension braniac-${vscodeVersion}.vsix --force`,
    cli: [
      'git clone https://github.com/oliverkuchies/braniac',
      'cd braniac && npm install && npm run cli -- /path/to/project',
    ],
    reload: '/reload-plugins',
  },
};
