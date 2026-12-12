const base = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export const site = {
  base,
  name: 'Braniac',
  title: 'Braniac: learn to code while Claude writes',
  description:
    "Braniac turns Claude Code's changes into short lessons in VS Code or beside your terminal: plain-English steps, diagrams, diffs and quizzes. Free and open source.",
  ogImageAlt:
    'Braniac: Claude writes the code, you learn to code. A guided lesson on a retry change, shown in the Braniac sidebar beside the code.',
  repo: 'https://github.com/oliverkuchies/braniac',
  releases: 'https://github.com/oliverkuchies/braniac/releases',
  install: 'https://github.com/oliverkuchies/braniac#install',
  issues: 'https://github.com/oliverkuchies/braniac/issues',
  license: 'https://github.com/oliverkuchies/braniac/blob/main/LICENSE',
  vscodeMarketplace: 'https://marketplace.visualstudio.com/items?itemName=OliverKucharzewski.braniac',
  vscodeDownload: 'https://github.com/oliverkuchies/braniac/releases',
};
