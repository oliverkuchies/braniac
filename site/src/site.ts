const base = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export const site = {
  base,
  name: 'Braniac',
  title: 'Braniac: learn to code while Claude writes',
  description:
    'Braniac turns Claude Code file changes into guided, block-by-block lessons in VS Code or a browser sidebar beside your terminal, with plain-English explanations, diagrams, Big-O notes and an Ask button that goes back to Claude.',
  repo: 'https://github.com/oliverkuchies/braniac',
  releases: 'https://github.com/oliverkuchies/braniac/releases',
  latestRelease: 'https://github.com/oliverkuchies/braniac/releases/latest',
  issues: 'https://github.com/oliverkuchies/braniac/issues',
  license: 'https://github.com/oliverkuchies/braniac/blob/main/LICENSE',
  vscodeMarketplace: 'https://marketplace.visualstudio.com/items?itemName=local.braniac',
  vscodeDownload: 'https://github.com/oliverkuchies/braniac/releases/latest',
};
