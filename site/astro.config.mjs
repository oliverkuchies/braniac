import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://oliverkuchies.github.io',
  base: '/braniac',
  build: {
    inlineStylesheets: 'auto',
  },
});
